-- Server <-> client channel: lets the MCP server run things on a player's game client.
--
--   server → client : TriggerClientEvent('fivem-mcp-bridge:rpc', player, id, method, params)
--   client → server : TriggerLatentServerEvent('fivem-mcp-bridge:rpcResult', bps, id, ok, result)
--
-- Only the server can trigger the client event, and a result is only accepted
-- from the player it was asked to, for a request that is still pending.

local pending = {}      -- id -> { promise, player }
local nextId = 0
local ready = {}        -- player id -> true once its client part announced itself

Bridge.clients = { ready = ready }

RegisterNetEvent('fivem-mcp-bridge:clientReady', function()
    ready[source] = true
end)

AddEventHandler('playerDropped', function()
    ready[source] = nil
    for id, p in pairs(pending) do
        if p.player == source then
            pending[id] = nil
            p.promise:reject({ code = 'PLAYER_LEFT', message = 'The player left the server before answering.' })
        end
    end
end)

RegisterNetEvent('fivem-mcp-bridge:rpcResult', function(id, ok, result)
    local src = source
    local p = pending[id]
    if not p or p.player ~= src then
        return
    end
    pending[id] = nil
    if ok then
        p.promise:resolve(result)
    else
        p.promise:reject(type(result) == 'table' and result or { code = 'CLIENT_ERROR', message = tostring(result) })
    end
end)

--- Lists connected players with their server id and name.
local function playerList()
    local list = {}
    for _, src in ipairs(GetPlayers()) do
        list[#list + 1] = { id = tonumber(src), name = GetPlayerName(src) or '?' }
    end
    return list
end

--- Resolves the `player` parameter: a server id, a name, or nothing when exactly one player is connected.
function Bridge.resolvePlayer(player)
    local players = playerList()
    if #players == 0 then
        Bridge.fail('NO_PLAYER', 'No player is connected to the server. Launch FiveM and connect to the server first.')
    end
    if player == nil then
        if #players == 1 then
            return players[1].id
        end
        local names = {}
        for _, p in ipairs(players) do
            names[#names + 1] = ('[%d] %s'):format(p.id, p.name)
        end
        Bridge.fail('PLAYER_REQUIRED', 'Several players are connected, say which one with `player`: ' .. table.concat(names, ', '))
    end
    for _, p in ipairs(players) do
        if p.id == tonumber(player) or (type(player) == 'string' and p.name:lower() == player:lower()) then
            return p.id
        end
    end
    Bridge.fail('PLAYER_NOT_FOUND', 'No connected player matches: ' .. tostring(player))
end

--- Runs `method` on the player's client and waits for its answer.
-- A client that never announced itself is still asked: the timeout reports it if it does not answer.
function Bridge.callClient(player, method, params, timeoutMs)
    nextId = nextId + 1
    local id = nextId
    local p = promise.new()
    pending[id] = { promise = p, player = player }
    TriggerClientEvent('fivem-mcp-bridge:rpc', player, id, method, params or {})
    Citizen.SetTimeout(timeoutMs or 10000, function()
        if pending[id] then
            pending[id] = nil
            p:reject({ code = 'CLIENT_TIMEOUT', message = ('Player %d did not answer in time (is the game frozen or still loading?).'):format(player) })
        end
    end)
    return Citizen.Await(p)
end

Bridge.register('clients.list', function()
    local list = playerList()
    for _, p in ipairs(list) do
        p.bridgeReady = ready[p.id] == true
    end
    return list
end)

--- Generic call used by the MCP tools: { player?, method, params?, timeoutMs? }.
Bridge.register('client.call', function(params)
    local method = Bridge.param(params, 'method', 'string')
    local player = Bridge.resolvePlayer(params.player)
    local timeoutMs = math.min(Bridge.param(params, 'timeoutMs', 'number', 10000), 120000)
    local result = Bridge.callClient(player, method, params.params, timeoutMs)
    return { player = player, playerName = GetPlayerName(player), result = result }
end)
