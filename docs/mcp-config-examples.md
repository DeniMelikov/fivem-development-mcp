# MCP client configuration

The key and options are read from `~/.fivem-development-mcp/.env` (written by `npx fivem-development-mcp setup`), so no secret needs to appear in these files.

## Claude Code

```bash
claude mcp add fivem -- npx -y fivem-development-mcp
```

Or a project `.mcp.json`:

```json
{
  "mcpServers": {
    "fivem": {
      "command": "npx",
      "args": ["-y", "fivem-development-mcp"]
    }
  }
}
```

## Claude Desktop

`%APPDATA%\Claude\claude_desktop_config.json` (Windows) or `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS):

```json
{
  "mcpServers": {
    "fivem": {
      "command": "npx",
      "args": ["-y", "fivem-development-mcp"]
    }
  }
}
```

## From a local clone (contributors)

```json
{
  "mcpServers": {
    "fivem": {
      "command": "node",
      "args": ["C:/path/to/fivem-development-mcp/mcp-server/dist/index.js"]
    }
  }
}
```
