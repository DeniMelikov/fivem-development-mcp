import { describe, expect, it } from 'vitest';
import { compileRegex, detectLevel, extractErrors, filterLines, lineMatchesResource, stripColors, type ConsoleLine } from '../src/fivem/console.js';

const line = (seq: number, message: string, channel = 'citizen-server-impl'): ConsoleLine => ({ seq, time: 0, channel, message });

describe('console helpers', () => {
  it('strips FiveM colour codes and ANSI escapes', () => {
    expect(stripColors('^1Error^7 \x1b[31mred\x1b[0m')).toBe('Error red');
  });

  it('detects levels', () => {
    expect(detectLevel(line(1, 'SCRIPT ERROR: @foo/server.lua:3: attempt to index a nil value'))).toBe('error');
    expect(detectLevel(line(2, '^1something bad'))).toBe('error');
    expect(detectLevel(line(3, 'Warning: deprecated native'))).toBe('warn');
    expect(detectLevel(line(4, 'Started resource foo'))).toBe('info');
  });

  it('matches lines of a resource by channel or content', () => {
    expect(lineMatchesResource(line(1, 'hello', 'script:my_res'), 'my_res')).toBe(true);
    expect(lineMatchesResource(line(2, 'SCRIPT ERROR: @my_res/server.lua:1'), 'my_res')).toBe(true);
    expect(lineMatchesResource(line(3, 'Started resource my_res'), 'my_res')).toBe(true);
    expect(lineMatchesResource(line(4, 'Started resource my_res_two'), 'my_res')).toBe(false);
  });

  it('filters by level, resource and regex', () => {
    const lines = [line(1, 'Started resource a'), line(2, 'SCRIPT ERROR: @a/x.lua:1: oops'), line(3, 'Warning: b')];
    expect(filterLines(lines, { level: 'error' }).map((l) => l.seq)).toEqual([2]);
    expect(filterLines(lines, { level: 'warn+' }).map((l) => l.seq)).toEqual([2, 3]);
    expect(filterLines(lines, { resource: 'a' }).map((l) => l.seq)).toEqual([1, 2]);
    expect(filterLines(lines, { regex: compileRegex('oops') }).map((l) => l.seq)).toEqual([2]);
    expect(extractErrors(lines).map((l) => l.seq)).toEqual([2]);
  });

  it('reports invalid regexes clearly', () => {
    expect(() => compileRegex('(')).toThrow(/Invalid regex/);
  });
});
