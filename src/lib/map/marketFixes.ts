// Applies the tarkov.market corrections (marketData.ts) on top of the markers
// built from tarkov.dev. Per Tomas's rule, market wins for spawns, bosses,
// extracts and transits. tarkov.dev's raw spawns are not shown for a layer
// market replaces, but they stay in the cached API data (map.spawns), so a
// spawn added in a new patch can be brought back quickly.

import type { GameMap, Pos } from '../api/types';
import { MARKET } from './marketData';

/** [x, z] or [x, z, y]. */
export type MPoint = [number, number] | [number, number, number];

export type MarketSpawnLayer = 'pmc' | 'scav' | 'sniper' | 'cultist' | 'raider' | 'rogue' | 'bd';

export interface MarketMapFix {
  /** Replaces that layer's spawns entirely (an empty list hides the layer). */
  spawns?: Partial<Record<MarketSpawnLayer, MPoint[]>>;
  /** boss null = market shows a boss spot but we don't know whose. */
  bosses?: { p: MPoint; boss: string | null; note?: string }[];
  /** [name, faction|null] or { near: [x, z], faction }. */
  hideExtracts?: ([string, string | null] | { near: [number, number]; faction?: string })[];
  addExtracts?: { name: string; faction: 'pmc' | 'scav' | 'shared'; p: MPoint }[];
  moveExtracts?: { name: string; faction?: string; p: MPoint }[];
  /** Existing PMC/shared extracts that scavs can use too (shown on the scav layer). */
  alsoScav?: string[];
  /** Transits to hide, by position [x, z]. */
  hideTransits?: [number, number][];
  /** Transits to move: the one near `near` [x, z] goes to p. */
  moveTransits?: { near: [number, number]; p: MPoint }[];
}

export function marketFixFor(map: GameMap): MarketMapFix | undefined {
  return MARKET[map.normalizedName];
}

const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export const sameName = (a: string | null | undefined, b: string | null | undefined) => norm(a) === norm(b);
export const near = (p: Pos | null | undefined, q: [number, number], within = 12) =>
  !!p && Math.hypot(p.x - q[0], p.z - q[1]) <= within;

/**
 * Market screenshots give x and z only. Height decides which floor a marker
 * sits on, so borrow it from the closest tarkov.dev point (spawns, extracts),
 * which are almost always at ground level outdoors.
 */
export function heightFinder(map: GameMap): (x: number, z: number) => number {
  const ref: Pos[] = [];
  for (const s of map.spawns ?? []) if (s?.position) ref.push(s.position);
  for (const e of map.extracts ?? []) if (e?.position) ref.push(e.position);
  for (const t of map.transits ?? []) if (t?.position) ref.push(t.position);
  return (x, z) => {
    let best = 0;
    let bd = Infinity;
    for (const p of ref) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = p.y;
      }
    }
    return best;
  };
}

export function toPos(p: MPoint, y: (x: number, z: number) => number): Pos {
  return { x: p[0], y: p.length > 2 ? (p[2] as number) : y(p[0], p[1]), z: p[1] };
}
