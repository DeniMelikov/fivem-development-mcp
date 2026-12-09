-- `status` and `ping` RPC methods.

Bridge.register('ping', function()
    return { bridgeVersion = Bridge.version, serverTime = Bridge.nowMs() }
end)

Bridge.register('status', function()
    local players = {}
    for _, src in ipairs(GetPlayers()) do
        local id = tonumber(src)
        players[#players + 1] = {
            id = id,
            name = GetPlayerName(src) or '?',
            ping = GetPlayerPing(src) or 0,
            endpoint = GetPlayerEndpoint(src) or '',
            identifiers = GetPlayerIdentifiers(src) or {},
        }
    end

    local total, started = 0, 0
    for i = 0, GetNumResources() - 1 do
        local name = GetResourceByFindIndex(i)
        if name then
            total = total + 1
            if GetResourceState(name) == 'started' then
                started = started + 1
            end
        end
    end

    local guard = Bridge.guard.state()
    return {
        bridgeVersion = Bridge.version,
        resourceName = Bridge.resourceName,
        hostname = GetConvar('sv_hostname', ''),
        uptimeMs = GetGameTimer(),
        serverTime = Bridge.nowMs(),
        players = players,
        maxClients = GetConvarInt('sv_maxclients', 32),
        resources = { total = total, started = started },
        onesync = GetConvar('onesync', 'off'),
        gameBuild = GetConvar('sv_enforceGameBuild', 'default'),
        localGuard = { lan = guard.lan, masterDisabled = guard.masterDisabled, overridden = guard.overridden },
        console = { firstSeq = Bridge.console.firstSeq, lastSeq = Bridge.console.lastSeq },
    }
end)
