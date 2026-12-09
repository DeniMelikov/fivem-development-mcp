import { describe, expect, it } from 'vitest';
import { isLoopbackHost, parseConfig } from '../src/config.js';
import { sanitizeArgs } from '../src/journal.js';

describe('config', () => {
  it('uses safe defaults', () => {
    const c = parseConfig({});
    expect(c.bridge.url).toBe('http://127.0.0.1:30120/fivem-mcp-bridge');
    expect(c.dashboard).toEqual({ host: '127.0.0.1', port: 2604 });
    expect(c.allow).toEqual({ codeEval: false, dbWrite: false, kickBan: false, remoteBridge: false });
    expect(c.bridge.key).toBeUndefined();
  });

  it('parses booleans and numbers', () => {
    const c = parseConfig({ FIVEM_ALLOW_DB_WRITE: 'yes', DASHBOARD_PORT: '4000', FIVEM_BRIDGE_URL: 'http://localhost:30121/x/' });
    expect(c.allow.dbWrite).toBe(true);
    expect(c.dashboard.port).toBe(4000);
    expect(c.bridge.url).toBe('http://localhost:30121/x');
  });

  it('rejects invalid values', () => {
    expect(() => parseConfig({ DASHBOARD_PORT: 'abc' })).toThrow(/DASHBOARD_PORT/);
    expect(() => parseConfig({ FIVEM_ALLOW_CODE_EVAL: 'maybe' })).toThrow(/FIVEM_ALLOW_CODE_EVAL/);
  });

  it('refuses a remote bridge unless explicitly allowed', () => {
    expect(() => parseConfig({ FIVEM_BRIDGE_URL: 'http://192.168.1.10:30120/fivem-mcp-bridge' })).toThrow(/non-local/);
    expect(parseConfig({ FIVEM_BRIDGE_URL: 'http://192.168.1.10:30120/b', FIVEM_ALLOW_REMOTE_BRIDGE: 'true' }).allow.remoteBridge).toBe(true);
  });

  it('recognises loopback hosts', () => {
    for (const h of ['127.0.0.1', '127.1.2.3', 'localhost', '::1', '[::1]']) expect(isLoopbackHost(h)).toBe(true);
    for (const h of ['0.0.0.0', '10.0.0.1', 'example.com']) expect(isLoopbackHost(h)).toBe(false);
  });
});

describe('journal', () => {
  it('masks secrets and truncates long strings', () => {
    const out = sanitizeArgs({ command: 'say hi', password: 'x', nested: { apiKey: 'y' }, long: 'a'.repeat(600) }) as Record<string, unknown>;
    expect(out.command).toBe('say hi');
    expect(out.password).toBe('***');
    expect((out.nested as Record<string, unknown>).apiKey).toBe('***');
    expect((out.long as string).length).toBe(501);
  });
});
