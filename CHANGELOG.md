# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added: step 2, one game client
- Server ↔ client request channel in the bridge (client part of the resource), with player selection by server id or name.
- `client_console_read`, `client_console_wait`: the game F8 console, read from the FiveM client log files (the FiveM Lua runtime has no client console listener).
- `client_command`: run a command in a player's F8 console.
- `player_get`, `player_teleport`: player state (position, street, health, armour, weapon, vehicle) and teleportation (coordinates or waypoint, ground found automatically).
- `native_call`, `event_trigger`, `export_call`: call natives and exports, trigger events as a player or as the server. A few server natives that could break the bridge or write files are refused.
- `client_screenshot`: screenshot of a player's game through screenshot-basic, cropped and shrunk before being shown to Claude.
- `wait`: pause between two actions.
- Lua syntax check of the bridge resource in the tests.

### Fixed
- Teleporting without z no longer crashes the game ("Pool Full"): the player is moved once and the ground is probed while collisions load.
- Setup installs the repository's bridge instead of a stale npm pack copy; tests never touch the real bridge key.

### Changed
- The server console banner and the "Claude est connecté" line show the dashboard address (sent by the MCP server with its heartbeat).

### Removed
- Contribution guide and pull request template: the project is maintained by its author only. Bug reports and ideas are welcome as issues.

## [0.1.0] - 2026-12-09

First public release: step 1, foundations.

### Added
- Monorepo with npm workspaces, strict TypeScript, ESLint, Vitest and GitHub Actions CI.
- MCP server (`fivem-development-mcp`, stdio transport) with an action journal (JSONL, secrets masked).
- `fivem-mcp-bridge` FiveM resource: loopback-only HTTP endpoint (`SetHttpHandler`) protected by a shared 256-bit key, constant-time key check, lock-out after repeated bad keys, refusal on publicly listed servers (`sv_master1 ""` or `sv_lan 1` required).
- Server console capture (`RegisterConsoleListener`) in a 5000-line ring buffer with cursors.
- Tools: `status`, `server_console_read`, `server_console_wait`, `server_command` (bridge, RCON fallback), `resource_list`, `resource_start`, `resource_stop`, `resource_restart` (wait for the state, report load errors).
- Local web page on `http://127.0.0.1:2604`: paste the FiveM server folder path and click "Relier" to generate the key, write `~/.fivem-development-mcp/.env`, install the resource and update `server.cfg`; live checklist of the installation and of the connection. Protected by a Host check and a per-process token.
- `setup` command: opens that page, or links a folder directly with `--server <folder>` (`--link` to develop the tool itself).
- The MCP server reloads its configuration automatically when the `.env` changes.
- Server console banner once the server has loaded (bridge, key, local guard, Claude connected or not), and a line when Claude connects or disconnects (heartbeat every 10 s). The bridge never blocks the server.
- Single French README with a step-by-step guide.
- Release workflow: each version tag publishes a GitHub release with `fivem-mcp-bridge.zip` (the FiveM resource) and the npm package archive.

[Unreleased]: https://github.com/DeniMelikov/fivem-development-mcp/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/DeniMelikov/fivem-development-mcp/releases/tag/v0.1.0
