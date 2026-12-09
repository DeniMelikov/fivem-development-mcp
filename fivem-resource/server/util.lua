-- Shared helpers for the bridge server scripts.
Bridge = Bridge or {}
Bridge.version = GetResourceMetadata(GetCurrentResourceName(), 'version', 0) or '0.0.0'
Bridge.resourceName = GetCurrentResourceName()
Bridge.methods = {}

local bootEpochMs = os.time() * 1000
local bootTimer = GetGameTimer()

--- Current time in epoch milliseconds (os.time only has second precision).
function Bridge.nowMs()
    return bootEpochMs + (GetGameTimer() - bootTimer)
end

--- Raises an error that is sent back to the MCP server as { code, message }.
function Bridge.fail(code, message)
    error({ code = code, message = message }, 0)
end

--- Registers an RPC method callable by the MCP server. `fn(params)` runs in a
--- thread (it may use Wait) and returns a JSON-serialisable value.
function Bridge.register(name, fn)
    Bridge.methods[name] = fn
end

--- Reads a parameter with type checking.
function Bridge.param(params, key, kind, default)
    local value = params[key]
    if value == nil then
        return default
    end
    if type(value) ~= kind then
        Bridge.fail('BAD_ARGUMENT', ('parameter "%s" must be a %s'):format(key, kind))
    end
    return value
end

--- Constant-time string comparison, to avoid leaking the key through timing.
function Bridge.safeEquals(a, b)
    if type(a) ~= 'string' or type(b) ~= 'string' or #a ~= #b then
        return false
    end
    local diff = 0
    for i = 1, #a do
        diff = diff | (a:byte(i) ~ b:byte(i))
    end
    return diff == 0
end

function Bridge.trim(s)
    return (tostring(s or ''):gsub('^%s+', ''):gsub('%s+$', ''))
end
