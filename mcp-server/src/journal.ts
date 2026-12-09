/**
 * Journal of every action Claude performs through this MCP server.
 *
 * Each tool call is recorded (tool, arguments, target player, duration,
 * outcome) in memory, emitted to listeners (the dashboard, step 3) and appended
 * to a JSONL file: `<logDir>/journal-YYYY-MM-DD.jsonl`.
 */
import { EventEmitter } from 'node:events';
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { logger } from './logger.js';

export interface JournalEntry {
  id: number;
  /** ISO timestamp of the start of the call. */
  time: string;
  tool: string;
  args: Record<string, unknown>;
  /** Player the action targets (e.g. "Player 1"), when relevant. */
  target?: string;
  durationMs: number;
  ok: boolean;
  /** Short summary of the result or the error message. */
  summary: string;
}

/** Argument names whose values must never be written to the journal. */
const SECRET_KEYS = /pass(word)?|secret|token|key|auth|credential/i;
const MAX_STRING = 500;

/** Removes secrets and truncates long strings before journaling. Exported for tests. */
export function sanitizeArgs(value: unknown, depth = 0): unknown {
  if (depth > 4) return '…';
  if (typeof value === 'string') return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitizeArgs(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SECRET_KEYS.test(k) ? '***' : sanitizeArgs(v, depth + 1);
    }
    return out;
  }
  return value;
}

export class Journal extends EventEmitter {
  private readonly entries: JournalEntry[] = [];
  private nextId = 1;
  private dirReady: Promise<void> | undefined;

  constructor(
    private readonly logDir: string,
    private readonly capacity = 1000,
  ) {
    super();
  }

  /** Records a finished action. Never throws: journaling must not break a tool. */
  record(entry: Omit<JournalEntry, 'id'>): JournalEntry {
    const full: JournalEntry = { id: this.nextId++, ...entry, args: sanitizeArgs(entry.args) as Record<string, unknown> };
    this.entries.push(full);
    if (this.entries.length > this.capacity) this.entries.shift();
    this.emit('entry', full);
    void this.persist(full);
    return full;
  }

  /** Most recent entries, oldest first. */
  recent(limit = 100): JournalEntry[] {
    return this.entries.slice(-limit);
  }

  private async persist(entry: JournalEntry): Promise<void> {
    try {
      this.dirReady ??= mkdir(this.logDir, { recursive: true }).then(() => undefined);
      await this.dirReady;
      const day = entry.time.slice(0, 10);
      await appendFile(join(this.logDir, `journal-${day}.jsonl`), `${JSON.stringify(entry)}\n`, 'utf8');
    } catch (err) {
      logger.warn('Could not write the journal file', { error: String(err) });
    }
  }
}
