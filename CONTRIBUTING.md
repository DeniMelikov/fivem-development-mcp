# Contributing

Thanks for helping! This project is a **development-server-only** tool: every change must keep it safe by default.

## Setup

```bash
git clone https://github.com/DeniMelikov/fivem-development-mcp.git
cd fivem-development-mcp
npm install
npm run build
# Link the bridge into your local dev server (junction/symlink, so edits apply on `ensure`):
node mcp-server/dist/index.js setup --server /path/to/your/server --link
```

## Checks

```bash
npm run check                                     # lint + typecheck + unit tests
node mcp-server/scripts/smoke-test.mjs <resource> # end-to-end against a running local server
```

## Rules

- **Never invent a FiveM native, event or API.** Check docs.fivem.net or the server's `citizen/scripting/lua/natives_server.lua`.
- Everything listens on `127.0.0.1` by default; dangerous features stay opt-in.
- No secret in the repo: use `.env` (see `.env.example`).
- Tool descriptions are read by Claude: say precisely when to use the tool and what it returns.
- Errors must be actionable (`FivemMcpError` with a hint).
- Conventional Commits in English (`feat:`, `fix:`, `docs:`, `chore:`…).
