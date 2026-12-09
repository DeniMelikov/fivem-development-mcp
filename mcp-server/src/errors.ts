/**
 * Error type used everywhere in the MCP server.
 *
 * Tool results are read by Claude, so every error carries a short `hint`
 * telling it what to do next (start the server, run setup, enable an option…).
 */
export class FivemMcpError extends Error {
  constructor(
    message: string,
    /** Stable machine-readable code, e.g. `BRIDGE_UNREACHABLE`. */
    public readonly code: string,
    /** What Claude (or the human) should do to fix it. */
    public readonly hint?: string,
  ) {
    super(message);
    this.name = 'FivemMcpError';
  }
}

/** Formats any thrown value into a readable multi-line message. */
export function formatError(err: unknown): string {
  if (err instanceof FivemMcpError) {
    return `[${err.code}] ${err.message}${err.hint ? `\nHint: ${err.hint}` : ''}`;
  }
  if (err instanceof Error) return err.message;
  return String(err);
}
