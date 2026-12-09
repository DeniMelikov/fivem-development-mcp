-- `native.call` on the player's client.

ClientBridge.register('native.call', function(params)
    return McpInvoke.native(params.name, params.args, params.argc)
end)

ClientBridge.register('export.call', function(params)
    return McpInvoke.export(params.resource, params.name, params.args, params.argc)
end)

-- `event.trigger` from the player's client:
--   target = 'server' → TriggerServerEvent: the server handler sees `source` = this player
--   target = 'client' → TriggerEvent: a local client event (handlers registered with AddEventHandler)
ClientBridge.register('event.trigger', function(params)
    local name = params.name
    if type(name) ~= 'string' or name == '' or #name > 200 then
        ClientBridge.fail('BAD_ARGUMENT', 'name must be a non-empty event name')
    end
    local args, n = McpInvoke.args(params.args, params.argc)
    if params.target == 'server' then
        TriggerServerEvent(name, table.unpack(args, 1, n))
    elseif params.target == 'client' then
        TriggerEvent(name, table.unpack(args, 1, n))
    else
        ClientBridge.fail('BAD_ARGUMENT', 'target must be "server" or "client"')
    end
    return { target = params.target, name = name }
end)
