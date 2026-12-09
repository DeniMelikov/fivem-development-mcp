-- `command`: runs a command in the client console, as if typed in F8.
-- Its output goes to the client console, which the MCP server reads from the client log file.

ClientBridge.register('command', function(params)
    local command = tostring(params.command or ''):gsub('^%s+', ''):gsub('%s+$', '')
    if command == '' then
        ClientBridge.fail('BAD_ARGUMENT', 'command is empty')
    end
    if command:find('[\r\n]') then
        ClientBridge.fail('BAD_ARGUMENT', 'command must be a single line')
    end
    ExecuteCommand(command)
    return { executed = command }
end)
