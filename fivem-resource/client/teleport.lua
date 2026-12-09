-- Teleportation, run on the player's own client.

local function round(n, d)
    local m = 10 ^ (d or 2)
    return math.floor(n * m + 0.5) / m
end

--- Highest ground point under (x, y).
--- The entity is moved ONCE above the target and stays there (frozen) while the collisions
--- stream in; then the ground is probed without moving it again. Moving the entity through
--- many heights in a row floods the streaming pools and can crash the game ("Pool Full").
local function findGroundZ(entity, x, y)
    SetEntityCoords(entity, x, y, 500.0, false, false, false, false)
    local t = GetGameTimer()
    while GetGameTimer() - t < 6000 do
        RequestCollisionAtCoord(x, y, 500.0)
        local found, groundZ = GetGroundZFor_3dCoord(x, y, 1000.0, false)
        if found and groundZ > -100.0 then
            return groundZ + 1.0
        end
        Wait(200)
    end
    return nil
end

ClientBridge.register('player.teleport', function(params)
    local ped = PlayerPedId()
    local entity = ped
    if params.withVehicle ~= false and IsPedInAnyVehicle(ped, false) then
        local veh = GetVehiclePedIsIn(ped, false)
        if GetPedInVehicleSeat(veh, -1) == ped then
            entity = veh
        end
    end

    local x, y, z = tonumber(params.x), tonumber(params.y), tonumber(params.z)
    if params.waypoint then
        local blip = GetFirstBlipInfoId(8) -- 8 = waypoint blip sprite
        if not DoesBlipExist(blip) then
            ClientBridge.fail('NO_WAYPOINT', 'No waypoint is set on the map.')
        end
        local c = GetBlipInfoIdCoord(blip)
        x, y, z = c.x, c.y, nil
    end
    if not x or not y then
        ClientBridge.fail('BAD_ARGUMENT', 'Give x and y (and optionally z), or waypoint = true.')
    end

    DoScreenFadeOut(250)
    local t = GetGameTimer()
    while not IsScreenFadedOut() and GetGameTimer() - t < 1000 do
        Wait(0)
    end
    FreezeEntityPosition(entity, true)

    local ok, err = pcall(function()
        if not z then
            z = findGroundZ(entity, x, y)
            if not z then
                error({ code = 'NO_GROUND', message = 'Could not find the ground at this position: give z.' }, 0)
            end
        end
        RequestCollisionAtCoord(x, y, z)
        SetEntityCoords(entity, x, y, z, false, false, false, false)
        if params.heading then
            SetEntityHeading(entity, params.heading + 0.0)
        end
        t = GetGameTimer()
        while not HasCollisionLoadedAroundEntity(entity) and GetGameTimer() - t < 3000 do
            Wait(0)
        end
    end)

    FreezeEntityPosition(entity, false)
    DoScreenFadeIn(250)
    if not ok then
        error(err, 0)
    end

    local c = GetEntityCoords(entity)
    return { coords = { x = round(c.x), y = round(c.y), z = round(c.z) }, withVehicle = entity ~= ped }
end)
