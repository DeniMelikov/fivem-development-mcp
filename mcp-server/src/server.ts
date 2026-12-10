/**
 * Builds the MCP server: config, clients, journal and tool registration.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { envFilesStamp, loadConfig, type Config } from './config.js';
import { BridgeClient } from './fivem/bridge.js';
import { ClientLog } from './fivem/client-log.js';
import { RconClient } from './fivem/rcon.js';
import { Journal } from './journal.js';
import { logger } from './logger.js';
import { registerClientTools } from './tools/client.js';
import { registerConsoleTools } from './tools/console.js';
import { registerInvokeTools } from './tools/invoke.js';
import { registerPlayerTools } from './tools/player.js';
import type { ToolContext } from './tools/registry.js';
import { registerResourceTools } from './tools/resources.js';
import { registerScreenshotTools } from './tools/screenshot.js';
import { registerStatusTools } from './tools/status.js';
import { registerWaitTool } from './tools/wait.js';

const INSTRUCTIONS = `Tools to see, control and live-test a LOCAL FiveM development server.
Typical loop: edit a resource's files → resource_restart (returns load errors) → test → server_console_read (since the returned cursor) → fix.
Start with \`status\`. Console tools return a cursor: pass it as \`since\` to get only newer lines.
Never invent a FiveM native, event or API: if unsure, say so.`;

/** Creates the shared context (also used alone by `setup`, without MCP). */
export function createContext(config: Config): ToolContext {
  let stamp = envFilesStamp();
  const ctx: ToolContext = {
    config,
    bridge: new BridgeClient(config.bridge),
    rcon: new RconClient(config.rcon),
    clientLog: new ClientLog(config.clientLogDir),
    journal: new Journal(config.logDir),
    reload() {
      stamp = envFilesStamp();
      const next = loadConfig();
      ctx.config = next;
      ctx.bridge = new BridgeClient(next.bridge);
      ctx.rcon = new RconClient(next.rcon);
      ctx.clientLog = new ClientLog(next.clientLogDir);
      logger.info(`Configuration reloaded (bridge: ${next.bridge.url})`);
    },
    refreshIfChanged() {
      if (envFilesStamp() !== stamp) ctx.reload();
    },
  };
  return ctx;
}

export function createServer(ctx: ToolContext, version: string): McpServer {
  const server = new McpServer({ name: 'fivem-development-mcp', version }, { instructions: INSTRUCTIONS });
  registerStatusTools(server, ctx);
  registerConsoleTools(server, ctx);
  registerResourceTools(server, ctx);
  registerClientTools(server, ctx);
  registerPlayerTools(server, ctx);
  registerInvokeTools(server, ctx);
  registerScreenshotTools(server, ctx);
  registerWaitTool(server, ctx);
  return server;
}
