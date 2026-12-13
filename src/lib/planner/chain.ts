// Multi-map raids: chain maps through transits. A chain is an ordered list of
// maps; each leg starts at the transit you arrived through (or your spawn on
// the first map) and ends at the transit to the next map (or an exfil on the
// last one). The leg's own route is planned by route.ts as usual.

import type { GameMap, Pos, Task } from '../api/types';
import { mapMarkers } from '../map/markers';
import { questRelevantOn } from './groups';
import type { ExitOption } from './route';

export interface TransitLink {
  /** Target map, as its base normalizedName (transits can point at variants like ground-zero-21 or the-lab-dark). */
  to: string;
  /** Marker id on the map (tr:...), for highlighting. */
  markerId: string;
  name: string;
  pos: Pos;
  conditions?: string;
  /** Only used during the story (Shoreline -> Terminal): never auto-chained. */
  storyOnly?: boolean;
}

/** Transits that exist only as part of the story (Tomas 2026-12-13). */
const STORY_ONLY = new Set(['terminal']);

/** Transits on a map, with positions as drawn on the map (market fixes applied). */
const linkCache = new WeakMap<GameMap, TransitLink[]>();
export function transitLinks(map: GameMap): TransitLink[] {
  const hit = linkCache.get(map);
  if (hit) return hit;
  const markers = mapMarkers(map).filter((m) => m.layer === 'transit');
  const out: TransitLink[] = [];
  for (const t of map.transits ?? []) {
    if (!t.map?.normalizedName) continue;
    const m = markers.find((x) => x.id === `tr:${t.id}` || x.id.startsWith(`tr:${t.id}~`));
    const to = baseName(t.map.normalizedName);
    if (STORY_ONLY.has(to)) {
      // Hidden from the map by the market check, but it does exist for the story.
      const p = m?.pos ?? t.position;
      if (p) out.push({ to, markerId: m?.id ?? `tr:${t.id}`, name: t.description ?? `Transit to ${t.map.name}`, pos: p, storyOnly: true });
      continue;
    }
    if (!m) continue; // hidden by a market fix
    out.push({ to, markerId: m.id, name: m.title, pos: m.pos, conditions: m.subtitle });
  }
  linkCache.set(map, out);
  return out;
}

export const baseName = (n: string) => n.replace(/^night-/, '').replace(/-(21|dark|tutorial)$/, '');

/** Fewest-transits path between two maps (normalizedNames), or null when there's none. */
export function shortestPath(maps: GameMap[], from: string, to: string): string[] | null {
  if (from === to) return [from];
  const byId = new Map(maps.map((m) => [m.normalizedName, m]));
  const prev = new Map<string, string>([[from, '']]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    const m = byId.get(cur);
    if (!m) continue;
    for (const l of transitLinks(m)) {
      if (l.storyOnly) continue;
      if (prev.has(l.to) || !byId.has(l.to)) continue;
      prev.set(l.to, cur);
      if (l.to === to) {
        const path = [to];
        let p = cur;
        while (p) {
          path.unshift(p);
          p = prev.get(p)!;
        }
        return path;
      }
      queue.push(l.to);
    }
  }
  return null;
}

export interface ChainSuggestion {
  /** Map normalizedNames in raid order, including maps you only pass through. */
  chain: string[];
  /** Maps with tracked quests that transits can't reach from here. */
  unreachable: string[];
}

/**
 * Cover every map with tracked quests, starting from `start`: go to the
 * nearest (fewest transits) map that still has quests, then the next, and so
 * on. Dead ends (no transits out, like Terminal) naturally end up last.
 */
export function suggestChain(maps: GameMap[], start: string, tracked: Task[]): ChainSuggestion {
  const needed = new Set(
    maps.filter((m) => m.normalizedName !== start && tracked.some((t) => questRelevantOn(t, m))).map((m) => m.normalizedName),
  );
  const chain = [start];
  const unreachable: string[] = [];
  let cur = start;
  while (needed.size) {
    let best: string[] | null = null;
    for (const id of needed) {
      const p = shortestPath(maps, cur, id);
      if (p && (!best || p.length < best.length)) best = p;
    }
    if (!best) {
      unreachable.push(...needed);
      break;
    }
    for (const id of best.slice(1)) {
      chain.push(id);
      needed.delete(id);
    }
    cur = best[best.length - 1];
  }
  return { chain, unreachable };
}

/** The transit on `map` that leads to the map named `to`. */
export function linkTo(map: GameMap, to: string): TransitLink | undefined {
  return transitLinks(map).find((l) => l.to === to);
}

export const transitExit = (l: TransitLink): ExitOption => ({ id: l.markerId, name: l.name, pos: l.pos });
