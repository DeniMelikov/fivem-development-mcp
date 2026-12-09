# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added: step 1, foundations
- Monorepo with npm workspaces, strict TypeScript, ESLint, Vitest and GitHub Actions CI.
- MCP server (`fivem-development-mcp`, stdio transport) with an action journal (JSONL, secrets masked).
- `fivem-mcp-bridge` FiveM resource: loopback-only HTTP endpoint (`SetHttpHandler`) protected by a shared 256-bit key, constant-time key check, lock-out after repeated bad keys, refusal on publicly listed servers (`sv_master1 ""` or `sv_lan 1` required).
- Server console capture (`RegisterConsoleListener`) in a 5000-line ring buffer with cursors.
- Tools: `status`, `server_console_read`, `server_console_wait`, `server_command` (bridge, RCON fallback), `resource_list`, `resource_start`, `resource_stop`, `resource_restart` (wait for the state, report load errors).
- `setup` command: generates the key, writes `~/.fivem-development-mcp/.env`, installs (or links) the resource and updates `server.cfg`.
