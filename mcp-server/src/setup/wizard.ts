/**
 * `npx fivem-development-mcp setup`: installation assistant.
 *
 * 1. Finds the FiveM server data folder (the one with server.cfg).
 * 2. Generates the shared bridge key (or keeps the existing one).
 * 3. Writes the MCP .env (default ~/.fivem-development-mcp/.env).
 * 4. Installs the fivem-mcp-bridge resource into resources/[mcp]/ and writes its bridge.key.
 * 5. Adds the needed lines to server.cfg (after confirmation).
 * 6. Prints the configuration for Claude Code and Claude Desktop.
 *
 * Options: --server <path>  --env <file>  --link (junction instead of copy, for contributors)  --yes (accept defaults)
 */
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { USER_ENV_FILE } from '../config.js';
import { PACKAGE_ROOT } from '../version.js';

const RESOURCE_NAME = 'fivem-mcp-bridge';

interface Options {
  server?: string;
  env: string;
  link: boolean;
  yes: boolean;
}

function parseArgs(argv: string[]): Options {
  const opts: Options = { env: USER_ENV_FILE, link: false, yes: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--server') opts.server = argv[++i];
    else if (a === '--env') opts.env = resolve(argv[++i] ?? USER_ENV_FILE);
    else if (a === '--link') opts.link = true;
    else if (a === '--yes' || a === '-y') opts.yes = true;
    else throw new Error(`Unknown setup option: ${a}`);
  }
  return opts;
}

/** Updates or appends KEY=value lines in a dotenv text. Exported for tests. */
export function upsertEnv(text: string, values: Record<string, string>): string {
  const lines = text.replace(/(\r?\n)+$/, '').split(/\r?\n/);
  const done = new Set<string>();
  const out = lines.map((line) => {
    const m = /^\s*([A-Z0-9_]+)\s*=/.exec(line);
    if (m && m[1] && m[1] in values) {
      done.add(m[1]);
      return `${m[1]}=${values[m[1]]}`;
    }
    return line;
  });
  for (const [k, v] of Object.entries(values)) if (!done.has(k)) out.push(`${k}=${v}`);
  return out.join('\n').replace(/\n*$/, '\n');
}

/** Reads one KEY from a dotenv text. Exported for tests. */
export function readEnvValue(text: string, key: string): string | undefined {
  const m = new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm').exec(text);
  const v = m?.[1]?.trim().replace(/^["']|["']$/g, '');
  return v ? v : undefined;
}

/** Analyses server.cfg for the lines the bridge needs. Exported for tests. */
export function analyseServerCfg(cfg: string): { hasEnsure: boolean; hasAce: boolean; isUnlisted: boolean; port: number } {
  const active = cfg
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*$/, '').trim())
    .filter(Boolean);
  const hasEnsure = active.some((l) => new RegExp(`^(ensure|start)\\s+${RESOURCE_NAME}\\b`).test(l));
  const hasAce = active.some((l) => new RegExp(`^add_ace\\s+resource\\.${RESOURCE_NAME}\\s+command\\s+allow`).test(l));
  const isUnlisted = active.some((l) => /^(set\s+)?sv_master1\s+""/.test(l) || /^sets?\s+sv_lan\s+"?(1|true)"?/.test(l) || /^sv_lan\s+"?(1|true)"?/.test(l));
  const endpoint = active.map((l) => /^endpoint_add_tcp\s+"[^"]*:(\d+)"/.exec(l)).find(Boolean);
  return { hasEnsure, hasAce, isUnlisted, port: endpoint?.[1] ? Number(endpoint[1]) : 30120 };
}

/** Inserts the bridge lines before the first `ensure`/`start` so it captures other resources' startup. */
export function insertBridgeLines(cfg: string, needAce: boolean, needEnsure: boolean): string {
  const block = [
    '# --- fivem-development-mcp bridge (DEVELOPMENT SERVER ONLY) ---',
    ...(needAce ? [`add_ace resource.${RESOURCE_NAME} command allow`] : []),
    ...(needEnsure ? [`ensure ${RESOURCE_NAME}`] : []),
    '',
  ];
  const eol = detectEol(cfg);
  const lines = cfg.split(/\r?\n/);
  const idx = lines.findIndex((l) => /^\s*(ensure|start)\s+/.test(l));
  if (idx === -1) return `${cfg.replace(/(\r?\n)*$/, eol)}${eol}${block.join(eol)}`;
  lines.splice(idx, 0, ...block);
  return lines.join(eol);
}

/** Keeps the file's own line endings (server.cfg is often CRLF on Windows). */
export function detectEol(text: string): string {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

/** Appends one line to a text file content, keeping its line endings. */
export function appendLine(text: string, line: string): string {
  const eol = detectEol(text);
  return `${text.replace(/(\r?\n)*$/, eol)}${line}${eol}`;
}

function findResourceSource(): string {
  const candidates = [join(PACKAGE_ROOT, 'fivem-resource'), join(PACKAGE_ROOT, '..', 'fivem-resource')];
  const found = candidates.find((p) => existsSync(join(p, 'fxmanifest.lua')));
  if (!found) throw new Error(`Cannot find the bridge resource (looked in: ${candidates.join(', ')}).`);
  return found;
}

export async function runSetup(argv: string[]): Promise<void> {
  const opts = parseArgs(argv);
  const rl = createInterface({ input: stdin, output: stdout });
  const ask = async (q: string, def: string): Promise<string> => {
    if (opts.yes) return def;
    const a = (await rl.question(`${q}${def ? ` [${def}]` : ''}: `)).trim();
    return a || def;
  };
  const confirm = async (q: string, def = true): Promise<boolean> => {
    const a = (await ask(`${q} (${def ? 'Y/n' : 'y/N'})`, '')).toLowerCase();
    return a === '' ? def : a.startsWith('y') || a.startsWith('o');
  };
  const say = (s = '') => stdout.write(`${s}\n`);

  try {
    say('fivem-development-mcp setup: DEVELOPMENT SERVERS ONLY\n');

    // 1. Server folder
    const defServer = opts.server ?? (existsSync(join(process.cwd(), 'server.cfg')) ? process.cwd() : '');
    const serverDir = resolve(await ask('FiveM server data folder (the one containing server.cfg)', defServer));
    const cfgPath = join(serverDir, 'server.cfg');
    if (!existsSync(cfgPath)) throw new Error(`No server.cfg in ${serverDir}`);
    const cfg = readFileSync(cfgPath, 'utf8');
    const analysis = analyseServerCfg(cfg);

    // 2. Key (keep the existing one so an installed bridge keeps working)
    const envText = existsSync(opts.env) ? readFileSync(opts.env, 'utf8') : '';
    const existingKey = readEnvValue(envText, 'FIVEM_BRIDGE_KEY');
    const key = existingKey && /^[a-f0-9]{64}$/.test(existingKey) ? existingKey : randomBytes(32).toString('hex');
    say(existingKey === key ? '✔ Keeping the existing bridge key.' : '✔ Generated a new 256-bit bridge key.');

    // 3. .env
    mkdirSync(dirname(opts.env), { recursive: true });
    const base = envText || readTemplate();
    writeFileSync(
      opts.env,
      upsertEnv(base, {
        FIVEM_BRIDGE_URL: `http://127.0.0.1:${analysis.port}/${RESOURCE_NAME}`,
        FIVEM_BRIDGE_KEY: key,
        FIVEM_SERVER_DATA_PATH: serverDir,
      }),
      { encoding: 'utf8', mode: 0o600 },
    );
    say(`✔ Wrote ${opts.env}`);

    // 4. Resource
    const src = findResourceSource();
    const dest = join(serverDir, 'resources', '[mcp]', RESOURCE_NAME);
    mkdirSync(dirname(dest), { recursive: true });
    if (existsSync(dest) || isBrokenLink(dest)) {
      const isLink = lstatSync(dest).isSymbolicLink();
      if (opts.link || isLink) rmSync(dest, { recursive: !isLink, force: true });
    }
    if (opts.link) {
      symlinkSync(src, dest, 'junction');
      say(`✔ Linked ${dest} → ${src}`);
    } else {
      cpSync(src, dest, { recursive: true, filter: (p) => !p.endsWith('bridge.key') });
      say(`✔ Installed the bridge resource in ${dest}`);
    }
    writeFileSync(join(dest, 'bridge.key'), `${key}\n`, { encoding: 'utf8', mode: 0o600 });
    say('✔ Wrote bridge.key (keep it out of git)');

    // 5. server.cfg
    if (!analysis.hasAce || !analysis.hasEnsure) {
      say('\nserver.cfg needs:');
      if (!analysis.hasAce) say(`  add_ace resource.${RESOURCE_NAME} command allow   # lets the bridge run refresh/ensure/console commands`);
      if (!analysis.hasEnsure) say(`  ensure ${RESOURCE_NAME}`);
      if (await confirm('Add these lines to server.cfg now (before the first ensure)?')) {
        writeFileSync(cfgPath, insertBridgeLines(cfg, !analysis.hasAce, !analysis.hasEnsure), 'utf8');
        say('✔ server.cfg updated');
      }
    } else {
      say('✔ server.cfg already starts the bridge');
    }
    if (!analysis.isUnlisted) {
      say('\n⚠ server.cfg has neither `sv_master1 ""` nor `sv_lan 1`: the bridge will REFUSE to start.');
      say('  Add `sv_master1 ""` (do not list the server publicly) to server.cfg. This tool is for dev servers only.');
    }

    // .gitignore of the server folder
    // A linked resource points into this repository: ignore the whole folder, not only the key.
    const gi = join(serverDir, '.gitignore');
    const ignoreEntry = opts.link ? `resources/\\[mcp\\]/${RESOURCE_NAME}/` : 'bridge.key';
    if (existsSync(gi) && !readFileSync(gi, 'utf8').split(/\r?\n/).some((l) => l.trim() === ignoreEntry)) {
      if (await confirm(`Add "${ignoreEntry}" to ${gi}?`)) {
        writeFileSync(gi, appendLine(readFileSync(gi, 'utf8'), ignoreEntry), 'utf8');
        say('✔ .gitignore updated');
      }
    }

    // 6. Client configuration
    say('\nNext steps:');
    say('  1. Restart the FiveM server (or run `refresh` then `ensure fivem-mcp-bridge` in its console).');
    say('  2. Claude Code:    claude mcp add fivem -- npx -y fivem-development-mcp');
    say('     Claude Desktop: add to claude_desktop_config.json →');
    say(JSON.stringify({ mcpServers: { fivem: { command: 'npx', args: ['-y', 'fivem-development-mcp'] } } }, null, 2).replace(/^/gm, '       '));
    say(`  3. Ask Claude: "check the FiveM status". The key is read from ${opts.env}.`);
  } finally {
    rl.close();
  }
}

function isBrokenLink(p: string): boolean {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

function readTemplate(): string {
  for (const p of [join(PACKAGE_ROOT, '.env.example'), join(PACKAGE_ROOT, '..', '.env.example')]) {
    if (existsSync(p)) return readFileSync(p, 'utf8');
  }
  return '';
}
