/**
 * Configuration loading and validation.
 *
 * Sources, highest priority first:
 *   1. real environment variables (e.g. the `env` block of `.mcp.json`);
 *   2. the file named by FIVEM_MCP_ENV_FILE;
 *   3. `.env` in the current working directory;
 *   4. `~/.fivem-development-mcp/.env` (written by `npx fivem-development-mcp setup`).
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parse as parseDotenv } from 'dotenv';
import { z } from 'zod';
import { FivemMcpError } from './errors.js';

/** Folder used for the user-level config, logs and caches. */
export const USER_DIR = join(homedir(), '.fivem-development-mcp');
export const USER_ENV_FILE = join(USER_DIR, '.env');

/** Parses "true/false/1/0/yes/no" env strings. Empty → default. */
const boolFromEnv = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v.trim() === '') return def;
      const s = v.trim().toLowerCase();
      if (['1', 'true', 'yes', 'on'].includes(s)) return true;
      if (['0', 'false', 'no', 'off'].includes(s)) return false;
      ctx.addIssue({ code: 'custom', message: `expected true/false, got "${v}"` });
      return z.NEVER;
    });

const intFromEnv = (def: number, min: number, max: number) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v.trim() === '') return def;
      const n = Number(v);
      if (!Number.isInteger(n) || n < min || n > max) {
        ctx.addIssue({ code: 'custom', message: `expected an integer between ${min} and ${max}, got "${v}"` });
        return z.NEVER;
      }
      return n;
    });

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? undefined : v.trim()));

const envSchema = z.object({
  FIVEM_BRIDGE_URL: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== '' ? v.trim() : 'http://127.0.0.1:30120/fivem-mcp-bridge').replace(/\/+$/, '')),
  FIVEM_BRIDGE_KEY: optionalString,
  FIVEM_BRIDGE_TIMEOUT_MS: intFromEnv(15000, 1000, 300000),
  FIVEM_RCON_HOST: optionalString.transform((v) => v ?? '127.0.0.1'),
  FIVEM_RCON_PORT: intFromEnv(30120, 1, 65535),
  FIVEM_RCON_PASSWORD: optionalString,
  FIVEM_SERVER_DATA_PATH: optionalString,
  FIVEM_CLIENT_LOG_DIR: optionalString,
  DASHBOARD_HOST: optionalString.transform((v) => v ?? '127.0.0.1'),
  DASHBOARD_PORT: intFromEnv(2604, 1, 65535),
  FIVEM_MCP_LOG_DIR: optionalString,
  FIVEM_ALLOW_CODE_EVAL: boolFromEnv(false),
  FIVEM_ALLOW_DB_WRITE: boolFromEnv(false),
  FIVEM_ALLOW_KICK_BAN: boolFromEnv(false),
  FIVEM_ALLOW_REMOTE_BRIDGE: boolFromEnv(false),
});

export interface Config {
  bridge: { url: string; key: string | undefined; timeoutMs: number };
  rcon: { host: string; port: number; password: string | undefined };
  serverDataPath: string | undefined;
  /** Folder of the FiveM game client log files (client F8 console). Undefined when unknown (non-Windows). */
  clientLogDir: string | undefined;
  dashboard: { host: string; port: number };
  logDir: string;
  allow: { codeEval: boolean; dbWrite: boolean; kickBan: boolean; remoteBridge: boolean };
  /** Env files that were found and loaded, for diagnostics. */
  loadedEnvFiles: string[];
}

/** Default FiveM client log folder on Windows: %LOCALAPPDATA%/FiveM/FiveM.app/logs. */
function defaultClientLogDir(env: Record<string, string | undefined>): string | undefined {
  if (process.platform !== 'win32' || !env.LOCALAPPDATA) return undefined;
  return join(env.LOCALAPPDATA, 'FiveM', 'FiveM.app', 'logs');
}

/** Returns true when `host` designates the local machine only. */
export function isLoopbackHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  return h === 'localhost' || h === '::1' || h === '::ffff:127.0.0.1' || /^127(\.\d{1,3}){3}$/.test(h);
}

/** Real environment at startup. Env files never modify process.env, so the config can be reloaded. */
const REAL_ENV: Record<string, string | undefined> = { ...process.env };

function envFileCandidates(): string[] {
  return [
    ...new Set(
      [REAL_ENV.FIVEM_MCP_ENV_FILE ? resolve(REAL_ENV.FIVEM_MCP_ENV_FILE) : undefined, resolve(process.cwd(), '.env'), USER_ENV_FILE].filter(
        (p): p is string => p !== undefined,
      ),
    ),
  ];
}

/** The env file that setup (CLI or web page) writes: FIVEM_MCP_ENV_FILE, else ~/.fivem-development-mcp/.env. */
export function envFileForWrites(): string {
  return REAL_ENV.FIVEM_MCP_ENV_FILE ? resolve(REAL_ENV.FIVEM_MCP_ENV_FILE) : USER_ENV_FILE;
}

/** Fingerprint of the env files (paths + modification times), to detect changes. */
export function envFilesStamp(): string {
  return envFileCandidates()
    .map((f) => {
      try {
        return `${f}:${statSync(f).mtimeMs}`;
      } catch {
        return `${f}:-`;
      }
    })
    .join('|');
}

/** Reads the env files, highest priority first, without touching process.env. */
function readEnvFiles(): { values: Record<string, string>; files: string[] } {
  const candidates = envFileCandidates();
  const values: Record<string, string> = {};
  const files: string[] = [];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      const parsed = parseDotenv(readFileSync(file, 'utf8'));
      for (const [k, v] of Object.entries(parsed)) if (!(k in values)) values[k] = v;
      files.push(file);
    } catch {
      // Unreadable file: ignored, the validation below reports missing values.
    }
  }
  return { values, files };
}

/** Validates an env-like record. Exported for tests. */
export function parseConfig(env: Record<string, string | undefined>, loadedEnvFiles: string[] = []): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new FivemMcpError(`Invalid configuration: ${details}`, 'CONFIG_INVALID', 'Fix the values in your .env file (see .env.example).');
  }
  const e = parsed.data;

  let bridgeUrl: URL;
  try {
    bridgeUrl = new URL(e.FIVEM_BRIDGE_URL);
  } catch {
    throw new FivemMcpError(`FIVEM_BRIDGE_URL is not a valid URL: ${e.FIVEM_BRIDGE_URL}`, 'CONFIG_INVALID');
  }
  if (!e.FIVEM_ALLOW_REMOTE_BRIDGE && !isLoopbackHost(bridgeUrl.hostname)) {
    throw new FivemMcpError(
      `FIVEM_BRIDGE_URL points to a non-local host (${bridgeUrl.hostname}).`,
      'REMOTE_BRIDGE_REFUSED',
      'This tool is for local development servers. Use 127.0.0.1, or set FIVEM_ALLOW_REMOTE_BRIDGE=true if you really know what you are doing.',
    );
  }

  return {
    bridge: { url: e.FIVEM_BRIDGE_URL, key: e.FIVEM_BRIDGE_KEY, timeoutMs: e.FIVEM_BRIDGE_TIMEOUT_MS },
    rcon: { host: e.FIVEM_RCON_HOST, port: e.FIVEM_RCON_PORT, password: e.FIVEM_RCON_PASSWORD },
    serverDataPath: e.FIVEM_SERVER_DATA_PATH,
    clientLogDir: e.FIVEM_CLIENT_LOG_DIR ?? defaultClientLogDir(env),
    dashboard: { host: e.DASHBOARD_HOST, port: e.DASHBOARD_PORT },
    logDir: e.FIVEM_MCP_LOG_DIR ?? join(USER_DIR, 'logs'),
    allow: {
      codeEval: e.FIVEM_ALLOW_CODE_EVAL,
      dbWrite: e.FIVEM_ALLOW_DB_WRITE,
      kickBan: e.FIVEM_ALLOW_KICK_BAN,
      remoteBridge: e.FIVEM_ALLOW_REMOTE_BRIDGE,
    },
    loadedEnvFiles,
  };
}

/** Reads env files then validates the configuration. Can be called again to reload. */
export function loadConfig(): Config {
  const { values, files } = readEnvFiles();
  const env: Record<string, string | undefined> = { ...values };
  for (const [k, v] of Object.entries(REAL_ENV)) if (v !== undefined && v !== '') env[k] = v;
  return parseConfig(env, files);
}
