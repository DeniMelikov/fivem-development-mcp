-- `command.exec`: runs a server console command and returns what it printed.
-- Needs `add_ace resource.fivem-mcp-bridge command allow` in server.cfg for
-- restricted commands (refresh, ensure, stop…).

Bridge.register('command.exec', function(params)
    local command = Bridge.trim(Bridge.param(params, 'command', 'string'))
    local waitMs = Bridge.param(params, 'waitMs', 'number', 500)
    if command == '' then
        Bridge.fail('BAD_ARGUMENT', 'command is empty')
    end
    if command:find('[\r\n]') then
        Bridge.fail('BAD_ARGUMENT', 'command must be a single line')
    end

    local cursor = Bridge.console.lastSeq
    ExecuteCommand(command)
    Wait(math.max(0, math.min(waitMs, 30000)))
    Bridge.console.flush(0)
    return {
        lines = Bridge.console.since(cursor),
        lastSeq = Bridge.console.lastSeq,
    }
end)
