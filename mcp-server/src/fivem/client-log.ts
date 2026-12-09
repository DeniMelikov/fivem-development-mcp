/**
 * Game client console (F8), read from the FiveM client log files.
 *
 * FiveM has no Lua API to listen to the client console, but every FiveM client
 * writes everything it prints (F8 console, script errors, NUI messages) to
 * %LOCALAPPDATA%\FiveM\FiveM.app\logs\CitizenFX_log_<date>.log, one file per
 * launch. The MCP server runs on the same PC as the game, so it reads them.
 *
 * Line format: `[    101656] [b3570_GTAProce]             MainThrd/ message`
 *               (ms since launch) (process)                (thread)
 */
import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { FivemMcpError } from '../errors.js';
import type { ConsoleLine } from './console.js';

export interface ClientLogFile {
  path: string;
  name: string;
  modified: Date;
}

export interface ClientLogRead {
  file: ClientLogFile;
  lines: ConsoleLine[];
  /** Number of lines in the file: pass it as `since` next time. */
  lastSeq: number;
  /** True when `since` was beyond the end of this file (the game was relaunched, new log file). */
  reset: boolean;
}

const LINE = /^\[\s*(\d+)\]\s*\[\s*([^\]]*?)\s*\]\s*(.*?)\/ ?(.*)$/;

/** Parses one log line. Exported for tests. */
export function parseClientLogLine(raw: string, seq: number, baseEpochMs: number): ConsoleLine {
  const m = LINE.exec(raw);
  if (!m) return { seq, time: baseEpochMs, channel: '', message: raw };
  const [, ms, proc, thread, message] = m;
  return { seq, time: baseEpochMs + Number(ms), channel: `${proc}/${(thread ?? '').trim()}`, message: message ?? '' };
}

/** Epoch of "ms = 0" from the "--- BEGIN LOGGING AT <date> ---" line (UTC). Exported for tests. */
export function logBaseEpoch(lines: string[]): number {
  for (const raw of lines.slice(0, 50)) {
    const m = /^\[\s*(\d+)\].*--- BEGIN LOGGING AT (.+?) ---/.exec(raw);
    if (m && m[1] && m[2]) {
      // The header date is written in UTC (checked against the file modification time).
      const date = Date.parse(`${m[2].replace(/\s+/g, ' ')} UTC`);
      if (!Number.isNaN(date)) return date - Number(m[1]);
    }
  }
  return 0;
}

/** True for lines printed by the game process (scripts, F8), not by the launcher or other helpers. */
export function isGameLine(line: ConsoleLine): boolean {
  return /GTAProce/i.test(line.channel);
}

export class ClientLog {
  constructor(private readonly dir: string | undefined) {}

  private requireDir(): string {
    if (!this.dir) {
      throw new FivemMcpError(
        'The FiveM client log folder is unknown on this system.',
        'CLIENT_LOG_UNKNOWN',
        'The game client console is read from the FiveM log files, which only exist on Windows. Set FIVEM_CLIENT_LOG_DIR if FiveM is installed elsewhere.',
      );
    }
    if (!existsSync(this.dir)) {
      throw new FivemMcpError(`FiveM client log folder not found: ${this.dir}`, 'CLIENT_LOG_MISSING', 'Is FiveM installed on this PC? Set FIVEM_CLIENT_LOG_DIR if it is installed elsewhere.');
    }
    return this.dir;
  }

  /** The most recently written log file (the running game, or the last one). */
  latest(): ClientLogFile {
    const dir = this.requireDir();
    const files = readdirSync(dir)
      .filter((n) => /^CitizenFX_log_.*\.log$/i.test(n))
      .map((name) => {
        const path = join(dir, name);
        return { path, name, modified: statSync(path).mtime };
      })
      .sort((a, b) => b.modified.getTime() - a.modified.getTime());
    const first = files[0];
    if (!first) throw new FivemMcpError('No FiveM client log file yet.', 'CLIENT_LOG_EMPTY', 'Launch FiveM and connect to the server first.');
    return first;
  }

  /** Lines after line number `since` of the latest log file. */
  read(since = 0): ClientLogRead {
    const file = this.latest();
    const text = readWhole(file.path);
    const raw = text.split(/\r?\n/);
    if (raw.at(-1) === '') raw.pop();
    const base = logBaseEpoch(raw);
    const reset = since > raw.length;
    const from = reset ? 0 : since;
    const lines: ConsoleLine[] = [];
    for (let i = from; i < raw.length; i++) lines.push(parseClientLogLine(raw[i] as string, i + 1, base));
    return { file, lines, lastSeq: raw.length, reset };
  }
}

/** Reads a file that the game keeps open for writing. */
function readWhole(path: string): string {
  const fd = openSync(path, 'r');
  try {
    const size = statSync(path).size;
    const buf = Buffer.alloc(size);
    let off = 0;
    while (off < size) {
      const n = readSync(fd, buf, off, size - off, off);
      if (n <= 0) break;
      off += n;
    }
    return buf.subarray(0, off).toString('utf8');
  } finally {
    closeSync(fd);
  }
}
