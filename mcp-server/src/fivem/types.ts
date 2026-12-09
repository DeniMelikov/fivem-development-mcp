/**
 * Shapes of the bridge answers (see fivem-resource/server/*.lua).
 * Keep in sync with the Lua side.
 */
import type { ConsoleLine } from './console.js';

export interface BridgePlayer {
  id: number;
  name: string;
  ping: number;
  endpoint: string;
  identifiers: string[];
}

export interface BridgeStatus {
  bridgeVersion: string;
  resourceName: string;
  hostname: string;
  uptimeMs: number;
  serverTime: number;
  players: BridgePlayer[];
  maxClients: number;
  resources: { total: number; started: number };
  onesync: string;
  gameBuild: string;
  localGuard: { lan: boolean; masterDisabled: boolean; overridden: boolean };
  console: { lastSeq: number; firstSeq: number };
}

export interface ConsoleReadResult {
  lines: ConsoleLine[];
  firstSeq: number;
  lastSeq: number;
  /** True when `since` was older than the oldest buffered line (some lines were lost). */
  truncated: boolean;
}

export interface CommandResult {
  lines: ConsoleLine[];
  lastSeq: number;
}

export interface ResourceInfo {
  name: string;
  state: string;
  version?: string;
  description?: string;
  author?: string;
}

export interface ResourceActionResult {
  name: string;
  action: 'start' | 'stop' | 'restart';
  before: string;
  after: string;
  /** False when the target state was not reached before the timeout. */
  reached: boolean;
  started?: boolean;
  elapsedMs: number;
  lines: ConsoleLine[];
}
