/**
 * Minimal logger.
 *
 * The MCP stdio transport uses stdout for protocol messages, so anything we
 * print for humans MUST go to stderr, never to stdout.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';

const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const minLevel: Level = (process.env.FIVEM_MCP_LOG_LEVEL as Level | undefined) ?? 'info';

function write(level: Level, msg: string, extra?: unknown): void {
  if (order[level] < order[minLevel]) return;
  const line = `[fivem-mcp] ${level.toUpperCase()} ${msg}`;
  process.stderr.write(extra === undefined ? `${line}\n` : `${line} ${safeJson(extra)}\n`);
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export const logger = {
  debug: (msg: string, extra?: unknown) => write('debug', msg, extra),
  info: (msg: string, extra?: unknown) => write('info', msg, extra),
  warn: (msg: string, extra?: unknown) => write('warn', msg, extra),
  error: (msg: string, extra?: unknown) => write('error', msg, extra),
};
