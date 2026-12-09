import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ClientLog, isGameLine, logBaseEpoch, parseClientLogLine } from '../src/fivem/client-log.js';
import { detectLevel, lineMatchesResource } from '../src/fivem/console.js';

const SAMPLE = [
  '[      8843] [         FiveM]             MainThrd/ --- BEGIN LOGGING AT Wed Dec  9 16:35:10 2026 ---',
  '[      9031] [         FiveM]             MainThrd/ Got ros:legit process - pid 32032',
  '[     75625] [b3570_GTAProce]             MainThrd/ ^1SCRIPT ERROR: @sirp-admin/config.lua:7: No such export getSharedObject^7',
  '[   1031343] [b3570_GTAProce]             MainThrd/ [sirp-weather] Meteo appliquee',
  '',
].join('\r\n');

describe('client log parsing', () => {
  it('parses lines and computes times from the BEGIN LOGGING line', () => {
    const raw = SAMPLE.split('\r\n');
    const base = logBaseEpoch(raw);
    expect(base).toBe(Date.UTC(2026, 11, 9, 16, 35, 10) - 8843);
    const l = parseClientLogLine(raw[2] as string, 3, base);
    expect(l.channel).toBe('b3570_GTAProce/MainThrd');
    expect(isGameLine(l)).toBe(true);
    expect(detectLevel(l)).toBe('error');
    expect(lineMatchesResource(l, 'sirp-admin')).toBe(true);
    expect(isGameLine(parseClientLogLine(raw[1] as string, 2, base))).toBe(false);
  });

  it('reads the newest log file with cursors', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fivem-log-'));
    try {
      writeFileSync(join(dir, 'CitizenFX_log_old.log'), 'old\n');
      utimesSync(join(dir, 'CitizenFX_log_old.log'), new Date(2020, 1, 1), new Date(2020, 1, 1));
      writeFileSync(join(dir, 'CitizenFX_log_new.log'), SAMPLE);
      const log = new ClientLog(dir);
      const all = log.read(0);
      expect(all.file.name).toBe('CitizenFX_log_new.log');
      expect(all.lastSeq).toBe(4);
      expect(log.read(2).lines.map((l) => l.seq)).toEqual([3, 4]);
      expect(log.read(99).reset).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('explains when the folder is unknown', () => {
    expect(() => new ClientLog(undefined).read()).toThrow(/unknown/);
  });
});
