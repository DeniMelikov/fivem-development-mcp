-- `screenshot`: captures a player's game screen with the official screenshot-basic resource
-- (https://github.com/citizenfx/screenshot-basic), which must be started on the server.

Bridge.register('screenshot', function(params)
    local state = GetResourceState('screenshot-basic')
    if state ~= 'started' then
        Bridge.fail('SCREENSHOT_UNAVAILABLE', ('The screenshot-basic resource is not started (state: %s). Add it to the server and `ensure screenshot-basic`.'):format(state))
    end
    local player = Bridge.resolvePlayer(params.player)
    local encoding = params.encoding == 'png' and 'png' or 'jpg'
    local quality = tonumber(params.quality) or 0.85
    local timeoutMs = math.min(tonumber(params.timeoutMs) or 15000, 60000)

    local p = promise.new()
    exports['screenshot-basic']:requestClientScreenshot(player, { encoding = encoding, quality = quality }, function(err, data)
        if err then
            p:reject({ code = 'SCREENSHOT_FAILED', message = tostring(err) })
        else
            p:resolve(data)
        end
    end)
    Citizen.SetTimeout(timeoutMs, function()
        if p.state == 0 then -- still pending
            p:reject({ code = 'SCREENSHOT_TIMEOUT', message = ('Player %d did not send the screenshot in time.'):format(player) })
        end
    end)

    return { player = player, playerName = GetPlayerName(player), dataUri = Citizen.Await(p) }
end)
