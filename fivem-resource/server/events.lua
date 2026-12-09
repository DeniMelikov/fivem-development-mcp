-- `event.trigger`: triggers an event as the server.
--   target = 'server' → TriggerEvent on the server (a local server event, no player source)
--   target = 'client' → TriggerClientEvent to one player (their handler must use RegisterNetEvent)
-- Events sent "by a player" (with source = that player) are triggered from the client part instead.

local function checkName(name)
    if type(name) ~= 'string' or name == '' or #name > 200 then
        Bridge.fail('BAD_ARGUMENT', 'name must be a non-empty event name')
    end
    return name
end

Bridge.register('event.trigger', function(params)
    local name = checkName(params.name)
    local args, n = McpInvoke.args(params.args, params.argc)
    if params.target == 'server' then
        TriggerEvent(name, table.unpack(args, 1, n))
        return { target = 'server', name = name }
    elseif params.target == 'client' then
        local player = Bridge.resolvePlayer(params.player)
        TriggerClientEvent(name, player, table.unpack(args, 1, n))
        return { target = 'client', name = name, player = player, playerName = GetPlayerName(player) }
    end
    Bridge.fail('BAD_ARGUMENT', 'target must be "server" or "client"')
end)
