-- Bridge configuration. Secrets do NOT go here: the shared key is read from the
-- `mcp_bridge_key` convar (`set mcp_bridge_key "..."`, never `sets`/`setr`) or
-- from the `bridge.key` file next to this one (written by `npx fivem-development-mcp setup`).
BridgeConfig = {
    -- Number of server console lines kept in memory.
    ConsoleBufferSize = 5000,

    -- Maximum size of a request body, in bytes.
    MaxBodySize = 1024 * 1024,

    -- After this many requests with a wrong key within LockWindowSeconds,
    -- the bridge refuses every request for LockWindowSeconds.
    MaxAuthFailures = 20,
    LockWindowSeconds = 60,

    -- Minimum accepted key length (setup generates 64 hex characters).
    MinKeyLength = 32,
}
