#!/usr/bin/env node
/**
 * Entry point.
 *
 *   npx fivem-development-mcp            → MCP server over stdio (what Claude launches)
 *   npx fivem-development-mcp setup      → interactive installation assistant
 *   npx fivem-development-mcp --version
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { formatError } from './errors.js';
import { logger } from './logger.js';
import { createContext, createServer } from './server.js';
import type { ToolContext } from './tools/registry.js';
import { startWebServer } from './web/server.js';
import { packageVersion } from './version.js';

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const version = packageVersion();

  if (command === '--version' || command === '-v') {
    process.stdout.write(`${version}\n`);
    return;
  }
  if (command === 'setup') {
    const { runSetup } = await import('./setup/wizard.js');
    await runSetup(rest);
    return;
  }
  if (command === '--help' || command === '-h' || command === 'help') {
    process.stdout.write(
      [
        `fivem-development-mcp ${version}`,
        '',
        'Usage:',
        '  fivem-development-mcp            Start the MCP server (stdio). This is what Claude runs.',
        '  fivem-development-mcp setup      Open the configuration page (paste your FiveM server folder there).',
        '  fivem-development-mcp setup --server <folder> [--link]   Link a FiveM server folder without the page.',
        '  fivem-development-mcp --version  Print the version.',
        '',
        'DEVELOPMENT SERVERS ONLY.',
        '',
      ].join('\n'),
    );
    return;
  }
  if (command !== undefined) {
    throw new Error(`Unknown command "${command}". Run with --help.`);
  }

  const config = loadConfig();
  const ctx = createContext(config);
  const server = createServer(ctx, version);
  await server.connect(new StdioServerTransport());
  logger.info(`fivem-development-mcp ${version} ready (bridge: ${config.bridge.url}, env files: ${config.loadedEnvFiles.join(', ') || 'none'})`);
  // The local web page (configuration now, live dashboard later). Never fatal.
  await startWebServer(ctx, version);
  startHeartbeat(ctx, version);
  if (!config.bridge.key) {
    logger.warn(`No FiveM server linked yet: open http://127.0.0.1:${config.dashboard.port} and paste your server folder.`);
  }
}

/**
 * Tells the bridge every 10 s that Claude is here, so the server console can
 * show "Claude est connecté" / "déconnecté". Failures are silent: the server
 * may simply be stopped.
 */
function startHeartbeat(ctx: ToolContext, version: string): void {
  const beat = () => {
    ctx.refreshIfChanged();
    const { host, port } = ctx.config.dashboard;
    const dashboardUrl = `http://${host.includes(':') ? `[${host}]` : host}:${port}`;
    ctx.bridge.call('ping', { client: 'fivem-development-mcp', version, dashboardUrl }, 3000).catch(() => undefined);
  };
  beat();
  setInterval(beat, 10_000).unref();
}

main().catch((err: unknown) => {
  logger.error(formatError(err));
  process.exit(1);
});
