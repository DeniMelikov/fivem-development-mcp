-- Client part of the bridge: answers the requests the server forwards from the MCP server.
-- Requests can only come from the server (client net events cannot be sent by other players).

ClientBridge = { methods = {} }

--- Registers a method callable from the server. `fn(params)` runs in a thread and may Wait.
function ClientBridge.register(name, fn)
    ClientBridge.methods[name] = fn
end

function ClientBridge.fail(code, message)
    error({ code = code, message = message }, 0)
end

--- Converts values to JSON-friendly data (vectors become {x, y, z}).
function ClientBridge.serialize(value, depth)
    depth = depth or 0
    local t = type(value)
    if t == 'vector2' then
        return { x = value.x, y = value.y }
    elseif t == 'vector3' then
        return { x = value.x, y = value.y, z = value.z }
    elseif t == 'vector4' then
        return { x = value.x, y = value.y, z = value.z, w = value.w }
    elseif t == 'table' then
        if depth > 6 then
            return '<table>'
        end
        local out = {}
        for k, v in pairs(value) do
            out[k] = ClientBridge.serialize(v, depth + 1)
        end
        return out
    elseif t == 'function' or t == 'userdata' or t == 'thread' then
        return '<' .. t .. '>'
    end
    return value
end

-- Results can be large (console, lists): a latent event avoids the size limit of normal events.
local RESULT_BPS = 1024 * 1024

RegisterNetEvent('fivem-mcp-bridge:rpc', function(id, method, params)
    CreateThread(function()
        local fn = ClientBridge.methods[method]
        local ok, result
        if not fn then
            ok, result = false, { code = 'UNKNOWN_METHOD', message = 'Unknown client method: ' .. tostring(method) }
        else
            ok, result = pcall(fn, params or {})
            if not ok and type(result) ~= 'table' then
                result = { code = 'LUA_ERROR', message = tostring(result) }
            end
        end
        TriggerLatentServerEvent('fivem-mcp-bridge:rpcResult', RESULT_BPS, id, ok, ClientBridge.serialize(result))
    end)
end)

ClientBridge.register('ping', function()
    return { serverId = GetPlayerServerId(PlayerId()), gameTimer = GetGameTimer() }
end)

-- Tell the server this client can answer requests.
CreateThread(function()
    while not NetworkIsPlayerActive(PlayerId()) do
        Wait(500)
    end
    TriggerServerEvent('fivem-mcp-bridge:clientReady')
end)
