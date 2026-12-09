/**
 * Game client tools: F8 console (read, wait, run a command).
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { FivemMcpError } from '../errors.js';
import { isGameLine, type ClientLogRead } from '../fivem/client-log.js';
import { callClient, playerLabel, playerParam } from '../fivem/clients.js';
import { compileRegex, filterLines, formatLines, stripColors, type ConsoleLine } from '../fivem/console.js';
import { defineTool, type ToolContext } from './registry.js';

const levelSchema = z
  .enum(['any', 'error', 'warn', 'warn+', 'info'])
  .optional()
  .describe('Keep only lines of this guessed severity. "warn+" = warnings and errors. Script errors look like "SCRIPT ERROR: @resource/file.lua:line: …".');

function header(res: ClientLogRead): string {
  return `Log file: ${res.file.name} (last written ${res.file.modified.toLocaleTimeString()})${res.reset ? '\nNote: the game was relaunched since your cursor, reading the new log file from the start.' : ''}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function registerClientTools(server: McpServer, ctx: ToolContext): void {
  defineTool(
    server,
    ctx,
    'client_console_read',
    {
      title: 'Read the game client console (F8)',
      description:
        'Read the F8 console of the FiveM game running on this PC: client-side script prints, client SCRIPT ERRORs, NUI and game messages. Read from the FiveM client log file (Windows), so it works even when F8 is closed. Use `since` with the cursor of a previous call to get only new lines. Filters: severity, resource, regex. By default only lines of the game process are shown (not the launcher).',
      input: {
        since: z.number().int().min(0).optional().describe('Only lines after this cursor (a line number of the current log file).'),
        tail: z.number().int().min(1).max(1000).optional().describe('Return at most the last N matching lines (default 100).'),
        level: levelSchema,
        resource: z.string().min(1).optional().describe('Only lines printed by or mentioning this resource.'),
        regex: z.string().optional().describe('Only lines matching this JavaScript regex (case-insensitive).'),
        allProcesses: z.boolean().optional().describe('Also show launcher / helper process lines (default false).'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const regex = compileRegex(args.regex);
      const res = ctx.clientLog.read(args.since ?? 0);
      const base = args.allProcesses ? res.lines : res.lines.filter(isGameLine);
      const matching = filterLines(base, { level: args.level, resource: args.resource, regex });
      const shown = matching.slice(-(args.tail ?? 100));
      return {
        text: `${header(res)}\n${matching.length} matching line(s)${matching.length > shown.length ? `, showing the last ${shown.length}` : ''}.\nNext cursor: ${res.lastSeq}\n\n${shown.length ? formatLines(shown) : '(no lines)'}`,
        summary: `${matching.length} client line(s), cursor ${res.lastSeq}`,
      };
    },
  );

  defineTool(
    server,
    ctx,
    'client_console_wait',
    {
      title: 'Wait for a game client console line',
      description:
        'Block until a line of the game client console (F8) matches a regex, or until the timeout. By default only lines printed after this call starts count; pass `since` to include lines since a cursor. Use it after an action in game to wait for a script to print something or fail.',
      input: {
        pattern: z.string().min(1).describe('JavaScript regex (case-insensitive) the line must match.'),
        timeoutMs: z.number().int().min(100).max(300000).optional().describe('Maximum wait in milliseconds (default 30000).'),
        since: z.number().int().min(0).optional().describe('Also consider lines after this cursor.'),
        resource: z.string().min(1).optional().describe('Only consider lines printed by or mentioning this resource.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const regex = compileRegex(args.pattern);
      if (!regex) throw new FivemMcpError('pattern is empty', 'BAD_ARGUMENT');
      const timeoutMs = args.timeoutMs ?? 30000;
      const deadline = Date.now() + timeoutMs;
      let cursor = args.since ?? ctx.clientLog.read(Number.MAX_SAFE_INTEGER).lastSeq;
      const seen: ConsoleLine[] = [];
      while (Date.now() < deadline) {
        const res: ClientLogRead = ctx.clientLog.read(cursor);
        const lines = res.lines.filter(isGameLine);
        seen.push(...lines);
        const candidates = args.resource ? filterLines(lines, { resource: args.resource }) : lines;
        const hit = candidates.find((l) => regex.test(stripColors(l.message)));
        if (hit) {
          const pos = seen.findIndex((l) => l.seq === hit.seq);
          return {
            text: `Matched after ${timeoutMs - (deadline - Date.now())} ms:\n${formatLines([hit])}\n\nContext:\n${formatLines(seen.slice(Math.max(0, pos - 5), pos + 6))}\n\nNext cursor: ${res.lastSeq}`,
            summary: `client matched "${args.pattern}"`,
          };
        }
        cursor = res.lastSeq;
        await sleep(Math.min(300, Math.max(0, deadline - Date.now())));
      }
      return {
        isError: true,
        text: `Timeout: no client console line matched /${args.pattern}/i within ${timeoutMs} ms. Cursor: ${cursor}.\n\nLast lines seen:\n${seen.length ? formatLines(seen.slice(-15)) : '(none)'}`,
        summary: `client timeout waiting for "${args.pattern}"`,
      };
    },
  );

  defineTool(
    server,
    ctx,
    'client_command',
    {
      title: 'Run a command in the game client console (F8)',
      description:
        "Run a command on a player's game client, exactly as if typed in the F8 console (client commands, e.g. \"e dance\", or resource commands like \"garage\"; no leading slash needed). Returns the client console lines printed in the following `waitMs`. For server console commands (refresh, ensure, give commands of admin menus…) use server_command instead.",
      input: {
        command: z.string().min(1).max(2000).describe('The command line, without the leading slash.'),
        player: playerParam,
        waitMs: z.number().int().min(0).max(30000).optional().describe('How long to collect client console output afterwards (default 800).'),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (args) => {
      const command = args.command.replace(/^\//, '');
      if (/[\r\n]/.test(command)) throw new FivemMcpError('The command must be a single line.', 'BAD_ARGUMENT');
      let cursor: number | undefined;
      try {
        cursor = ctx.clientLog.read(Number.MAX_SAFE_INTEGER).lastSeq;
      } catch {
        cursor = undefined; // No log access (not Windows): run the command anyway.
      }
      const res = await callClient(ctx.bridge, 'command', { command }, args.player);
      await sleep(args.waitMs ?? 800);
      let output = '(client console not readable on this system)';
      let next = '';
      if (cursor !== undefined) {
        const log = ctx.clientLog.read(cursor);
        const lines = log.lines.filter(isGameLine);
        output = lines.length ? formatLines(lines) : '(nothing printed)';
        next = `\nNext client console cursor: ${log.lastSeq}`;
      }
      return {
        text: `Executed on ${playerLabel(res)}: ${command}${next}\n\nClient console output:\n${output}`,
        target: playerLabel(res),
      };
    },
  );
}
