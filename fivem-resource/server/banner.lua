-- Console banner: a small box printed once the server has finished loading,
-- then one line each time Claude (the MCP server) connects or disconnects.
--
-- "Connected" means the MCP server sent an authenticated request recently: it
-- sends a heartbeat every 10 s while Claude is running.

Bridge.claude = { connected = false, lastSeen = 0, client = nil, version = nil }

-- Address of the dashboard web page. The MCP server sends its real address with
-- its heartbeat; this default is shown until then.
local dashboardUrl = 'http://127.0.0.1:2604'

--- Only local http addresses are displayed.
local function setDashboardUrl(url)
    if type(url) == 'string' and (url:match('^http://127%.%d+%.%d+%.%d+:%d+$') or url:match('^http://localhost:%d+$')) then
        dashboardUrl = url
    end
end

local HEARTBEAT_TIMEOUT_MS = 30000
local BOX_WIDTH = 62

--- Display width of a string without FiveM colour codes (UTF-8 aware).
local function width(s)
    local plain = s:gsub('%^%d', '')
    return utf8.len(plain) or #plain
end

local function row(content)
    local pad = BOX_WIDTH - width(content)
    return '^5  │^7 ' .. content .. string.rep(' ', math.max(0, pad - 1)) .. '^5│^7'
end

local function printBox(lines)
    print('^5  ┌' .. string.rep('─', BOX_WIDTH) .. '┐^7')
    for _, l in ipairs(lines) do
        print(row(l))
    end
    print('^5  └' .. string.rep('─', BOX_WIDTH) .. '┘^7')
end

local function dot(ok, label)
    return (ok and '^2● ^7' or '^1● ^7') .. label
end

--- Called by the HTTP handler for every authenticated request.
function Bridge.claude.seen(client, version, url)
    Bridge.claude.lastSeen = GetGameTimer()
    if client then
        Bridge.claude.client, Bridge.claude.version = client, version
    end
    setDashboardUrl(url)
    if not Bridge.claude.connected then
        Bridge.claude.connected = true
        print(('^2  ✔ Claude est connecté^7 au serveur via le MCP%s  ·  dashboard : ^4%s^7  ^8(%s)^7'):format(
            Bridge.claude.version and (' v' .. Bridge.claude.version) or '', dashboardUrl, os.date('%H:%M:%S')))
    end
end

function Bridge.printBanner()
    local guard = Bridge.guard.state()
    local hasKey = Bridge.getKey() ~= nil
    local ok = guard.ok and hasKey
    local lines = {
        '^4fivem-development-mcp^7  ·  bridge v' .. Bridge.version .. '  ·  ^3DEV ONLY^7',
        dot(true, 'Bridge démarré') .. '   ' .. dot(hasKey, hasKey and 'Clé OK' or 'Clé absente')
            .. '   ' .. dot(guard.ok, guard.ok and 'Serveur non listé' or 'Serveur listé !'),
    }
    if not hasKey then
        lines[#lines + 1] = '^3Pas encore relié : ouvrez le dashboard ci-dessous^7'
    elseif not guard.ok then
        lines[#lines + 1] = '^3Bridge en pause : ajoutez sv_master1 "" dans server.cfg^7'
    elseif Bridge.claude.connected then
        lines[#lines + 1] = '^2✔ Claude est connecté^7'
    else
        lines[#lines + 1] = '^3○ Claude n\'est pas connecté pour l\'instant^7'
    end
    lines[#lines + 1] = 'Dashboard : ^4' .. dashboardUrl .. '^7'
    if not (ok and Bridge.claude.connected) then
        -- Reassure: the bridge never blocks the server.
        lines[#lines + 1] = '^8Pas grave : le serveur fonctionne normalement.^7'
    end
    print('')
    printBox(lines)
    print('')
    return ok
end

-- Print the banner once the server is done loading: the bridge starts first,
-- so wait until the console has been quiet for 3 s (at most 3 minutes).
CreateThread(function()
    local lastSeq, quietSince, started = -1, GetGameTimer(), GetGameTimer()
    while true do
        Wait(500)
        local seq = Bridge.console.lastSeq
        if seq ~= lastSeq then
            lastSeq, quietSince = seq, GetGameTimer()
        elseif GetGameTimer() - quietSince >= 3000 or GetGameTimer() - started > 180000 then
            break
        end
    end
    Bridge.printBanner()
end)

-- Detect Claude leaving (no heartbeat).
CreateThread(function()
    while true do
        Wait(5000)
        if Bridge.claude.connected and GetGameTimer() - Bridge.claude.lastSeen > HEARTBEAT_TIMEOUT_MS then
            Bridge.claude.connected = false
            print(('^3  ○ Claude est déconnecté^7 ^8(pas grave, le serveur continue normalement)  (%s)^7'):format(os.date('%H:%M:%S')))
        end
    end
end)
