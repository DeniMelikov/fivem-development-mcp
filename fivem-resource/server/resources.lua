-- Resource RPC methods: list, start, stop, restart.
-- start/restart wait for the target state and return the console lines printed meanwhile.

local function assertName(params)
    local name = Bridge.trim(Bridge.param(params, 'name', 'string'))
    if name == '' or name:find('[%s"\';]') then
        Bridge.fail('BAD_ARGUMENT', 'invalid resource name: ' .. name)
    end
    if name == Bridge.resourceName then
        Bridge.fail('SELF_CONTROL', 'The bridge cannot stop or restart itself. Use server_command with via="rcon", or the server console: ensure ' .. name)
    end
    return name
end

--- Waits until the resource state is one of `targets` (set) or the deadline passes.
local function waitForState(name, targets, deadline)
    local state = GetResourceState(name)
    while not targets[state] and GetGameTimer() < deadline do
        Wait(50)
        state = GetResourceState(name)
    end
    return state, targets[state] == true
end

local function stopResource(name, deadline)
    local state = GetResourceState(name)
    if state == 'started' or state == 'starting' then
        StopResource(name)
        state = waitForState(name, { stopped = true }, deadline)
    end
    return state
end

--- Starts the resource. A failed start falls back to "stopped": detect it after a short grace period.
local function startResource(name, deadline)
    local ok = StartResource(name)
    local startedAt = GetGameTimer()
    local state = GetResourceState(name)
    while state ~= 'started' and GetGameTimer() < deadline do
        if not ok and state == 'stopped' and GetGameTimer() - startedAt > 500 then
            break
        end
        Wait(50)
        state = GetResourceState(name)
    end
    return state, state == 'started', ok
end

local function run(action, params)
    local name = assertName(params)
    local refresh = Bridge.param(params, 'refresh', 'boolean', action ~= 'stop')
    local timeoutMs = Bridge.param(params, 'timeoutMs', 'number', 30000)
    local settleMs = Bridge.param(params, 'settleMs', 'number', 1000)

    local cursor = Bridge.console.lastSeq
    local t0 = GetGameTimer()
    local deadline = t0 + timeoutMs

    if refresh then
        ExecuteCommand('refresh')
        Wait(0)
    end

    local before = GetResourceState(name)
    local after, reached, started = before, false, nil

    if before == 'missing' or before == 'unknown' then
        after, reached = before, false
    elseif action == 'stop' then
        after = stopResource(name, deadline)
        reached = after == 'stopped'
    else
        if action == 'restart' then
            stopResource(name, deadline)
        end
        if action == 'start' and before == 'started' then
            after, reached, started = before, true, true
        else
            after, reached, started = startResource(name, deadline)
        end
    end

    if reached and settleMs > 0 then
        Wait(math.min(settleMs, 30000))
    end
    Bridge.console.flush(0)
    after = GetResourceState(name)

    return {
        name = name,
        action = action,
        before = before,
        after = after,
        reached = reached and after == (action == 'stop' and 'stopped' or 'started'),
        started = started,
        elapsedMs = GetGameTimer() - t0,
        lines = Bridge.console.since(cursor),
    }
end

Bridge.register('resource.start', function(params) return run('start', params) end)
Bridge.register('resource.stop', function(params) return run('stop', params) end)
Bridge.register('resource.restart', function(params) return run('restart', params) end)

Bridge.register('resource.list', function()
    local list = {}
    for i = 0, GetNumResources() - 1 do
        local name = GetResourceByFindIndex(i)
        if name then
            list[#list + 1] = {
                name = name,
                state = GetResourceState(name),
                version = GetResourceMetadata(name, 'version', 0),
                description = GetResourceMetadata(name, 'description', 0),
                author = GetResourceMetadata(name, 'author', 0),
            }
        end
    end
    return list
end)
