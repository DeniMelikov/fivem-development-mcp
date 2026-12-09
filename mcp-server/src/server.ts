/**
 * Builds the MCP server: config, clients, journal and tool registration.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Config } from './config.js';
import { BridgeClient } from './fivem/bridge.js';
import { RconClient } from './fivem/rcon.js';
import { Journal } from './journal.js';
import { registerConsoleTools } from './tools/console.js';
import type { ToolContext } from './tools/registry.js';
import { registerResourceTools } from './tools/resources.js';
import { registerStatusTools } from './tools/status.js';

const INSTRUCTIONS = `Tools to see, control and live-test a LOCAL FiveM development server.
Typical loop: edit a resource's files → resource_restart (returns load errors) → test → server_console_read (since the returned cursor) → fix.
Start with \`status\`. Console tools return a cursor: pass it as \`since\` to get only newer lines.
Never invent a FiveM native, event or API: if unsure, say so.`;

export function createServer(config: Config, version: string): { server: McpServer; ctx: ToolContext } {
  const ctx: ToolContext = {
    config,
    bridge: new BridgeClient(config.bridge),
    rcon: new RconClient(config.rcon),
    journal: new Journal(config.logDir),
  };

  const server = new McpServer({ name: 'fivem-development-mcp', version }, { instructions: INSTRUCTIONS });

  registerStatusTools(server, ctx);
  registerConsoleTools(server, ctx);
  registerResourceTools(server, ctx);

  return { server, ctx };
}
