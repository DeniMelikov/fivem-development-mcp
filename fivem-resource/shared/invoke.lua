-- Helpers shared by the server and client parts to call natives and exports by name.

McpInvoke = {}

local function fail(code, message)
    error({ code = code, message = message }, 0)
end

--- Converts values to JSON-friendly data (vectors become {x, y, z}).
function McpInvoke.serialize(value, depth)
    depth = depth or 0
    local t = type(value)
    if t == 'vector2' then
        return { x = value.x, y = value.y }
    elseif t == 'vector3' then
        return { x = value.x, y = value.y, z = value.z }
    elseif t == 'vector4' then
        return { x = value.x, y = value.y, z = value.z, w = value.w }
    elseif t == 'table' then
        if depth > 6 then
            return '<table>'
        end
        if value.__cfx_functionReference then
            return '<function>' -- a function exported by another resource
        end
        local out = {}
        for k, v in pairs(value) do
            out[k] = McpInvoke.serialize(v, depth + 1)
        end
        return out
    elseif t == 'function' or t == 'userdata' or t == 'thread' then
        return '<' .. t .. '>'
    end
    return value
end

--- JSON arguments → Lua values. {x, y, z} objects become vector3, {x, y, z, w} vector4.
--- `argc` keeps nil arguments (JSON null) in place.
function McpInvoke.args(args, argc)
    args = type(args) == 'table' and args or {}
    local n = tonumber(argc) or #args
    local out = {}
    for i = 1, n do
        local v = args[i]
        if type(v) == 'table' and type(v.x) == 'number' and type(v.y) == 'number' and type(v.z) == 'number' then
            v = type(v.w) == 'number' and vector4(v.x, v.y, v.z, v.w) or vector3(v.x, v.y, v.z)
        end
        out[i] = v
    end
    return out, n
end

--- All return values of a call, as a JSON-friendly list.
function McpInvoke.results(...)
    local n = select('#', ...)
    local out = {}
    for i = 1, n do
        local v = select(i, ...)
        -- nil would leave a hole in the JSON array.
        out[i] = v == nil and '<nil>' or McpInvoke.serialize(v)
    end
    return { count = n, values = out }
end

--- Calls a native (a global PascalCase function) by name. `denied` lists names that are refused.
function McpInvoke.native(name, args, argc, denied)
    if type(name) ~= 'string' or not name:match('^%u[%w_]*$') then
        fail('BAD_ARGUMENT', 'Native names are written in PascalCase, e.g. GetEntityCoords.')
    end
    if denied and denied[name] then
        fail('DENIED', name .. ' is not allowed through the bridge (it could break the bridge or write files).')
    end
    local fn = _G[name]
    if type(fn) ~= 'function' then
        fail('UNKNOWN_NATIVE', ('No native named %s on this side. Check the name on https://docs.fivem.net/natives/ (client and server natives differ).'):format(name))
    end
    local a, n = McpInvoke.args(args, argc)
    return McpInvoke.results(fn(table.unpack(a, 1, n)))
end

--- Calls exports[resource][name](...).
function McpInvoke.export(resource, name, args, argc)
    if type(resource) ~= 'string' or resource == '' or type(name) ~= 'string' or name == '' then
        fail('BAD_ARGUMENT', 'resource and name are required')
    end
    if GetResourceState(resource) ~= 'started' then
        fail('RESOURCE_NOT_STARTED', ('Resource %s is not started (state: %s).'):format(resource, GetResourceState(resource)))
    end
    local ok, fn = pcall(function()
        return exports[resource][name]
    end)
    if not ok or type(fn) ~= 'function' then
        fail('UNKNOWN_EXPORT', ('No export %s in resource %s on this side.'):format(name, resource))
    end
    local a, n = McpInvoke.args(args, argc)
    -- The export proxy is called like exports.res:fn(...), its first argument is ignored.
    return McpInvoke.results(fn(nil, table.unpack(a, 1, n)))
end
