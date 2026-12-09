/**
 * Resource management tools: list, start, stop, restart.
 *
 * start/restart wait until the resource reports "started" and return the
 * console lines printed meanwhile, with errors pulled to the top, so Claude can
 * fix its code right away.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { extractErrors, formatLines, lineMatchesResource } from '../fivem/console.js';
import type { ResourceActionResult, ResourceInfo } from '../fivem/types.js';
import { defineTool, type ToolContext } from './registry.js';

const nameSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[^\s"'`;]+$/, 'resource names cannot contain spaces, quotes or ";"')
  .describe('Resource name (the folder name, without the [category] folder).');

const timeoutSchema = z.number().int().min(1000).max(300000).optional().describe('How long to wait for the resource to reach its target state (default 30000 ms).');

export function registerResourceTools(server: McpServer, ctx: ToolContext): void {
  defineTool(
    server,
    ctx,
    'resource_list',
    {
      title: 'List resources',
      description:
        'List the resources known by the server with their state (started, stopped, starting, stopping, uninitialized…), version and description. Use it to check a resource name or to see what is running. Newly added resource folders only appear after a refresh (resource_start/resource_restart refresh by default, or run server_command "refresh").',
      input: {
        state: z.enum(['started', 'stopped', 'starting', 'stopping', 'uninitialized', 'unknown']).optional().describe('Only resources in this state.'),
        filter: z.string().optional().describe('Only resources whose name contains this text (case-insensitive).'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const all = await ctx.bridge.call<ResourceInfo[]>('resource.list');
      const f = args.filter?.toLowerCase();
      const list = all
        .filter((r) => (!args.state || r.state === args.state) && (!f || r.name.toLowerCase().includes(f)))
        .sort((a, b) => a.name.localeCompare(b.name));
      const rows = list.map((r) => `${r.state.padEnd(13)} ${r.name}${r.version ? ` v${r.version}` : ''}${r.description ? `: ${r.description}` : ''}`);
      return {
        text: `${list.length} resource(s) (of ${all.length}):\n${rows.join('\n') || '(none)'}`,
        summary: `${list.length} resource(s)`,
      };
    },
  );

  const actions = [
    {
      name: 'resource_start',
      action: 'start' as const,
      title: 'Start a resource',
      description:
        'Start a resource and wait until it is running, then report the console output and any errors it printed while loading (Lua syntax errors, missing files, missing dependencies, SCRIPT ERROR…). Runs "refresh" first by default so new resources and fxmanifest.lua changes are picked up.',
    },
    {
      name: 'resource_stop',
      action: 'stop' as const,
      title: 'Stop a resource',
      description: 'Stop a running resource and wait until it is stopped. Reports the console output printed meanwhile (e.g. errors in onResourceStop handlers).',
    },
    {
      name: 'resource_restart',
      action: 'restart' as const,
      title: 'Restart a resource',
      description:
        'Restart a resource after you changed its code: refresh (by default) → stop → start, wait until it is running again, then report the console output and the errors it printed while loading. This is the main tool of the code → test → fix loop. If the resource was stopped, it is simply started. Errors that happen later (e.g. when a player triggers an event) appear in server_console_read.',
    },
  ];

  for (const a of actions) {
    defineTool(
      server,
      ctx,
      a.name,
      {
        title: a.title,
        description: a.description,
        input: {
          name: nameSchema,
          ...(a.action === 'stop'
            ? {}
            : { refresh: z.boolean().optional().describe('Run "refresh" first so new or changed fxmanifest.lua files are read (default true).') }),
          timeoutMs: timeoutSchema,
          settleMs: z
            .number()
            .int()
            .min(0)
            .max(30000)
            .optional()
            .describe('Extra time to keep collecting console output after the target state is reached, to catch errors printed during initialisation (default 1000 ms).'),
        },
        annotations: { readOnlyHint: false, destructiveHint: a.action !== 'start', idempotentHint: a.action !== 'restart', openWorldHint: false },
      },
      async (args) => {
        const timeoutMs = args.timeoutMs ?? 30000;
        const settleMs = args.settleMs ?? 1000;
        const refresh = a.action === 'stop' ? false : ((args as { refresh?: boolean }).refresh ?? true);
        const res = await ctx.bridge.call<ResourceActionResult>(
          `resource.${a.action}`,
          { name: args.name, refresh, timeoutMs, settleMs },
          timeoutMs + settleMs + ctx.config.bridge.timeoutMs,
        );
        return formatActionResult(res);
      },
    );
  }
}

/** Builds the text shown to Claude after start/stop/restart. Exported for tests. */
export function formatActionResult(res: ResourceActionResult): { text: string; summary: string; isError: boolean } {
  const errors = extractErrors(res.lines);
  const related = res.lines.filter((l) => lineMatchesResource(l, res.name));
  const target = res.action === 'stop' ? 'stopped' : 'started';
  const success = res.reached && res.after === target && errors.length === 0;

  let verdict: string;
  if (res.after === 'missing') verdict = `NOT FOUND: the server does not know a resource named "${res.name}".`;
  else if (!res.reached) verdict = `FAILED: "${res.name}" did not reach "${target}" within the timeout (state now: ${res.after}).`;
  else if (errors.length > 0) verdict = `${target.toUpperCase()} WITH ERRORS: "${res.name}" is ${res.after}, but ${errors.length} error line(s) were printed.`;
  else verdict = `OK: "${res.name}" ${res.before} → ${res.after} in ${res.elapsedMs} ms, no error detected.`;

  const parts = [verdict];
  if (res.after === 'missing') {
    parts.push('The server does not know this resource. Check the folder name, that it contains an fxmanifest.lua, and that it is inside resources/ (then refresh).');
  }
  if (errors.length) parts.push(`\nErrors:\n${formatLines(errors.slice(0, 40))}`);
  const log = related.length ? related : res.lines;
  if (log.length) parts.push(`\nConsole output (${related.length ? 'lines about this resource' : 'all lines'}, ${log.length}):\n${formatLines(log.slice(-80))}`);
  const lastSeq = res.lines.at(-1)?.seq;
  if (lastSeq !== undefined) parts.push(`\nNext cursor: ${lastSeq}`);
  return { text: parts.join('\n'), summary: verdict, isError: !success };
}
