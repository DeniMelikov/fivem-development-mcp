/**
 * `wait`: pause between two actions (an animation, a menu, a loading screen…).
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { defineTool, type ToolContext } from './registry.js';

export function registerWaitTool(server: McpServer, ctx: ToolContext): void {
  defineTool(
    server,
    ctx,
    'wait',
    {
      title: 'Wait',
      description: 'Wait a number of milliseconds, e.g. for an animation, a menu or a loading screen, before the next action or screenshot.',
      input: { ms: z.number().int().min(1).max(60000).describe('Milliseconds to wait (max 60000).') },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      await new Promise((r) => setTimeout(r, args.ms));
      return { text: `Waited ${args.ms} ms.` };
    },
  );
}
