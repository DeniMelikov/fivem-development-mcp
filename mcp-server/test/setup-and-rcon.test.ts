import { describe, expect, it } from 'vitest';
import { decodeRconResponse, encodeRconRequest } from '../src/fivem/rcon.js';
import { analyseServerCfg, appendLine, insertBridgeLines, readEnvValue, upsertEnv } from '../src/setup/install.js';
import { formatActionResult } from '../src/tools/resources.js';

describe('rcon packets', () => {
  it('encodes requests with the 0xFFFFFFFF header', () => {
    const p = encodeRconRequest('pw', 'status');
    expect([...p.subarray(0, 4)]).toEqual([0xff, 0xff, 0xff, 0xff]);
    expect(p.subarray(4).toString()).toBe('rcon pw status');
  });

  it('decodes print responses', () => {
    const p = Buffer.concat([Buffer.from([0xff, 0xff, 0xff, 0xff]), Buffer.from('print hello\n')]);
    expect(decodeRconResponse(p)).toBe('hello\n');
  });
});

describe('setup helpers', () => {
  it('upserts env values', () => {
    const t = upsertEnv('A=1\nFIVEM_BRIDGE_KEY=\n', { FIVEM_BRIDGE_KEY: 'abc', B: '2' });
    expect(t).toBe('A=1\nFIVEM_BRIDGE_KEY=abc\nB=2\n');
    expect(readEnvValue(t, 'FIVEM_BRIDGE_KEY')).toBe('abc');
    expect(readEnvValue('X=\n', 'X')).toBeUndefined();
  });

  it('analyses server.cfg', () => {
    const cfg = 'endpoint_add_tcp "0.0.0.0:30125"\nensure foo\n# ensure fivem-mcp-bridge\nsv_master1 ""\n';
    expect(analyseServerCfg(cfg)).toEqual({ hasEnsure: false, hasAce: false, isUnlisted: true, port: 30125 });
    expect(analyseServerCfg('set sv_lan 1\nensure fivem-mcp-bridge\nadd_ace resource.fivem-mcp-bridge command allow').hasEnsure).toBe(true);
  });

  it('inserts the bridge before the first ensure and keeps CRLF', () => {
    const out = insertBridgeLines('a\r\nensure foo\r\n', true, true);
    const lines = out.split('\r\n');
    expect(lines.indexOf('ensure fivem-mcp-bridge')).toBeLessThan(lines.indexOf('ensure foo'));
    expect(out).not.toMatch(/[^\r]\n/);
    expect(appendLine('x\r\n', 'y')).toBe('x\r\ny\r\n');
  });
});

describe('resource action formatting', () => {
  const base = { name: 'foo', action: 'restart' as const, before: 'started', elapsedMs: 120 };
  it('reports success', () => {
    const r = formatActionResult({ ...base, after: 'started', reached: true, lines: [{ seq: 5, time: 0, channel: 'x', message: 'Started resource foo' }] });
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/^OK/);
    expect(r.text).toMatch(/Next cursor: 5/);
  });
  it('reports load errors', () => {
    const r = formatActionResult({ ...base, after: 'started', reached: true, lines: [{ seq: 6, time: 0, channel: 'script:foo', message: 'SCRIPT ERROR: @foo/s.lua:1: boom' }] });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/WITH ERRORS/);
  });
  it('reports a missing resource', () => {
    const r = formatActionResult({ ...base, before: 'missing', after: 'missing', reached: false, lines: [] });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/does not know this resource/);
  });
});
