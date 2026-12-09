/**
 * Player tools: read the state of a player, teleport them.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { callClient, playerLabel, playerParam } from '../fivem/clients.js';
import { defineTool, type ToolContext } from './registry.js';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface PlayerState {
  serverId: number;
  name: string;
  coords: Vec3;
  heading: number;
  health: number;
  maxHealth: number;
  armour: number;
  dead: boolean;
  speedKmh: number;
  weaponHash: number;
  street: string;
  crossing?: string;
  zone: string;
  interior: number;
  pedModel: number;
  vehicle?: { model: string; modelHash: number; plate: string; driver: boolean; health: number };
}

/** Formats the player state as readable lines. Exported for tests. */
export function formatPlayerState(s: PlayerState): string {
  const lines = [
    `Player ${s.serverId} (${s.name})`,
    `Position: x=${s.coords.x}, y=${s.coords.y}, z=${s.coords.z}, heading ${s.heading}`,
    `Place: ${s.street}${s.crossing ? ` / ${s.crossing}` : ''} (zone ${s.zone})${s.interior ? `, inside interior ${s.interior}` : ''}`,
    `Health: ${s.health}/${s.maxHealth}${s.dead ? ' (DEAD)' : ''} | Armour: ${s.armour} | Speed: ${s.speedKmh} km/h`,
    `Weapon hash: ${s.weaponHash} | Ped model hash: ${s.pedModel}`,
    s.vehicle
      ? `Vehicle: ${s.vehicle.model} (hash ${s.vehicle.modelHash}), plate "${s.vehicle.plate.trim()}", ${s.vehicle.driver ? 'driver' : 'passenger'}, health ${s.vehicle.health}`
      : 'Vehicle: none (on foot)',
  ];
  return lines.join('\n');
}

export function registerPlayerTools(server: McpServer, ctx: ToolContext): void {
  defineTool(
    server,
    ctx,
    'player_get',
    {
      title: 'Get a player state',
      description:
        "Read a player's state from their game client: position (x, y, z, heading), street and zone, health, armour, dead or alive, speed, current weapon hash, and vehicle (model, plate, driver or passenger). Use it to check where a player is before or after a test, or to get coordinates for player_teleport.",
      input: { player: playerParam },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const res = await callClient<PlayerState>(ctx.bridge, 'player.get', {}, args.player);
      return { text: formatPlayerState(res.result), target: playerLabel(res) };
    },
  );

  defineTool(
    server,
    ctx,
    'player_teleport',
    {
      title: 'Teleport a player',
      description:
        'Teleport a player to coordinates, or to the waypoint set on their map (waypoint=true). Without z, the ground height is found automatically. A player driving a vehicle is teleported with it (withVehicle, default true). The screen fades out during the move. Returns the final position.',
      input: {
        player: playerParam,
        x: z.number().optional().describe('X coordinate.'),
        y: z.number().optional().describe('Y coordinate.'),
        z: z.number().optional().describe('Z coordinate. Omit it to land on the ground.'),
        heading: z.number().min(0).max(360).optional().describe('Heading in degrees after the teleport.'),
        waypoint: z.boolean().optional().describe("Teleport to the waypoint marked on the player's map instead of x/y."),
        withVehicle: z.boolean().optional().describe('Move the vehicle too when the player is driving (default true).'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      const { player, ...params } = args;
      const res = await callClient<{ coords: Vec3; withVehicle: boolean }>(ctx.bridge, 'player.teleport', params, player, 20000);
      const c = res.result.coords;
      return {
        text: `Teleported ${playerLabel(res)}${res.result.withVehicle ? ' with their vehicle' : ''} to x=${c.x}, y=${c.y}, z=${c.z}.`,
        target: playerLabel(res),
      };
    },
  );
}
