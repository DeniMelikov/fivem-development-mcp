/**
 * `npx fivem-development-mcp setup`
 *
 *   setup                       → opens the configuration web page (http://127.0.0.1:2604),
 *                                 where you paste the path of your FiveM server folder.
 *   setup --server <folder>     → links that folder directly, without the web page.
 *         [--link]              → link the resource (junction) instead of copying it (to develop this tool).
 *         [--env <file>]        → env file to write (default ~/.fivem-development-mcp/.env).
 */
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { envFileForWrites, loadConfig } from '../config.js';
import { formatError } from '../errors.js';
import { createContext } from '../server.js';
import { packageVersion } from '../version.js';
import { startWebServer } from '../web/server.js';
import { installIntoServer } from './install.js';

interface Options {
  server?: string;
  env?: string;
  link?: boolean;
}

function parseArgs(argv: string[]): Options {
  const opts: Options = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--server') opts.server = argv[++i];
    else if (a === '--env') opts.env = resolve(argv[++i] ?? '');
    else if (a === '--link') opts.link = true;
    else throw new Error(`Unknown setup option: ${a}`);
  }
  return opts;
}

/** Opens a URL in the default browser. Best effort: errors are ignored. */
export function openBrowser(url: string): void {
  if (process.env.FIVEM_MCP_NO_BROWSER === '1') return;
  const [cmd, args] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    const child = spawn(cmd as string, args as string[], { stdio: 'ignore', detached: true, windowsHide: true });
    child.on('error', () => undefined);
    child.unref();
  } catch {
    // No browser available: the URL is printed anyway.
  }
}

const say = (s = '') => process.stdout.write(`${s}\n`);

export async function runSetup(argv: string[]): Promise<void> {
  const opts = parseArgs(argv);
  say('fivem-development-mcp: SERVEUR DE DÉVELOPPEMENT UNIQUEMENT\n');

  if (opts.server) {
    const report = installIntoServer({ serverPath: opts.server, envFile: opts.env ?? envFileForWrites(), link: opts.link });
    for (const s of report.steps) say(`✔ ${s}`);
    for (const w of report.warnings) say(`⚠ ${w}`);
    say('\nBranchez ensuite l\'outil à Claude (voir le README), puis demandez : « vérifie le statut du serveur FiveM ».');
    return;
  }

  const config = loadConfig();
  const url = `http://127.0.0.1:${config.dashboard.port}`;
  const web = await startWebServer(createContext(config), packageVersion());
  if (!web) {
    say(`La page est peut-être déjà ouverte par Claude : ${url}`);
    openBrowser(url);
    return;
  }
  say(`Page de configuration : ${web.url}`);
  say('Collez-y le chemin du dossier de votre serveur FiveM. Ctrl+C pour quitter.');
  openBrowser(web.url);
  await new Promise<void>((done) => {
    const stop = () => {
      void web.close().then(done);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }).catch((err: unknown) => say(formatError(err)));
}
