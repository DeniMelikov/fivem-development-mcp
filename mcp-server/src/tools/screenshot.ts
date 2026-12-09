/**
 * `client_screenshot`: what the player sees, as an image Claude can look at.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { playerParam } from '../fivem/clients.js';
import { decodeDataUri, processImage } from '../fivem/image.js';
import { defineTool, type ToolContext } from './registry.js';

const fraction = z.number().min(0).max(1);

export function registerScreenshotTools(server: McpServer, ctx: ToolContext): void {
  defineTool(
    server,
    ctx,
    'client_screenshot',
    {
      title: 'Screenshot of a player\'s game',
      description:
        'Take a screenshot of what a player sees in game (world, HUD and NUI menus) and return it as an image you can look at. Works even when the game window is not in front. Requires the screenshot-basic resource on the server. Use `crop` to zoom on a part of the screen (fractions of the screen: x/y = top-left corner, width/height = size, e.g. the right half is {x: 0.5, y: 0, width: 0.5, height: 1}). The image is shrunk to `maxWidth` pixels (default 1280).',
      input: {
        player: playerParam,
        crop: z
          .object({ x: fraction, y: fraction, width: fraction, height: fraction })
          .optional()
          .describe('Part of the screen to keep, in fractions of the screen size (0 to 1).'),
        maxWidth: z.number().int().min(160).max(3840).optional().describe('Maximum width of the returned image in pixels (default 1280).'),
        format: z.enum(['jpeg', 'png']).optional().describe('Returned image format: "jpeg" (default, smaller) or "png" (sharp text).'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const format = args.format ?? 'jpeg';
      const res = await ctx.bridge.call<{ player: number; playerName: string; dataUri: string }>(
        'screenshot',
        { player: args.player, encoding: format === 'png' ? 'png' : 'jpg', quality: 0.92, timeoutMs: 15000 },
        25000,
      );
      const img = await processImage(decodeDataUri(res.dataUri), { crop: args.crop, maxWidth: args.maxWidth ?? 1280, format });
      const target = `player ${res.player} (${res.playerName})`;
      return {
        text: `Screenshot of ${target}: ${img.width}×${img.height} px${args.crop ? ` (cropped from ${img.originalWidth}×${img.originalHeight})` : ` (screen ${img.originalWidth}×${img.originalHeight})`}.`,
        images: [{ data: img.data.toString('base64'), mimeType: img.mimeType }],
        target,
      };
    },
  );
}
