// Smoke test against a running local FiveM server: starts the built MCP server
// over stdio like Claude does, lists its tools and calls a few of them.
//   npm run build && node mcp-server/scripts/smoke-test.mjs [resourceToRestart]
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const entry = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js');
const resource = process.argv[2];

const client = new Client({ name: 'smoke-test', version: '0.0.0' });
// The SDK only forwards a few safe env vars by default: pass ours explicitly.
await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry], stderr: 'inherit', env: { ...process.env } }));

const { tools } = await client.listTools();
console.warn(`Tools (${tools.length}): ${tools.map((t) => t.name).join(', ')}`);

async function call(name, args = {}) {
  const res = await client.callTool({ name, arguments: args });
  console.warn(`\n===== ${name} ${JSON.stringify(args)} ${res.isError ? '(isError)' : ''}\n${res.content.map((c) => c.text).join('\n')}`);
  return res;
}

await call('status');
await call('server_console_read', { tail: 15 });
await call('server_command', { command: 'smoke-test-marker', waitMs: 300 });
await call('server_console_read', { regex: 'smoke-test-marker', tail: 5 });
await call('server_command', { command: 'smoke-test-rcon', via: 'rcon' });
await call('resource_list', { filter: 'mcp' });
if (resource) {
  // Waits for the resource's "Started resource" line while restarting it in parallel.
  const wait = call('server_console_wait', { pattern: `Started resource ${resource}`, timeoutMs: 20000 });
  await call('resource_restart', { name: resource });
  await wait;
}
await call('resource_restart', { name: 'this_resource_does_not_exist' });
await call('resource_restart', { name: 'fivem-mcp-bridge' });
await client.close();
