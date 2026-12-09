-- Player state, run on the player's own client.

local function round(n, d)
    local m = 10 ^ (d or 2)
    return math.floor(n * m + 0.5) / m
end

ClientBridge.register('player.get', function()
    local ped = PlayerPedId()
    local coords = GetEntityCoords(ped)
    local streetHash, crossingHash = GetStreetNameAtCoord(coords.x, coords.y, coords.z)
    local state = {
        serverId = GetPlayerServerId(PlayerId()),
        name = GetPlayerName(PlayerId()),
        coords = { x = round(coords.x), y = round(coords.y), z = round(coords.z) },
        heading = round(GetEntityHeading(ped), 1),
        health = GetEntityHealth(ped),
        maxHealth = GetEntityMaxHealth(ped),
        armour = GetPedArmour(ped),
        dead = IsEntityDead(ped),
        speedKmh = round(GetEntitySpeed(ped) * 3.6, 1),
        weaponHash = GetSelectedPedWeapon(ped),
        street = GetStreetNameFromHashKey(streetHash),
        crossing = crossingHash ~= 0 and GetStreetNameFromHashKey(crossingHash) or nil,
        zone = GetNameOfZone(coords.x, coords.y, coords.z),
        interior = GetInteriorFromEntity(ped),
        pedModel = GetEntityModel(ped),
    }
    if IsPedInAnyVehicle(ped, false) then
        local veh = GetVehiclePedIsIn(ped, false)
        local model = GetEntityModel(veh)
        state.vehicle = {
            model = GetDisplayNameFromVehicleModel(model),
            modelHash = model,
            plate = GetVehicleNumberPlateText(veh),
            driver = GetPedInVehicleSeat(veh, -1) == ped,
            health = GetEntityHealth(veh),
        }
    end
    return state
end)
