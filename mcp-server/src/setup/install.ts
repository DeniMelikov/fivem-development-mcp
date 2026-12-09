/**
 * Installation logic shared by the `setup` command and the web page:
 * links a FiveM server folder to the MCP server.
 *
 *   1. checks the folder (finds server.cfg, even if the user pasted a parent folder);
 *   2. generates the shared key (or keeps the existing one);
 *   3. writes the MCP .env (default ~/.fivem-development-mcp/.env);
 *   4. installs the fivem-mcp-bridge resource in resources/[mcp]/ and writes its bridge.key;
 *   5. adds the two needed lines to server.cfg;
 *   6. keeps the key out of the server's git repository (.gitignore).
 */
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { USER_ENV_FILE } from '../config.js';
import { FivemMcpError } from '../errors.js';
import { PACKAGE_ROOT } from '../version.js';

export const RESOURCE_NAME = 'fivem-mcp-bridge';

// ---------------------------------------------------------------------------
// Pure helpers (unit tested)
// ---------------------------------------------------------------------------

/** Updates or appends KEY=value lines in a dotenv text. */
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

/** Reads one KEY from a dotenv text. */
export function readEnvValue(text: string, key: string): string | undefined {
  const m = new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm').exec(text);
  const v = m?.[1]?.trim().replace(/^["']|["']$/g, '');
  return v ? v : undefined;
}

export interface CfgAnalysis {
  /** `ensure fivem-mcp-bridge` (or start) is present. */
  hasEnsure: boolean;
  /** `add_ace resource.fivem-mcp-bridge command allow` is present. */
  hasAce: boolean;
  /** `sv_master1 ""` or `sv_lan 1`: the server is not listed publicly. */
  isUnlisted: boolean;
  /** Game port from endpoint_add_tcp (default 30120). */
  port: number;
}

/** Analyses server.cfg for the lines the bridge needs. */
export function analyseServerCfg(cfg: string): CfgAnalysis {
  const active = cfg
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*$/, '').trim())
    .filter(Boolean);
  const hasEnsure = active.some((l) => new RegExp(`^(ensure|start)\\s+${RESOURCE_NAME}\\b`).test(l));
  const hasAce = active.some((l) => new RegExp(`^add_ace\\s+resource\\.${RESOURCE_NAME}\\s+command\\s+allow`).test(l));
  const isUnlisted = active.some((l) => /^(set\s+)?sv_master1\s+""/.test(l) || /^(sets?\s+)?sv_lan\s+"?(1|true)"?/.test(l));
  const endpoint = active.map((l) => /^endpoint_add_tcp\s+"[^"]*:(\d+)"/.exec(l)).find(Boolean);
  return { hasEnsure, hasAce, isUnlisted, port: endpoint?.[1] ? Number(endpoint[1]) : 30120 };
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

/** Inserts the bridge lines before the first `ensure`/`start`, so it captures the other resources' startup. */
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

/** Cleans a path pasted by a human: quotes from "Copy as path", trailing slashes, a pasted server.cfg. */
export function normalisePastedPath(input: string): string {
  let p = input.trim().replace(/^["']+|["']+$/g, '').trim();
  if (p === '') return p;
  p = resolve(p);
  if (basename(p).toLowerCase() === 'server.cfg') p = dirname(p);
  return p;
}

// ---------------------------------------------------------------------------
// File system operations
// ---------------------------------------------------------------------------

/**
 * Finds the folder containing server.cfg: the given folder itself, or a sub
 * folder up to two levels deep (e.g. the user pasted the parent of txData/…).
 */
export function findServerDir(input: string): string {
  const dir = normalisePastedPath(input);
  if (!dir) throw new FivemMcpError('Aucun dossier indiqué.', 'SETUP_NO_PATH', 'Collez le chemin du dossier qui contient server.cfg.');
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    throw new FivemMcpError(`Ce dossier n'existe pas : ${dir}`, 'SETUP_BAD_PATH', "Copiez le chemin depuis la barre d'adresse de l'Explorateur et recollez-le.");
  }
  if (existsSync(join(dir, 'server.cfg'))) return dir;

  const found: string[] = [];
  const scan = (d: string, depth: number) => {
    if (depth > 2 || found.length > 5) return;
    let entries: string[];
    try {
      entries = readdirSync(d);
    } catch {
      return;
    }
    for (const name of entries) {
      if (name === 'node_modules' || name.startsWith('.') || name === 'cache') continue;
      const sub = join(d, name);
      try {
        if (!statSync(sub).isDirectory()) continue;
      } catch {
        continue;
      }
      if (existsSync(join(sub, 'server.cfg'))) found.push(sub);
      else scan(sub, depth + 1);
    }
  };
  scan(dir, 1);
  if (found.length === 1 && found[0]) return found[0];
  if (found.length > 1) {
    throw new FivemMcpError(`Plusieurs server.cfg trouvés dans ${dir}.`, 'SETUP_AMBIGUOUS', `Collez l'un de ces dossiers : ${found.join(' | ')}`);
  }
  throw new FivemMcpError(`Pas de server.cfg dans ${dir}.`, 'SETUP_NO_CFG', 'Collez le dossier qui contient server.cfg (celui où se trouvent start.bat et le dossier resources).');
}

/**
 * The bridge resource to install. In a clone of the repository the real source
 * (../fivem-resource) wins over the copy made by npm pack (mcp-server/fivem-resource),
 * which can be outdated; in the npm package only the copy exists.
 */
function findResourceSource(): string {
  const candidates = [join(PACKAGE_ROOT, '..', 'fivem-resource'), join(PACKAGE_ROOT, 'fivem-resource')];
  const found = candidates.find((p) => existsSync(join(p, 'fxmanifest.lua')));
  if (!found) throw new FivemMcpError(`Cannot find the bridge resource (looked in: ${candidates.join(', ')}).`, 'SETUP_NO_RESOURCE');
  return found;
}

function readTemplate(): string {
  for (const p of [join(PACKAGE_ROOT, '.env.example'), join(PACKAGE_ROOT, '..', '.env.example')]) {
    if (existsSync(p)) return readFileSync(p, 'utf8');
  }
  return '';
}

function isLink(p: string): boolean {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * Where the bridge lives in the server: an existing copy anywhere under
 * resources/ (e.g. unzipped by hand) is reused, so FiveM never sees two
 * resources with the same name. Otherwise resources/[mcp]/fivem-mcp-bridge.
 */
export function resourceDestination(serverDir: string): string {
  const resources = join(serverDir, 'resources');
  const search = (dir: string, depth: number): string | undefined => {
    if (depth > 3) return undefined;
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return undefined;
    }
    for (const name of entries) {
      const sub = join(dir, name);
      if (name === RESOURCE_NAME && (existsSync(join(sub, 'fxmanifest.lua')) || isLink(sub))) return sub;
    }
    // Only [category] folders can contain other resources.
    for (const name of entries) {
      if (name.startsWith('[') && name.endsWith(']')) {
        const found = search(join(dir, name), depth + 1);
        if (found) return found;
      }
    }
    return undefined;
  };
  return search(resources, 1) ?? join(resources, '[mcp]', RESOURCE_NAME);
}

/** Current state of a server folder, for the web page. Never throws. */
export interface ServerCheck {
  serverDir: string;
  serverCfg: boolean;
  resourceInstalled: boolean;
  resourceLinked: boolean;
  keyFile: boolean;
  cfg: CfgAnalysis | undefined;
}

export function checkServerDir(serverDir: string): ServerCheck {
  const cfgPath = join(serverDir, 'server.cfg');
  const dest = resourceDestination(serverDir);
  const cfg = existsSync(cfgPath) ? analyseServerCfg(readFileSync(cfgPath, 'utf8')) : undefined;
  return {
    serverDir,
    serverCfg: cfg !== undefined,
    resourceInstalled: existsSync(join(dest, 'fxmanifest.lua')),
    resourceLinked: isLink(dest),
    keyFile: existsSync(join(dest, 'bridge.key')),
    cfg,
  };
}

export interface InstallOptions {
  /** Folder pasted by the user (or containing server.cfg). */
  serverPath: string;
  /** MCP env file to write. */
  envFile?: string;
  /** Link the resource (junction/symlink) instead of copying it. Default: keep the current mode. */
  link?: boolean;
  /** Resource folder to install (tests). Default: the bridge shipped with this package. */
  resourceSource?: string;
}

export interface InstallReport {
  serverDir: string;
  envFile: string;
  bridgeUrl: string;
  /** What was done, one human-readable line per step. */
  steps: string[];
  /** Things the user must still do or know. */
  warnings: string[];
}

/** Links a FiveM server folder to the MCP server. Idempotent: safe to run again. */
export function installIntoServer(opts: InstallOptions): InstallReport {
  const serverDir = findServerDir(opts.serverPath);
  const envFile = opts.envFile ?? USER_ENV_FILE;
  const steps: string[] = [];
  const warnings: string[] = [];
  const cfgPath = join(serverDir, 'server.cfg');
  const cfg = readFileSync(cfgPath, 'utf8');
  const analysis = analyseServerCfg(cfg);
  const bridgeUrl = `http://127.0.0.1:${analysis.port}/${RESOURCE_NAME}`;
  steps.push(`server.cfg trouvé dans ${serverDir}`);

  // Key: keep the existing one so an installed bridge keeps working.
  const envText = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
  const existingKey = readEnvValue(envText, 'FIVEM_BRIDGE_KEY');
  const key = existingKey && /^[a-f0-9]{64}$/.test(existingKey) ? existingKey : randomBytes(32).toString('hex');
  steps.push(existingKey === key ? 'Clé secrète existante conservée' : 'Nouvelle clé secrète de 256 bits générée');

  mkdirSync(dirname(envFile), { recursive: true });
  writeFileSync(envFile, upsertEnv(envText || readTemplate(), { FIVEM_BRIDGE_URL: bridgeUrl, FIVEM_BRIDGE_KEY: key, FIVEM_SERVER_DATA_PATH: serverDir }), {
    encoding: 'utf8',
    mode: 0o600,
  });
  steps.push(`Réglages du MCP enregistrés dans ${envFile}`);

  // Resource.
  const src = opts.resourceSource ?? findResourceSource();
  const dest = resourceDestination(serverDir);
  const wasLinked = isLink(dest);
  const link = opts.link ?? wasLinked;
  mkdirSync(dirname(dest), { recursive: true });
  if (wasLinked) rmSync(dest, { force: true });
  else if (link && existsSync(dest)) rmSync(dest, { recursive: true, force: true });
  if (link) {
    symlinkSync(src, dest, 'junction');
    steps.push(`Ressource liée : ${dest} → ${src}`);
  } else {
    cpSync(src, dest, { recursive: true, filter: (p) => !p.endsWith('bridge.key') });
    steps.push(`Ressource installée dans ${dest}`);
  }
  writeFileSync(join(dest, 'bridge.key'), `${key}\n`, { encoding: 'utf8', mode: 0o600 });
  steps.push('Clé secrète copiée dans la ressource (bridge.key)');

  // server.cfg.
  if (!analysis.hasAce || !analysis.hasEnsure) {
    writeFileSync(cfgPath, insertBridgeLines(cfg, !analysis.hasAce, !analysis.hasEnsure), 'utf8');
    steps.push('server.cfg : lignes « add_ace resource.fivem-mcp-bridge command allow » et « ensure fivem-mcp-bridge » ajoutées');
  } else {
    steps.push('server.cfg démarre déjà le bridge');
  }
  if (!analysis.isUnlisted) {
    warnings.push('server.cfg ne contient ni sv_master1 "" ni sv_lan 1 : le bridge refusera de fonctionner. Ajoutez la ligne sv_master1 "" (serveur de développement uniquement).');
  }

  // Keep the key (or the linked folder) out of the server's git repository.
  const gi = join(serverDir, '.gitignore');
  const ignoreEntry = link
    ? `${relative(serverDir, dest).split(sep).join('/').replace(/\[/g, '\\[').replace(/\]/g, '\\]')}/`
    : 'bridge.key';
  if (existsSync(gi) && !readFileSync(gi, 'utf8').split(/\r?\n/).some((l) => l.trim() === ignoreEntry)) {
    writeFileSync(gi, appendLine(readFileSync(gi, 'utf8'), ignoreEntry), 'utf8');
    steps.push(`.gitignore : ${ignoreEntry} ajouté`);
  }

  if (!analysis.hasEnsure || existingKey !== key) {
    warnings.push('Redémarrez le serveur FiveM (ou tapez « refresh » puis « ensure fivem-mcp-bridge » dans sa console) pour que le bridge démarre avec la bonne clé.');
  }
  return { serverDir, envFile, bridgeUrl, steps, warnings };
}
