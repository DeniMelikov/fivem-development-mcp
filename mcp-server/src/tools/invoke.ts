/**
 * Call natives, trigger events and call exports, on the server or on a player's client.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { callClient, playerLabel, playerParam } from '../fivem/clients.js';
import { defineTool, type ToolContext } from './registry.js';

interface CallResults {
  count: number;
  values: unknown[];
}

const argsSchema = z
  .array(z.unknown())
  .max(64)
  .optional()
  .describe('Arguments in order. Numbers, strings, booleans, null; {x, y, z} objects are converted to vector3 ({x, y, z, w} to vector4).');

const sideSchema = z.enum(['client', 'server']).describe('Where to run it: "client" (the player\'s game) or "server".');

/** Formats return values for Claude. Exported for tests. */
export function formatResults(r: CallResults): string {
  if (r.count === 0) return 'Returned nothing.';
  const text = `Returned ${r.count} value(s):\n${r.values.map((v, i) => `  [${i + 1}] ${JSON.stringify(v === undefined ? null : v)}`).join('\n')}`;
  // Big tables (e.g. a framework object) would flood the conversation.
  return text.length > MAX_RESULT_CHARS ? `${text.slice(0, MAX_RESULT_CHARS)}\n… (truncated, ${text.length} characters in total)` : text;
}

const MAX_RESULT_CHARS = 6000;

export function registerInvokeTools(server: McpServer, ctx: ToolContext): void {
  defineTool(
    server,
    ctx,
    'native_call',
    {
      title: 'Call a FiveM / GTA V native',
      description:
        'Call a native function by its PascalCase name (e.g. GetEntityCoords, SetEntityHealth, GetVehicleNumberPlateText) on a player\'s client or on the server, and return all its return values. Client and server natives differ. NEVER guess a native: check its exact name and parameters on https://docs.fivem.net/natives/ first. Useful to read or change game state while testing. A few server natives that would break the bridge or write files are refused.',
      input: {
        side: sideSchema,
        name: z.string().min(1).max(100).describe('Native name in PascalCase, e.g. GetEntityCoords.'),
        args: argsSchema,
        player: playerParam.describe('Target player for side="client" (server id or name).'),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (args) => {
      const params = { name: args.name, args: args.args ?? [], argc: args.args?.length ?? 0 };
      if (args.side === 'server') {
        const r = await ctx.bridge.call<CallResults>('native.call', params);
        return { text: `${args.name} on the server. ${formatResults(r)}` };
      }
      const res = await callClient<CallResults>(ctx.bridge, 'native.call', params, args.player);
      return { text: `${args.name} on ${playerLabel(res)}. ${formatResults(res.result)}`, target: playerLabel(res) };
    },
  );

  defineTool(
    server,
    ctx,
    'export_call',
    {
      title: 'Call a resource export',
      description:
        'Call an export of a running resource, like exports[\'resource\']:name(...) in Lua, on a player\'s client or on the server, and return all its return values. Client and server exports differ (client_export / server_export in fxmanifest.lua, or exports(...) in code). Read the resource code to get the exact export name and arguments; never guess them.',
      input: {
        side: sideSchema,
        resource: z.string().min(1).max(200).describe('Resource that provides the export, e.g. "ox_inventory".'),
        name: z.string().min(1).max(200).describe('Export name, e.g. "Search".'),
        args: argsSchema,
        player: playerParam.describe('Target player for side="client" (server id or name).'),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (args) => {
      const params = { resource: args.resource, name: args.name, args: args.args ?? [], argc: args.args?.length ?? 0 };
      const label = `exports['${args.resource}']:${args.name}`;
      if (args.side === 'server') {
        const r = await ctx.bridge.call<CallResults>('export.call', params);
        return { text: `${label} on the server. ${formatResults(r)}` };
      }
      const res = await callClient<CallResults>(ctx.bridge, 'export.call', params, args.player);
      return { text: `${label} on ${playerLabel(res)}. ${formatResults(res.result)}`, target: playerLabel(res) };
    },
  );

  defineTool(
    server,
    ctx,
    'event_trigger',
    {
      title: 'Trigger an event',
      description:
        'Trigger a FiveM event to test a script without clicking through the game. target = where the handler runs ("server" or "client"); from = who sends it:\n' +
        '- target "server", from "player" (default): TriggerServerEvent from the player\'s client, so the server handler sees `source` = that player. The handler must be registered with RegisterNetEvent.\n' +
        '- target "server", from "server": TriggerEvent on the server (local server event, no player source).\n' +
        '- target "client", from "server" (default): TriggerClientEvent to the player. The client handler must use RegisterNetEvent.\n' +
        '- target "client", from "player": TriggerEvent inside the player\'s client (local client event).\n' +
        'Never guess an event name: read it in the resource code first. Errors raised by handlers appear in server_console_read or client_console_read.',
      input: {
        target: sideSchema.describe('Where the event handler runs: "server" or "client".'),
        name: z.string().min(1).max(200).describe('Event name, e.g. "esx_garage:openMenu".'),
        args: argsSchema,
        from: z.enum(['player', 'server']).optional().describe('Who sends it (see the description). Default: "player" for target server, "server" for target client.'),
        player: playerParam,
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (args) => {
      const from = args.from ?? (args.target === 'server' ? 'player' : 'server');
      const params = { target: args.target, name: args.name, args: args.args ?? [], argc: args.args?.length ?? 0, player: args.player };
      if (from === 'server') {
        const r = await ctx.bridge.call<{ player?: number; playerName?: string }>('event.trigger', params);
        const to = r.player !== undefined ? ` to player ${r.player} (${r.playerName ?? '?'})` : '';
        return {
          text: `Event "${args.name}" triggered by the server on the ${args.target}${to}.`,
          target: r.player !== undefined ? `player ${r.player} (${r.playerName ?? '?'})` : undefined,
        };
      }
      const res = await callClient(ctx.bridge, 'event.trigger', params, args.player);
      return {
        text:
          args.target === 'server'
            ? `Event "${args.name}" sent to the server by ${playerLabel(res)} (source = ${res.player}).`
            : `Local client event "${args.name}" triggered inside ${playerLabel(res)}'s game.`,
        target: playerLabel(res),
      };
    },
  );
}
