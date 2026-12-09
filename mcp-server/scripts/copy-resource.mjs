// Copies the bridge resource and .env.example into the npm package before packing,
// so `npx fivem-development-mcp setup` can install them. Never copies secrets.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = join(pkgRoot, '..');
const dest = join(pkgRoot, 'fivem-resource');

if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
cpSync(join(repoRoot, 'fivem-resource'), dest, {
  recursive: true,
  filter: (p) => !p.endsWith('.key') && !p.endsWith('.env'),
});
cpSync(join(repoRoot, '.env.example'), join(pkgRoot, '.env.example'));
const dashDest = join(pkgRoot, 'dashboard');
if (existsSync(dashDest)) rmSync(dashDest, { recursive: true, force: true });
cpSync(join(repoRoot, 'dashboard'), dashDest, { recursive: true });
// The npm page shows the package's README.
cpSync(join(repoRoot, 'README.md'), join(pkgRoot, 'README.md'));
cpSync(join(repoRoot, 'LICENSE'), join(pkgRoot, 'LICENSE'));
console.warn('Copied fivem-resource/, dashboard/, README, LICENSE and .env.example into the package.');
