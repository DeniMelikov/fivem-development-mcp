// Smoke test of the game client tools (step 2) against a running local server.
//   npm run build && node mcp-server/scripts/smoke-test-client.mjs [--with-player]
// --with-player : also runs the tools that need a connected player (screenshot, teleport…)
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const entry = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js');
const withPlayer = process.argv.includes('--with-player');

const client = new Client({ name: 'smoke-test-client', version: '0.0.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry], stderr: 'inherit', env: { ...process.env } }));

async function call(name, args = {}) {
  const res = await client.callTool({ name, arguments: args });
  const text = res.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  const images = res.content.filter((c) => c.type === 'image');
  console.warn(`\n===== ${name} ${JSON.stringify(args)} ${res.isError ? '(isError)' : ''}\n${text.slice(0, 1500)}`);
  images.forEach((img, i) => {
    const file = join(tmpdir(), `fivem-smoke-${Date.now()}-${i}.${img.mimeType === 'image/png' ? 'png' : 'jpg'}`);
    writeFileSync(file, Buffer.from(img.data, 'base64'));
    console.warn(`[image saved: ${file}]`);
  });
  return res;
}

await call('status');
await call('client_console_read', { tail: 5 });
await call('client_console_read', { level: 'error', tail: 3 });
await call('native_call', { side: 'server', name: 'GetNumResources' });
await call('native_call', { side: 'server', name: 'SaveResourceFile', args: ['x', 'y', 'z', 1] });
await call('native_call', { side: 'server', name: 'NotANative' });
await call('export_call', { side: 'server', resource: 'es_extended', name: 'getSharedObject' });
await call('event_trigger', { target: 'server', from: 'server', name: 'fivem-mcp-bridge:smokeTest', args: [1, 'two'] });

if (withPlayer) {
  await call('player_get');
  await call('client_command', { command: 'echo_from_smoke_test' });
  await call('native_call', { side: 'client', name: 'PlayerPedId' });
  await call('client_screenshot', { maxWidth: 800 });
  await call('client_screenshot', { crop: { x: 0, y: 0.5, width: 0.5, height: 0.5 }, maxWidth: 600, format: 'png' });
}
await client.close();
