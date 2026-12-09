-- fivem-mcp-bridge: bridge between the fivem-development-mcp MCP server and FiveM.
-- DEVELOPMENT SERVERS ONLY. https://github.com/DeniMelikov/fivem-development-mcp
fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fivem-mcp-bridge'
author 'DeniMelikov'
description 'Bridge for fivem-development-mcp (Claude <-> FiveM). Development servers only.'
version '0.1.0'
repository 'https://github.com/DeniMelikov/fivem-development-mcp'

shared_scripts {
    'shared/invoke.lua',
}

server_scripts {
    'config.lua',
    'server/util.lua',
    'server/console.lua', -- registered first so it captures as much output as possible
    'server/guard.lua',
    'server/status.lua',
    'server/commands.lua',
    'server/resources.lua',
    'server/clients.lua',
    'server/invoke.lua',
    'server/events.lua',
    'server/exports.lua',
    'server/screenshot.lua',
    'server/banner.lua',
    'server/http.lua',
}

client_scripts {
    'client/main.lua',
    'client/commands.lua',
    'client/player.lua',
    'client/teleport.lua',
    'client/invoke.lua',
}
