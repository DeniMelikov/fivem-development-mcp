/**
 * Helpers to run things on a player's game client through the bridge
 * (bridge method `client.call`, see fivem-resource/server/clients.lua).
 */
import { z } from 'zod';
import type { BridgeClient } from './bridge.js';

export interface ClientCallResult<T> {
  player: number;
  playerName: string;
  result: T;
}

/** Zod schema shared by every tool that targets a player. */
export const playerParam = z
  .union([z.number().int().min(1), z.string().min(1)])
  .optional()
  .describe('Target player: server id (e.g. 1) or exact name. Optional when only one player is connected.');

/** Calls `method` on the player's client and returns its answer. */
export async function callClient<T>(
  bridge: BridgeClient,
  method: string,
  params: Record<string, unknown>,
  player: number | string | undefined,
  timeoutMs = 10000,
): Promise<ClientCallResult<T>> {
  return bridge.call<ClientCallResult<T>>('client.call', { method, params, player, timeoutMs }, timeoutMs + 5000);
}

/** "Player 1 (Deni)" style label for messages and the journal. */
export function playerLabel(r: { player: number; playerName: string }): string {
  return `player ${r.player} (${r.playerName})`;
}
