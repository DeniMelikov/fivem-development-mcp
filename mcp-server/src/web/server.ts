/**
 * Local web page (dashboard), served on http://127.0.0.1:2604 by default.
 *
 * Step 1 content: the configuration page, where the human pastes the path of
 * the FiveM server folder to link it to the MCP server. The live dashboard
 * panels come in step 3.
 *
 * Security: loopback only; the Host header is checked (blocks DNS rebinding);
 * every POST needs the per-process token embedded in the page, which other
 * websites cannot read (no CORS headers are ever sent).
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { envFileForWrites, isLoopbackHost } from '../config.js';
import { FivemMcpError, formatError } from '../errors.js';
import type { BridgeStatus } from '../fivem/types.js';
import { logger } from '../logger.js';
import { checkServerDir, installIntoServer, RESOURCE_NAME } from '../setup/install.js';
import type { ToolContext } from '../tools/registry.js';
import { PACKAGE_ROOT } from '../version.js';

const STATIC_FILES: Record<string, string> = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/app.js': 'app.js',
  '/style.css': 'style.css',
};
const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
};
const MAX_BODY = 64 * 1024;

export interface WebServerHandle {
  url: string;
  close(): Promise<void>;
}

function findDashboardDir(): string {
  const candidates = [join(PACKAGE_ROOT, 'dashboard'), join(PACKAGE_ROOT, '..', 'dashboard')];
  const found = candidates.find((p) => existsSync(join(p, 'index.html')));
  if (!found) throw new FivemMcpError(`Dashboard files not found (looked in: ${candidates.join(', ')}).`, 'WEB_NO_FILES');
  return found;
}

/** Builds the state shown by the configuration page. */
async function pageState(ctx: ToolContext, version: string): Promise<Record<string, unknown>> {
  ctx.refreshIfChanged();
  const c = ctx.config;
  let bridge: Record<string, unknown> = { url: c.bridge.url, keyConfigured: Boolean(c.bridge.key), ok: false };
  if (c.bridge.key) {
    try {
      // passive: the page polling must not make the bridge think Claude is connected.
      const s = await ctx.bridge.call<BridgeStatus>('status', { passive: true }, 3000);
      bridge = { ...bridge, ok: true, hostname: s.hostname, players: s.players.length, resources: s.resources, version: s.bridgeVersion };
    } catch (err) {
      bridge = { ...bridge, error: formatError(err), code: (err as { code?: string }).code };
    }
  }
  return {
    version,
    resourceName: RESOURCE_NAME,
    envFile: envFileForWrites(),
    serverDir: c.serverDataPath ?? null,
    check: c.serverDataPath ? checkServerDir(c.serverDataPath) : null,
    bridge,
  };
}

function send(res: ServerResponse, code: number, body: string, type = 'application/json; charset=utf-8'): void {
  res.writeHead(code, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
  });
  res.end(body);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new FivemMcpError('Request too large', 'WEB_TOO_LARGE'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * Starts the web server. Returns undefined (and logs why) when it cannot start,
 * e.g. the port is used by another instance: the MCP tools keep working.
 */
export async function startWebServer(ctx: ToolContext, version: string): Promise<WebServerHandle | undefined> {
  const { host, port } = ctx.config.dashboard;
  if (!isLoopbackHost(host)) {
    logger.error(`DASHBOARD_HOST=${host} is not a loopback address: the web page is disabled (it must stay on 127.0.0.1).`);
    return undefined;
  }
  let dir: string;
  try {
    dir = findDashboardDir();
  } catch (err) {
    logger.warn(formatError(err));
    return undefined;
  }

  const token = randomBytes(24).toString('hex');
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]);

  const handler = async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (!allowedHosts.has(String(req.headers.host ?? '').toLowerCase())) {
        return send(res, 403, JSON.stringify({ error: 'Forbidden host' }));
      }
      const url = new URL(req.url ?? '/', `http://${req.headers.host}`);

      if (req.method === 'GET' && STATIC_FILES[url.pathname]) {
        const file = STATIC_FILES[url.pathname] as string;
        let body = readFileSync(join(dir, file), 'utf8');
        if (file === 'index.html') body = body.replace('__DASHBOARD_TOKEN__', token);
        return send(res, 200, body, MIME[file.split('.').pop() ?? ''] ?? 'text/plain');
      }

      if (req.method === 'GET' && url.pathname === '/api/state') {
        return send(res, 200, JSON.stringify(await pageState(ctx, version)));
      }

      if (req.method === 'POST' && url.pathname === '/api/link') {
        const origin = req.headers.origin;
        if (req.headers['x-dashboard-token'] !== token || (origin && !allowedHosts.has(origin.replace(/^https?:\/\//, '').toLowerCase()))) {
          return send(res, 403, JSON.stringify({ error: 'Invalid token. Reload the page.' }));
        }
        let payload: { serverPath?: unknown };
        try {
          payload = JSON.parse(await readBody(req)) as { serverPath?: unknown };
        } catch {
          return send(res, 400, JSON.stringify({ error: 'Invalid JSON' }));
        }
        if (typeof payload.serverPath !== 'string') return send(res, 400, JSON.stringify({ error: 'serverPath is required' }));
        try {
          const report = installIntoServer({ serverPath: payload.serverPath, envFile: envFileForWrites() });
          ctx.reload();
          ctx.journal.record({
            time: new Date().toISOString(),
            tool: 'web:link_server',
            args: { serverPath: report.serverDir },
            durationMs: 0,
            ok: true,
            summary: `FiveM server linked: ${report.serverDir}`,
          });
          return send(res, 200, JSON.stringify({ ok: true, report, state: await pageState(ctx, version) }));
        } catch (err) {
          const e = err as { message?: string; hint?: string; code?: string };
          return send(res, 200, JSON.stringify({ ok: false, error: e.message ?? String(err), hint: e.hint, code: e.code }));
        }
      }

      send(res, 404, JSON.stringify({ error: 'Not found' }));
    } catch (err) {
      logger.error(`Web server error: ${formatError(err)}`);
      if (!res.headersSent) send(res, 500, JSON.stringify({ error: 'Internal error' }));
    }
  };

  const server: Server = createServer((req, res) => void handler(req, res));
  const listening = await new Promise<boolean>((resolve) => {
    server.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') logger.warn(`Port ${port} already in use (another fivem-development-mcp instance?): web page not started here.`);
      else logger.error(`Web server failed to start: ${err.message}`);
      resolve(false);
    });
    server.listen(port, host, () => resolve(true));
  });
  if (!listening) return undefined;

  const url = `http://${host.includes(':') ? `[${host}]` : host}:${port}`;
  logger.info(`Web page: ${url}`);
  return {
    url,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
