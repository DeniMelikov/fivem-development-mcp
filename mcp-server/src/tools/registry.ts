/**
 * Shared plumbing for MCP tools: context object, journaling and error
 * formatting. Every tool is registered through `defineTool` so that each call
 * ends up in the journal and every error reaches Claude with a hint.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { z } from 'zod';
import type { Config } from '../config.js';
import { formatError } from '../errors.js';
import type { BridgeClient } from '../fivem/bridge.js';
import type { ClientLog } from '../fivem/client-log.js';
import type { RconClient } from '../fivem/rcon.js';
import type { Journal } from '../journal.js';

/**
 * Shared state of the MCP server. Tools must read `ctx.bridge` / `ctx.config`
 * at call time (never cache them): `reload()` replaces them when the web page
 * links another FiveM server.
 */
export interface ToolContext {
  config: Config;
  bridge: BridgeClient;
  rcon: RconClient;
  /** Game client F8 console, read from the FiveM log files. */
  clientLog: ClientLog;
  journal: Journal;
  /** Re-reads the .env files and rebuilds the bridge and RCON clients. */
  reload(): void;
  /** Calls reload() if an .env file changed since the last load (e.g. linked from another instance's web page). */
  refreshIfChanged(): void;
}

/** What a tool handler returns. */
export interface ToolOutput {
  /** Text shown to Claude. */
  text: string;
  /** Short one-line summary for the journal (defaults to the first line of `text`). */
  summary?: string;
  /** Player targeted by the action, for the journal. */
  target?: string;
  /** Mark the result as an error while still returning useful text. */
  isError?: boolean;
  /** Images shown to Claude after the text (e.g. screenshots), base64 encoded. */
  images?: { data: string; mimeType: string }[];
}

export interface ToolSpec<Shape extends z.ZodRawShape> {
  title: string;
  description: string;
  input: Shape;
  annotations?: ToolAnnotations;
}

export function defineTool<Shape extends z.ZodRawShape>(
  server: McpServer,
  ctx: ToolContext,
  name: string,
  spec: ToolSpec<Shape>,
  handler: (args: z.infer<z.ZodObject<Shape>>) => Promise<ToolOutput>,
): void {
  server.registerTool(
    name,
    { title: spec.title, description: spec.description, inputSchema: spec.input, annotations: spec.annotations },
    // The SDK's generic callback type cannot be expressed for a generic Shape; arguments are validated by the SDK.
    (async (rawArgs: unknown) => {
      const args = (rawArgs ?? {}) as z.infer<z.ZodObject<Shape>>;
      const started = Date.now();
      try {
        ctx.refreshIfChanged();
        const out = await handler(args);
        ctx.journal.record({
          time: new Date(started).toISOString(),
          tool: name,
          args: args as Record<string, unknown>,
          target: out.target,
          durationMs: Date.now() - started,
          ok: !out.isError,
          summary: out.summary ?? firstLine(out.text),
        });
        const images = (out.images ?? []).map((i) => ({ type: 'image' as const, data: i.data, mimeType: i.mimeType }));
        return { content: [{ type: 'text' as const, text: out.text }, ...images], isError: out.isError ?? false };
      } catch (err) {
        const message = formatError(err);
        ctx.journal.record({
          time: new Date(started).toISOString(),
          tool: name,
          args: args as Record<string, unknown>,
          durationMs: Date.now() - started,
          ok: false,
          summary: firstLine(message),
        });
        return { content: [{ type: 'text' as const, text: message }], isError: true };
      }
    }) as never,
  );
}

function firstLine(text: string): string {
  const line = text.split('\n', 1)[0] ?? '';
  return line.length > 200 ? `${line.slice(0, 200)}…` : line;
}
