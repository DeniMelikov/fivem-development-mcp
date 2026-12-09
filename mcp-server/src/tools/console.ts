/**
 * Server console tools: read, wait for a line, run a command.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { FivemMcpError, formatError } from '../errors.js';
import { compileRegex, filterLines, formatLines, stripColors, type ConsoleLine } from '../fivem/console.js';
import type { CommandResult, ConsoleReadResult } from '../fivem/types.js';
import { defineTool, type ToolContext } from './registry.js';

const levelSchema = z
  .enum(['any', 'error', 'warn', 'warn+', 'info'])
  .optional()
  .describe('Keep only lines of this guessed severity. "warn+" = warnings and errors. FiveM has no real levels: errors are detected from "SCRIPT ERROR", red ^1 colour, "error", stack traces…');

export function registerConsoleTools(server: McpServer, ctx: ToolContext): void {
  defineTool(
    server,
    ctx,
    'server_console_read',
    {
      title: 'Read the server console',
      description:
        'Read the FXServer console (everything printed by the server and by server-side scripts), captured by the bridge in a ring buffer of the last 5000 lines. Use `since` with the cursor returned by a previous call (or by status/resource tools) to get only new lines. Filters: severity, resource name, regex. Returns lines as "#seq HH:MM:SS [channel] message" plus the next cursor.',
      input: {
        since: z.number().int().min(0).optional().describe('Only lines with a sequence number greater than this cursor.'),
        tail: z.number().int().min(1).max(1000).optional().describe('Return at most the last N matching lines (default 100).'),
        level: levelSchema,
        resource: z.string().min(1).optional().describe('Only lines printed by or mentioning this resource.'),
        regex: z.string().optional().describe('Only lines matching this JavaScript regex (case-insensitive).'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const regex = compileRegex(args.regex);
      const res = await ctx.bridge.call<ConsoleReadResult>('console.read', { since: args.since ?? 0 });
      const matching = filterLines(res.lines, { level: args.level, resource: args.resource, regex });
      const tail = args.tail ?? 100;
      const shown = matching.slice(-tail);
      const header = [
        `${matching.length} matching line(s) out of ${res.lines.length} read${matching.length > shown.length ? `, showing the last ${shown.length}` : ''}.`,
        `Next cursor: ${res.lastSeq}`,
        res.truncated ? 'Warning: some older lines were dropped from the buffer since this cursor.' : undefined,
      ].filter(Boolean);
      return {
        text: `${header.join('\n')}\n\n${shown.length ? formatLines(shown) : '(no lines)'}`,
        summary: `${matching.length} line(s), cursor ${res.lastSeq}`,
      };
    },
  );

  defineTool(
    server,
    ctx,
    'server_console_wait',
    {
      title: 'Wait for a server console line',
      description:
        'Block until a server console line matches a regex, or until the timeout. By default only lines printed AFTER this call starts are considered; pass `since` (a cursor) to also check lines printed since then. Use it to wait for a resource to print something, for a player to finish connecting, for a script to reach a point, etc. Returns the matching line with a few lines of context and the cursor.',
      input: {
        pattern: z.string().min(1).describe('JavaScript regex (case-insensitive) the line must match.'),
        timeoutMs: z.number().int().min(100).max(300000).optional().describe('Maximum wait in milliseconds (default 30000).'),
        since: z.number().int().min(0).optional().describe('Also consider lines after this cursor instead of only new lines.'),
        resource: z.string().min(1).optional().describe('Only consider lines printed by or mentioning this resource.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const regex = compileRegex(args.pattern);
      if (!regex) throw new FivemMcpError('pattern is empty', 'BAD_ARGUMENT');
      const timeoutMs = args.timeoutMs ?? 30000;
      const deadline = Date.now() + timeoutMs;

      let cursor = args.since;
      if (cursor === undefined) {
        const first = await ctx.bridge.call<ConsoleReadResult>('console.read', { since: 0, limit: 1 });
        cursor = first.lastSeq;
      }
      const seen: ConsoleLine[] = [];

      while (Date.now() < deadline) {
        const res: ConsoleReadResult = await ctx.bridge.call<ConsoleReadResult>('console.read', { since: cursor });
        const candidates = args.resource ? filterLines(res.lines, { resource: args.resource }) : res.lines;
        const hitIndex = candidates.findIndex((l) => regex.test(stripColors(l.message)));
        seen.push(...res.lines);
        if (hitIndex >= 0) {
          const hit = candidates[hitIndex] as ConsoleLine;
          const pos = seen.findIndex((l) => l.seq === hit.seq);
          const context = seen.slice(Math.max(0, pos - 5), pos + 6);
          return {
            text: `Matched after ${timeoutMs - (deadline - Date.now())} ms:\n${formatLines([hit])}\n\nContext:\n${formatLines(context)}\n\nNext cursor: ${res.lastSeq}`,
            summary: `matched "${args.pattern}"`,
          };
        }
        cursor = res.lastSeq;
        await sleep(Math.min(250, Math.max(0, deadline - Date.now())));
      }
      const recent = seen.slice(-15);
      return {
        isError: true,
        text: `Timeout: no console line matched /${args.pattern}/i within ${timeoutMs} ms. Cursor: ${cursor}.\n\nLast lines seen:\n${recent.length ? formatLines(recent) : '(none)'}`,
        summary: `timeout waiting for "${args.pattern}"`,
      };
    },
  );

  defineTool(
    server,
    ctx,
    'server_command',
    {
      title: 'Run a server console command',
      description:
        'Run a command in the FXServer console (as if typed in the server window), e.g. "refresh", "ensure my_resource", "status", "say hello", or any command registered by a resource. Returns the console lines printed in the following `waitMs` milliseconds. Goes through the bridge by default; falls back to RCON when the bridge is down and RCON is configured (needed e.g. to run "ensure fivem-mcp-bridge"). To start/stop/restart a resource prefer resource_start/resource_stop/resource_restart, which wait and report errors.',
      input: {
        command: z.string().min(1).max(2000).describe('The console command line.'),
        waitMs: z.number().int().min(0).max(30000).optional().describe('How long to collect console output after running it (default 500).'),
        via: z.enum(['auto', 'bridge', 'rcon']).optional().describe('Transport: "auto" (bridge, RCON if the bridge is unreachable), "bridge" or "rcon". Default auto.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (args) => {
      if (/[\r\n]/.test(args.command)) {
        throw new FivemMcpError('The command must be a single line.', 'BAD_ARGUMENT', 'Send one command per call.');
      }
      const via = args.via ?? 'auto';
      const waitMs = args.waitMs ?? 500;

      if (via !== 'rcon') {
        try {
          const res = await ctx.bridge.call<CommandResult>('command.exec', { command: args.command, waitMs }, waitMs + ctx.config.bridge.timeoutMs);
          return {
            text: `Executed via bridge: ${args.command}\nNext cursor: ${res.lastSeq}\n\nConsole output:\n${res.lines.length ? formatLines(res.lines) : '(nothing printed)'}`,
          };
        } catch (err) {
          const code = (err as { code?: string }).code;
          const bridgeDown = code === 'BRIDGE_NOT_STARTED' || code === 'BRIDGE_TIMEOUT';
          if (via === 'bridge' || !bridgeDown || !ctx.rcon.enabled) throw err;
          const out = await ctx.rcon.send(args.command, Math.max(3000, waitMs));
          return { text: `Bridge unavailable (${formatError(err).split('\n')[0]}), executed via RCON: ${args.command}\n\nOutput:\n${stripColors(out).trim() || '(nothing)'}` };
        }
      }
      const out = await ctx.rcon.send(args.command, Math.max(3000, waitMs));
      return { text: `Executed via RCON: ${args.command}\n\nOutput:\n${stripColors(out).trim() || '(nothing)'}` };
    },
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
