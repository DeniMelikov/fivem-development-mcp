/**
 * Helpers to filter and format console lines captured by the bridge.
 */

/** One console line as stored by the bridge ring buffer. */
export interface ConsoleLine {
  /** Monotonic sequence number, used as a cursor. */
  seq: number;
  /** Epoch milliseconds (server clock). */
  time: number;
  /** Console channel given by FiveM, e.g. `script:my_resource` or `citizen-server-impl`. */
  channel: string;
  message: string;
}

export type ConsoleLevel = 'error' | 'warn' | 'info';

// FiveM colour codes (^0-^9) and ANSI escape sequences.
// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*[A-Za-z]/g;
const FIVEM_COLOR = /\^[0-9]/g;

export function stripColors(text: string): string {
  return text.replace(ANSI, '').replace(FIVEM_COLOR, '');
}

const ERROR_PATTERNS = [
  /SCRIPT ERROR/i,
  /\berror\b/i,
  /couldn'?t (start|load|find)/i,
  /failed to/i,
  /\bstack traceback\b/i,
  /attempt to (call|index|perform|compare|concatenate)/i,
  /\bexception\b/i,
  /unexpected symbol/i,
];
const WARN_PATTERNS = [/\bwarn(ing)?\b/i, /\bdeprecated\b/i, /\bnot found\b/i];

/** Best-effort severity guess: FiveM console lines carry no level. */
export function detectLevel(line: Pick<ConsoleLine, 'message'>): ConsoleLevel {
  const raw = line.message;
  const text = stripColors(raw);
  // ^1 (red) is the usual FiveM colour for errors, ^3 (yellow) for warnings.
  if (raw.includes('^1') || ERROR_PATTERNS.some((p) => p.test(text))) return 'error';
  if (raw.includes('^3') || WARN_PATTERNS.some((p) => p.test(text))) return 'warn';
  return 'info';
}

/** True when the line was printed by, or mentions, the given resource. */
export function lineMatchesResource(line: ConsoleLine, resource: string): boolean {
  const r = resource.toLowerCase();
  const ch = line.channel.toLowerCase();
  // Channels seen in FXServer: "script:<res>", "resources:<res>", "resources:<res>:stream".
  if (ch === r || ch.split(':').slice(1).includes(r)) return true;
  const msg = stripColors(line.message).toLowerCase();
  if (msg.includes(`@${r}/`) || msg.includes(`[${r}]`) || msg.includes(`'${r}'`) || msg.includes(`"${r}"`)) return true;
  // "Started resource foo" must not match "Started resource foo_bar".
  return new RegExp(`resource ${escapeRegex(r)}(?![\\w-])`).test(msg);
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface ConsoleFilter {
  level?: ConsoleLevel | 'warn+' | 'any';
  resource?: string;
  regex?: RegExp;
}

export function filterLines(lines: ConsoleLine[], filter: ConsoleFilter): ConsoleLine[] {
  return lines.filter((line) => {
    if (filter.level && filter.level !== 'any') {
      const lvl = detectLevel(line);
      if (filter.level === 'warn+' ? lvl === 'info' : lvl !== filter.level) return false;
    }
    if (filter.resource && !lineMatchesResource(line, filter.resource)) return false;
    if (filter.regex && !filter.regex.test(stripColors(line.message))) return false;
    return true;
  });
}

/** Compiles a user regex with a clear error message. */
export function compileRegex(pattern: string | undefined, flags = 'i'): RegExp | undefined {
  if (pattern === undefined || pattern === '') return undefined;
  try {
    return new RegExp(pattern, flags);
  } catch (err) {
    throw new Error(`Invalid regex "${pattern}": ${(err as Error).message}`, { cause: err });
  }
}

/** Formats lines as `#seq HH:MM:SS [channel] message`, one per line. */
export function formatLines(lines: ConsoleLine[]): string {
  return lines
    .map((l) => {
      // Local time: the server runs on this machine, so it matches the server window.
      const d = new Date(l.time);
      const t = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
      return `#${l.seq} ${t} [${l.channel}] ${stripColors(l.message).trimEnd()}`;
    })
    .join('\n');
}

/** Extracts the lines that look like errors, e.g. after a resource restart. */
export function extractErrors(lines: ConsoleLine[]): ConsoleLine[] {
  return lines.filter((l) => detectLevel(l) === 'error');
}
