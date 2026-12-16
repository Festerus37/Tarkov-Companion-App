// Loot runs: containers of the kinds the player picked become optional route
// stops next to the quest objectives.
//
// Covering every container is not a sensible raid: Customs alone has ~500
// container spots, Streets ~1000. So:
//  1. containers within CLUSTER_M of each other become one stop (a room/building),
//  2. with a length cap the stops that cost the most walking per container are
//     dropped until the route fits. Quest objectives are never dropped.

import type { Pos } from '../api/types';
import type { LayerId, MarkerSpec } from '../map/markers';
import { dist, planRoute, type ExitOption, type PlannedRoute, type StopGroup } from './route';

/** Container groups a loot run can target, in the order the panel lists them. */
export const LOOT_KINDS: LayerId[] = [
  'cont-stash',
  'cont-safe',
  'cont-weapon',
  'cont-pc',
  'cont-tech',
  'cont-med',
  'cont-food',
  'cont-bag',
  'cont-furniture',
  'cont-crate',
  'cont-body',
  'container',
];

/** How much a container of each kind is worth when deciding what to drop. */
const WEIGHT: Partial<Record<LayerId, number>> = {
  'cont-stash': 3,
  'cont-safe': 3,
  'cont-weapon': 2,
  'cont-pc': 2,
  'cont-tech': 2,
  'cont-med': 1.5,
  'cont-food': 1.5,
};
const weightOf = (l: LayerId) => WEIGHT[l] ?? 1;

/** Straight-line route length caps offered in the panel (metres, 0 = no cap). */
export const LENGTHS = [1500, 2000, 3000, 4000, 6000, 0];
export const DEFAULT_LENGTH = 3000;

const CLUSTER_M = 15;

export interface LootStop extends StopGroup {
  /** The containers in this stop. */
  items: MarkerSpec[];
  weight: number;
  /** Layer with the most weight in the stop: used for its colour. */
  main: LayerId;
}

export const isLoot = (g: StopGroup): g is LootStop => g.id.startsWith('loot:');

/** Group the picked containers of a map into stops. Ids are stable for one map + kind set. */
export function lootStops(markers: MarkerSpec[], kinds: Set<LayerId>): LootStop[] {
  const picked = markers.filter((m) => kinds.has(m.layer)).sort((a, b) => a.pos.x - b.pos.x || a.pos.z - b.pos.z);
  const groups: { lead: Pos; items: MarkerSpec[] }[] = [];
  for (const m of picked) {
    const g = groups.find((c) => dist(c.lead, m.pos) <= CLUSTER_M);
    if (g) g.items.push(m);
    else groups.push({ lead: m.pos, items: [m] });
  }
  return groups.map((g) => {
    const n = g.items.length;
    // Stand at the container closest to the middle of the group.
    const cx = g.items.reduce((s, m) => s + m.pos.x, 0) / n;
    const cz = g.items.reduce((s, m) => s + m.pos.z, 0) / n;
    const mid = g.items.reduce((a, b) => (Math.hypot(a.pos.x - cx, a.pos.z - cz) <= Math.hypot(b.pos.x - cx, b.pos.z - cz) ? a : b));
    const per = new Map<LayerId, number>();
    for (const m of g.items) per.set(m.layer, (per.get(m.layer) ?? 0) + weightOf(m.layer));
    const main = [...per.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const id = `loot:${mid.id}`;
    return {
      id,
      taskId: '',
      objectiveId: id,
      title: summary(g.items),
      description: '',
      optional: true,
      candidates: [{ pos: mid.pos }],
      items: g.items,
      weight: [...per.values()].reduce((a, b) => a + b, 0),
      main,
    };
  });
}

/** "2× Weapon box, Safe" */
export function summary(items: MarkerSpec[]): string {
  const count = new Map<string, number>();
  for (const m of items) count.set(m.title, (count.get(m.title) ?? 0) + 1);
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, n]) => (n > 1 ? `${n}× ${name}` : name))
    .join(', ');
}

/**
 * Drop loot stops until the route is no longer than `budget` metres, cheapest
 * containers-per-metre first. Returns the ids of the loot stops that stay.
 */
export function fitLoot(route: PlannedRoute, budget: number): Set<string> {
  const stops = [...route.stops];
  let total = route.total;
  const end = route.exit?.pos ?? null;
  const at = (i: number) => (i < 0 ? route.start : i >= stops.length ? end : stops[i].pos);
  const saving = (i: number) => {
    const p = at(i - 1);
    const n = at(i + 1);
    const s = stops[i].pos;
    return (p ? dist(p, s) : 0) + (n ? dist(s, n) : 0) - (p && n ? dist(p, n) : 0);
  };
  while (budget > 0 && total > budget) {
    let best = -1;
    let bestRatio = -Infinity;
    let bestSave = 0;
    stops.forEach((s, i) => {
      if (!isLoot(s.group)) return;
      const sv = saving(i);
      const r = sv / s.group.weight;
      if (r > bestRatio) {
        best = i;
        bestRatio = r;
        bestSave = sv;
      }
    });
    if (best < 0) break;
    stops.splice(best, 1);
    total -= bestSave;
  }
  return new Set(stops.filter((s) => isLoot(s.group)).map((s) => s.group.id));
}

/** Cheapest-insertion of dropped stops (best containers per metre first) while the route stays within budget. */
function refill(route: PlannedRoute, dropped: LootStop[], budget: number): string[] {
  const pts: Pos[] = route.stops.map((s) => s.pos);
  const start = route.start;
  const end = route.exit?.pos ?? null;
  let total = route.total;
  const added: string[] = [];
  const left = new Set(dropped);
  for (;;) {
    let best: { l: LootStop; at: number; cost: number; ratio: number } | null = null;
    for (const l of left) {
      const p = l.candidates[0].pos;
      for (let i = 0; i <= pts.length; i++) {
        const a = i === 0 ? start : pts[i - 1];
        const b = i === pts.length ? end : pts[i];
        const cost = (a ? dist(a, p) : 0) + (b ? dist(p, b) : 0) - (a && b ? dist(a, b) : 0);
        const ratio = cost / l.weight;
        if (total + cost <= budget && (!best || ratio < best.ratio)) best = { l, at: i, cost, ratio };
      }
    }
    if (!best) return added;
    pts.splice(best.at, 0, best.l.candidates[0].pos);
    total += best.cost;
    left.delete(best.l);
    added.push(best.l.id);
  }
}

/**
 * Quest objectives + loot stops in one route. The kept set is chosen with the
 * looted stops still in, so ticking a stop off never pulls new ones in.
 */
export function planLootRoute(
  quests: StopGroup[],
  loot: LootStop[],
  looted: Set<string>,
  budget: number,
  start: Pos | null,
  exits: ExitOption[],
  exitId?: string | null,
): { route: PlannedRoute; kept: number; total: number } {
  if (!loot.length) return { route: planRoute(quests, start, exits, exitId), kept: 0, total: 0 };
  let chosen = loot;
  if (budget > 0) {
    const full = planRoute([...quests, ...loot], start, exits, exitId);
    if (full.total > budget) {
      const keep = fitLoot(full, budget);
      // The trimmed set routes shorter than the trim left it: fill the room back up.
      const trimmed = planRoute([...quests, ...loot.filter((l) => keep.has(l.id))], start, exits, exitId);
      for (const id of refill(trimmed, loot.filter((l) => !keep.has(l.id)), budget)) keep.add(id);
      chosen = loot.filter((l) => keep.has(l.id));
    }
  }
  if (budget > 0 && chosen !== loot) {
    // Re-planning the filled set can land a little over the cap: trim once more.
    const again = planRoute([...quests, ...chosen], start, exits, exitId);
    if (again.total > budget) {
      const keep = fitLoot(again, budget);
      chosen = chosen.filter((l) => keep.has(l.id));
    }
  }
  const left = chosen.filter((l) => !looted.has(l.id));
  return { route: planRoute([...quests, ...left], start, exits, exitId), kept: chosen.length, total: loot.length };
}
