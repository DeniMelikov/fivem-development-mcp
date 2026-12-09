-- HTTP entry point, served by FXServer at http://127.0.0.1:<port>/fivem-mcp-bridge/
--   POST /rpc   header X-MCP-Key: <key>   body: {"method": "...", "params": {...}}
-- Every request must come from the loopback interface and carry the shared key.

local cachedKey = nil
local failures = {}      -- timestamps (ms) of recent bad-key requests
local lockedUntil = 0

--- Shared key: convar `mcp_bridge_key`, else the `bridge.key` file of this resource.
local function getKey()
    if cachedKey then
        return cachedKey
    end
    local key = Bridge.trim(GetConvar('mcp_bridge_key', ''))
    if key == '' then
        key = Bridge.trim(LoadResourceFile(Bridge.resourceName, 'bridge.key') or '')
    end
    if #key >= BridgeConfig.MinKeyLength then
        cachedKey = key
        return key
    end
    return nil
end

local function header(req, name)
    local wanted = name:lower()
    for k, v in pairs(req.headers or {}) do
        if tostring(k):lower() == wanted then
            return type(v) == 'table' and v[1] or v
        end
    end
    return nil
end

local function reply(res, code, body)
    res.writeHead(code, { ['Content-Type'] = 'application/json; charset=utf-8', ['Cache-Control'] = 'no-store' })
    res.send(json.encode(body))
end

local function replyError(res, code, errCode, message)
    reply(res, code, { ok = false, error = { code = errCode, message = message } })
end

local function registerFailure()
    local now = GetGameTimer()
    local window = BridgeConfig.LockWindowSeconds * 1000
    local kept = {}
    for _, t in ipairs(failures) do
        if now - t < window then
            kept[#kept + 1] = t
        end
    end
    kept[#kept + 1] = now
    failures = kept
    if #failures >= BridgeConfig.MaxAuthFailures then
        lockedUntil = now + window
        failures = {}
        print(('^1[fivem-mcp-bridge] Too many requests with a wrong key: locked for %d s.^7'):format(BridgeConfig.LockWindowSeconds))
    end
end

local function dispatch(res, body)
    local ok, payload = pcall(json.decode, body or '')
    if not ok or type(payload) ~= 'table' or type(payload.method) ~= 'string' then
        return replyError(res, 400, 'BAD_REQUEST', 'Body must be JSON: {"method": string, "params": object}')
    end
    local method = Bridge.methods[payload.method]
    if not method then
        return replyError(res, 404, 'UNKNOWN_METHOD', 'Unknown bridge method: ' .. payload.method .. ' (bridge v' .. Bridge.version .. ')')
    end
    local params = type(payload.params) == 'table' and payload.params or {}

    -- Methods may Wait(), so run them in their own thread.
    CreateThread(function()
        local success, result = pcall(method, params)
        if success then
            reply(res, 200, { ok = true, result = result })
        elseif type(result) == 'table' and result.code then
            replyError(res, 200, result.code, result.message)
        else
            replyError(res, 200, 'LUA_ERROR', tostring(result))
        end
    end)
end

SetHttpHandler(function(req, res)
    if not Bridge.guard.isLoopbackAddress(req.address) then
        return replyError(res, 403, 'NOT_LOCAL', 'The bridge only accepts requests from 127.0.0.1 / ::1.')
    end
    if not Bridge.guard.state().ok then
        return replyError(res, 403, 'SERVER_NOT_LOCAL', 'The bridge refuses to work on a server that may be listed publicly. Add sv_master1 "" or sv_lan 1 to server.cfg (development servers only).')
    end
    if GetGameTimer() < lockedUntil then
        return replyError(res, 429, 'LOCKED', 'Too many requests with a wrong key, retry later.')
    end

    local key = getKey()
    if not key then
        return replyError(res, 503, 'NO_KEY', 'The bridge has no key. Run `npx fivem-development-mcp setup` or set `mcp_bridge_key` in server.cfg.')
    end
    if not Bridge.safeEquals(header(req, 'X-MCP-Key'), key) then
        registerFailure()
        return replyError(res, 401, 'UNAUTHORIZED', 'Missing or wrong X-MCP-Key header.')
    end

    if req.path ~= '/rpc' then
        return replyError(res, 404, 'NOT_FOUND', 'Only POST /rpc is available.')
    end
    if req.method ~= 'POST' then
        return replyError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST.')
    end

    -- The data handler receives the whole request body once.
    req.setDataHandler(function(data)
        if #data > BridgeConfig.MaxBodySize then
            return replyError(res, 413, 'TOO_LARGE', 'Request body too large.')
        end
        dispatch(res, data)
    end)
end)

CreateThread(function()
    Wait(2500)
    if getKey() then
        print(('^2[fivem-mcp-bridge] v%s ready: POST http://127.0.0.1:<port>/%s/rpc (DEVELOPMENT SERVER ONLY)^7'):format(
            Bridge.version, Bridge.resourceName))
    else
        print('^1[fivem-mcp-bridge] No key found: run `npx fivem-development-mcp setup` (writes bridge.key) or set mcp_bridge_key.^7')
    end
end)
