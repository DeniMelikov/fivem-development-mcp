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
import { createServer } from './server.js';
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
        '  fivem-development-mcp setup      Generate the shared key, write the .env and install the bridge resource.',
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
  const { server } = createServer(config, version);
  await server.connect(new StdioServerTransport());
  logger.info(`fivem-development-mcp ${version} ready (bridge: ${config.bridge.url}, env files: ${config.loadedEnvFiles.join(', ') || 'none'})`);
  if (!config.bridge.key) logger.warn('FIVEM_BRIDGE_KEY is not set: run `npx fivem-development-mcp setup`.');
}

main().catch((err: unknown) => {
  logger.error(formatError(err));
  process.exit(1);
});
