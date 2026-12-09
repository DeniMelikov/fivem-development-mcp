# fivem-development-mcp

> **Development servers only.** This tool gives an AI full control over a FiveM server and its game clients. Never run it against a production server.

An MCP (Model Context Protocol) server that lets Claude (Claude Code and Claude Desktop) see, control and live-test your **local FiveM development server**: write code → restart the resource → read the errors → test in game → fix, in a loop.

100% free and local: no API key, no external service. Everything listens on `127.0.0.1` by default.

🇫🇷 [Lire en français](README.fr.md)

## Status

Work in progress (step 1: foundations). See [CHANGELOG.md](CHANGELOG.md).

## Repository layout

| Folder | What it is |
|---|---|
| `mcp-server/` | The MCP server (TypeScript, Node.js ≥ 20), published on npm as `fivem-development-mcp`. |
| `fivem-resource/` | The `fivem-mcp-bridge` FiveM resource (Lua) to drop into your server's `resources/`. |
| `dashboard/` | Local web dashboard (coming in step 3), served on `http://127.0.0.1:2604`. |

## Quick start (step 1)

```bash
npx fivem-development-mcp setup      # generates the shared key, the .env and installs the resource
claude mcp add fivem -- npx -y fivem-development-mcp
```

Then in `server.cfg`:

```cfg
add_ace resource.fivem-mcp-bridge command allow
ensure fivem-mcp-bridge
```

## Tools available so far

| Tool | Description |
|---|---|
| `status` | Server online, bridge reachable, players, resource counts. |
| `server_console_read` | Read the server console with filters (level, resource, regex, cursor). |
| `server_console_wait` | Wait until a console line matches a regex. |
| `server_command` | Run a server console command (bridge, RCON fallback). |
| `resource_list` | List resources and their state. |
| `resource_start` / `resource_stop` / `resource_restart` | Control a resource, wait for it and report load errors. |

## Security

- Everything listens on `127.0.0.1` only by default.
- The bridge only accepts loopback requests carrying the shared secret key.
- The bridge refuses to start on a server that is listed publicly (it requires `sv_master1 ""` or `sv_lan 1`), unless you set `mcp_allow_nonlocal true`.
- Dangerous features (arbitrary code, database writes, kick/ban) are disabled by default.
- No secret lives in this repository: use `.env` (see `.env.example`).

## License

[MIT](LICENSE) © DeniMelikov
