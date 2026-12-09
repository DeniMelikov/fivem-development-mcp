-- `native.call` on the server side.

-- Natives refused on the server: they would replace the bridge's own handlers or write files
-- (writing a resource file is a way to run arbitrary code).
local DENIED = {
    SetHttpHandler = true,
    RegisterConsoleListener = true,
    SaveResourceFile = true,
}

Bridge.register('native.call', function(params)
    return McpInvoke.native(params.name, params.args, params.argc, DENIED)
end)
