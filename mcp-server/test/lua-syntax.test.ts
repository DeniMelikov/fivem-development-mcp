// Parses every Lua file of the bridge resource, so a syntax error never reaches a server.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import luaparse from 'luaparse';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..', 'fivem-resource');

function luaFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return luaFiles(p);
    return name.endsWith('.lua') ? [p] : [];
  });
}

describe('bridge resource Lua syntax', () => {
  for (const file of luaFiles(root)) {
    it(file.slice(root.length + 1), () => {
      expect(() => luaparse.parse(readFileSync(file, 'utf8'), { luaVersion: '5.3' })).not.toThrow();
    });
  }
});
