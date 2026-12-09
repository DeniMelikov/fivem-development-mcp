-- Safety guard: the bridge only works on a server that is NOT listed publicly.
-- Accepted: `sv_lan 1`, or `sv_master1 ""` (server not advertised on the server list).
-- Explicit override: `set mcp_allow_nonlocal true` (not recommended).
-- The guard is evaluated on every request, so the order of lines in server.cfg does not matter.
Bridge.guard = {}

function Bridge.guard.state()
    local lan = GetConvar('sv_lan', '0')
    local master = GetConvar('sv_master1', '<unset>')
    local override = GetConvar('mcp_allow_nonlocal', 'false')
    local s = {
        lan = lan == '1' or lan == 'true',
        masterDisabled = master == '',
        overridden = override == 'true' or override == '1',
    }
    s.ok = s.lan or s.masterDisabled or s.overridden
    return s
end

--- Loopback check on the request sender address ("127.0.0.1:1234", "[::1]:1234", "::1"…).
function Bridge.guard.isLoopbackAddress(address)
    local host = tostring(address or '')
    if host:sub(1, 1) == '[' then
        host = host:match('^%[(.-)%]') or ''
    else
        local _, colons = host:gsub(':', '')
        if colons == 1 then
            host = host:match('^(.-):%d+$') or host
        end
    end
    host = host:lower()
    return host == '::1' or host == 'localhost' or host:match('^127%.%d+%.%d+%.%d+$') ~= nil
        or host:match('^::ffff:127%.%d+%.%d+%.%d+$') ~= nil
end

-- Warn loudly at start (after server.cfg has been fully executed).
CreateThread(function()
    Wait(2000)
    local s = Bridge.guard.state()
    if not s.ok then
        print('^1[fivem-mcp-bridge] REFUSING TO WORK: this server may be listed publicly.^7')
        print('^1[fivem-mcp-bridge] This tool is for DEVELOPMENT servers only. Add `sv_master1 ""` or `sv_lan 1` to server.cfg.^7')
    elseif s.overridden and not (s.lan or s.masterDisabled) then
        print('^3[fivem-mcp-bridge] WARNING: local guard overridden by mcp_allow_nonlocal. Never use this on a production server.^7')
    end
end)
