import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkServerDir, findServerDir, installIntoServer, normalisePastedPath, readEnvValue, resourceDestination } from '../src/setup/install.js';

const dirs: string[] = [];
function fakeServer(cfg = 'endpoint_add_tcp "0.0.0.0:30120"\r\nsv_master1 ""\r\nensure foo\r\n'): string {
  const root = mkdtempSync(join(tmpdir(), 'fivem-mcp-test-'));
  dirs.push(root);
  const server = join(root, 'my-server');
  mkdirSync(join(server, 'resources'), { recursive: true });
  writeFileSync(join(server, 'server.cfg'), cfg);
  writeFileSync(join(server, '.gitignore'), 'cache/\r\n');
  return server;
}

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('path handling', () => {
  it('cleans pasted paths', () => {
    expect(normalisePastedPath('  "C:\\Users\\me\\server"  ')).toMatch(/server$/);
    expect(normalisePastedPath('/srv/fivem/server.cfg')).toMatch(/fivem$/);
  });

  it('finds server.cfg in the folder or one level below', () => {
    const server = fakeServer();
    expect(findServerDir(server)).toBe(server);
    expect(findServerDir(join(server, '..'))).toBe(server);
    expect(findServerDir(join(server, 'server.cfg'))).toBe(server);
    expect(() => findServerDir(join(server, 'resources'))).toThrow(/server\.cfg/);
    expect(() => findServerDir(join(server, 'nope'))).toThrow(/existe pas/);
  });
});

describe('installIntoServer', () => {
  it('installs the resource, the key, the cfg lines and the gitignore entry', () => {
    const server = fakeServer();
    const envFile = join(server, '..', 'mcp.env');
    const report = installIntoServer({ serverPath: server, envFile });

    const env = readFileSync(envFile, 'utf8');
    const key = readEnvValue(env, 'FIVEM_BRIDGE_KEY');
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(readEnvValue(env, 'FIVEM_SERVER_DATA_PATH')).toBe(server);
    expect(readFileSync(join(resourceDestination(server), 'bridge.key'), 'utf8').trim()).toBe(key);
    expect(existsSync(join(resourceDestination(server), 'fxmanifest.lua'))).toBe(true);

    const cfg = readFileSync(join(server, 'server.cfg'), 'utf8');
    expect(cfg).toContain('ensure fivem-mcp-bridge\r\n');
    expect(cfg.indexOf('ensure fivem-mcp-bridge')).toBeLessThan(cfg.indexOf('ensure foo'));
    expect(readFileSync(join(server, '.gitignore'), 'utf8')).toContain('bridge.key');
    expect(report.warnings.join(' ')).toMatch(/Redémarrez/);

    const check = checkServerDir(server);
    expect(check).toMatchObject({ serverCfg: true, resourceInstalled: true, keyFile: true });
    expect(check.cfg).toMatchObject({ hasEnsure: true, hasAce: true, isUnlisted: true });

    // Running it again keeps the key and does not duplicate the lines.
    const again = installIntoServer({ serverPath: server, envFile });
    expect(readEnvValue(readFileSync(envFile, 'utf8'), 'FIVEM_BRIDGE_KEY')).toBe(key);
    expect(readFileSync(join(server, 'server.cfg'), 'utf8').match(/ensure fivem-mcp-bridge/g)).toHaveLength(1);
    expect(again.warnings).toHaveLength(0);
  });

  it('reuses a resource unzipped by hand instead of creating a duplicate', () => {
    const server = fakeServer();
    const manual = join(server, 'resources', '[tools]', 'fivem-mcp-bridge');
    mkdirSync(manual, { recursive: true });
    writeFileSync(join(manual, 'fxmanifest.lua'), "fx_version 'cerulean'\n");
    expect(resourceDestination(server)).toBe(manual);
    installIntoServer({ serverPath: server, envFile: join(server, '..', 'mcp.env') });
    expect(existsSync(join(manual, 'bridge.key'))).toBe(true);
    expect(existsSync(join(server, 'resources', '[mcp]'))).toBe(false);
  });

  it('links the resource and ignores the linked folder in git', () => {
    const server = fakeServer();
    // Link to a copy: linking writes bridge.key into the linked folder, never touch the real one.
    const source = join(server, '..', 'bridge-copy');
    mkdirSync(source);
    writeFileSync(join(source, 'fxmanifest.lua'), "fx_version 'cerulean'\n");
    installIntoServer({ serverPath: server, envFile: join(server, '..', 'mcp.env'), link: true, resourceSource: source });
    expect(existsSync(join(source, 'bridge.key'))).toBe(true);
    expect(checkServerDir(server).resourceLinked).toBe(true);
    expect(readFileSync(join(server, '.gitignore'), 'utf8')).toContain('resources/\\[mcp\\]/fivem-mcp-bridge/\r\n');
  });

  it('warns when the server may be listed publicly', () => {
    const server = fakeServer('ensure foo\n');
    const report = installIntoServer({ serverPath: server, envFile: join(server, '..', 'mcp.env') });
    expect(report.warnings.join(' ')).toMatch(/sv_master1/);
  });
});
