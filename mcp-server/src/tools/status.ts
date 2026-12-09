/**
 * `status`: global health check. Always the first tool to call.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { formatError } from '../errors.js';
import { stripColors } from '../fivem/console.js';
import type { BridgeStatus } from '../fivem/types.js';
import { defineTool, type ToolContext } from './registry.js';

export function registerStatusTools(server: McpServer, ctx: ToolContext): void {
  defineTool(
    server,
    ctx,
    'status',
    {
      title: 'FiveM server status',
      description:
        'Global status of the local FiveM dev server: is FXServer online, is the fivem-mcp-bridge resource reachable, connected players (server id, name, ping), number of started resources, OneSync and game build, and the current server console cursor. Call this first in a session, and whenever another tool reports the server or bridge as unreachable.',
      input: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const lines: string[] = [];
      try {
        const s = await ctx.bridge.call<BridgeStatus>('status');
        lines.push(
          `Server: ONLINE: "${stripColors(s.hostname)}"`,
          `Bridge: OK (${s.resourceName} v${s.bridgeVersion}) at ${ctx.bridge.url}`,
          `Uptime: ${formatDuration(s.uptimeMs)} | OneSync: ${s.onesync} | Game build: ${s.gameBuild}`,
          `Resources: ${s.resources.started} started / ${s.resources.total} known`,
          `Players: ${s.players.length}/${s.maxClients}`,
          ...s.players.map((p) => `  - [${p.id}] ${p.name} (ping ${p.ping} ms)`),
          `Server console cursor: ${s.console.lastSeq} (pass it as \`since\` to server_console_read to get only newer lines)`,
          `Local guard: ${s.localGuard.overridden ? 'OVERRIDDEN by mcp_allow_nonlocal' : s.localGuard.lan ? 'sv_lan 1' : 'server not listed (sv_master1 "")'}`,
        );
      } catch (err) {
        lines.push(`Bridge: NOT AVAILABLE: ${formatError(err)}`);
        try {
          const info = await ctx.bridge.serverInfo();
          const vars = (info.vars ?? {}) as Record<string, unknown>;
          const name = vars.sv_projectName ?? vars.sv_hostname;
          lines.push(
            `Server: ONLINE (seen through ${ctx.bridge.serverOrigin}/info.json), version ${String(info.server ?? '?')}`,
            ...(name ? [`Name: ${stripColors(String(name))}`] : []),
            `Resources known: ${Array.isArray(info.resources) ? info.resources.length : '?'}`,
            'If the server just started, it may still be loading: retry status in a few seconds.',
          );
        } catch (infoErr) {
          lines.push(`Server: OFFLINE: ${formatError(infoErr)}`);
        }
      }
      lines.push(`RCON fallback: ${ctx.rcon.enabled ? `configured (${ctx.config.rcon.host}:${ctx.config.rcon.port})` : 'not configured'}`);
      const page = `http://${ctx.config.dashboard.host}:${ctx.config.dashboard.port}`;
      lines.push(
        ctx.config.bridge.key
          ? `Web page: ${page}`
          : `No FiveM server is linked yet: ask the user to open ${page} and paste the path of their FiveM server folder (the one containing server.cfg).`,
      );
      return { text: lines.join('\n'), summary: lines[0] ?? 'status' };
    },
  );
}

function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${m}m${String(s % 60).padStart(2, '0')}s`;
}
