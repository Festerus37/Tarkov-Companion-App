// Turns API map/quest data into plain marker specs that GameMapView draws.
// Keeping this separate from Leaflet makes it reusable for the Raid Planner later
// (route = ordered list of these same markers).

import type { GameMap, Objective, Pos, Task } from '../api/types';

export type LayerId =
  | 'extract-pmc'
  | 'extract-scav'
  | 'extract-shared'
  | 'transit'
  | 'spawn-pmc'
  | 'spawn-scav'
  | 'spawn-boss'
  | 'spawn-sniper'
  | 'lock'
  | 'container'
  | 'quest'
  | 'route-stop'
  | 'route-alt'
  | 'cart'
  | 'btr';

export interface LayerDef {
  id: LayerId;
  label: string;
  group: 'Extractions' | 'Spawns' | 'Quests' | 'Keys' | 'Loot' | 'Transport';
  color: string;
  defaultOn: boolean;
  /** Only used by the Raid Planner; hidden from the Maps page filters. */
  plannerOnly?: boolean;
}

export const LAYERS: LayerDef[] = [
  { id: 'extract-pmc', label: 'PMC extracts', group: 'Extractions', color: '#5fd35f', defaultOn: true },
  { id: 'extract-scav', label: 'Scav extracts', group: 'Extractions', color: '#e3c15a', defaultOn: false },
  { id: 'extract-shared', label: 'Shared / co-op extracts', group: 'Extractions', color: '#4fc3c8', defaultOn: true },
  { id: 'transit', label: 'Transits', group: 'Extractions', color: '#b48cff', defaultOn: true },
  { id: 'spawn-pmc', label: 'PMC spawns', group: 'Spawns', color: '#66b3ff', defaultOn: true },
  { id: 'spawn-scav', label: 'Scav spawns', group: 'Spawns', color: '#9aa0a6', defaultOn: false },
  { id: 'spawn-sniper', label: 'Sniper scavs', group: 'Spawns', color: '#c9a76b', defaultOn: false },
  { id: 'spawn-boss', label: 'Boss spawns', group: 'Spawns', color: '#e0524f', defaultOn: false },
  { id: 'quest', label: 'Quest objectives', group: 'Quests', color: '#f0a030', defaultOn: true },
  { id: 'lock', label: 'Locked doors', group: 'Keys', color: '#d8d8d8', defaultOn: false },
  { id: 'container', label: 'Loot containers', group: 'Loot', color: '#7a6a4f', defaultOn: false },
  { id: 'btr', label: 'BTR stops', group: 'Transport', color: '#a8c84a', defaultOn: false },
  { id: 'route-stop', label: 'Route stops', group: 'Quests', color: '#f0a030', defaultOn: true, plannerOnly: true },
  { id: 'route-alt', label: 'Other possible spots', group: 'Quests', color: '#8a6a3a', defaultOn: true, plannerOnly: true },
  { id: 'cart', label: 'Cart item spawns', group: 'Loot', color: '#e0e060', defaultOn: true, plannerOnly: true },
];

/** Layers shown in the Maps page filter list. */
export const MAP_LAYERS = LAYERS.filter((l) => !l.plannerOnly);

export const layerById = Object.fromEntries(LAYERS.map((l) => [l.id, l])) as Record<LayerId, LayerDef>;

export interface MarkerSpec {
  id: string;
  layer: LayerId;
  pos: Pos;
  /** Optional area outline (quest zones, extracts). */
  outline?: Pos[];
  title: string;
  subtitle?: string;
  /** For quest markers: which quest it belongs to, so clicks can open it. */
  taskId?: string;
  objectiveId?: string;
  /** Overrides the layer colour (e.g. completed objectives are dimmed). */
  color?: string;
  /** Short text drawn in the marker (e.g. quest initials). */
  badge?: string;
  /** Circle radius override for plain (non-badge) markers. */
  radius?: number;
}

export interface MapLine {
  points: Pos[];
  color: string;
  dashed?: boolean;
  weight?: number;
}

const has = (arr: string[] | null | undefined, v: string) => !!arr?.some((x) => x.toLowerCase() === v);

export function mapMarkers(map: GameMap): MarkerSpec[] {
  const out: MarkerSpec[] = [];
  for (const e of map.extracts ?? []) {
    if (!e.position) continue;
    const f = (e.faction ?? '').toLowerCase();
    const layer: LayerId = f === 'pmc' ? 'extract-pmc' : f === 'scav' ? 'extract-scav' : 'extract-shared';
    out.push({
      id: `ex:${e.id}`,
      layer,
      pos: e.position,
      outline: e.outline ?? undefined,
      title: e.name ?? 'Extract',
      subtitle: `${e.faction ?? 'Shared'} extract`,
    });
  }
  for (const t of map.transits ?? []) {
    if (!t.position) continue;
    out.push({
      id: `tr:${t.id}`,
      layer: 'transit',
      pos: t.position,
      title: t.description ?? `Transit to ${t.map?.name ?? '?'}`,
      subtitle: t.conditions ?? undefined,
    });
  }
  (map.spawns ?? []).forEach((s, i) => {
    let layer: LayerId | null = null;
    if (has(s.categories, 'boss')) layer = 'spawn-boss';
    else if (has(s.categories, 'sniper')) layer = 'spawn-sniper';
    else if (has(s.categories, 'player') && (has(s.sides, 'pmc') || has(s.sides, 'all'))) layer = 'spawn-pmc';
    else if (has(s.categories, 'bot') || has(s.sides, 'scav')) layer = 'spawn-scav';
    if (!layer) return;
    out.push({
      id: `sp:${i}`,
      layer,
      pos: s.position,
      title: s.zoneName ?? layerById[layer].label,
      subtitle: [s.sides?.join('/'), s.categories?.join('/')].filter(Boolean).join(' · '),
    });
  });
  // Some maps (seen on Ground Zero) tag their PMC spawns differently. If the
  // strict rule found none, accept any non-boss, non-sniper spawn usable by PMCs.
  if (!out.some((m) => m.layer === 'spawn-pmc')) {
    (map.spawns ?? []).forEach((s, i) => {
      if (!s?.position || has(s.categories, 'boss') || has(s.categories, 'sniper')) return;
      if (!(has(s.sides, 'pmc') || has(s.sides, 'all') || has(s.categories, 'player'))) return;
      const existing = out.findIndex((m) => m.id === `sp:${i}`);
      const spec: MarkerSpec = { id: `sp:${i}`, layer: 'spawn-pmc', pos: s.position, title: s.zoneName ?? 'PMC spawn', subtitle: [s.sides?.join('/'), s.categories?.join('/')].filter(Boolean).join(' · ') };
      if (existing >= 0) out[existing] = spec;
      else out.push(spec);
    });
  }
  (map.btrStops ?? []).forEach((b, i) => {
    out.push({ id: `btr:${i}`, layer: 'btr', pos: b.position, title: `BTR stop: ${b.name}`, subtitle: 'BTR driver: taxi, deliveries, quest hand-ins' });
  });
  (map.locks ?? []).forEach((l, i) => {
    if (!l.position) return;
    out.push({
      id: `lk:${i}`,
      layer: 'lock',
      pos: l.position,
      title: l.key?.name ?? 'Locked',
      subtitle: [l.lockType, l.needsPower ? 'needs power' : ''].filter(Boolean).join(' · '),
    });
  });
  (map.lootContainers ?? []).forEach((c, i) => {
    if (!c.position) return;
    out.push({
      id: `lc:${i}`,
      layer: 'container',
      pos: c.position,
      title: c.lootContainer?.name ?? 'Container',
    });
  });
  return out;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w[0] ?? ''))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

export function objectivePositions(o: Objective, mapId: string): { pos: Pos; outline?: Pos[] }[] {
  const out: { pos: Pos; outline?: Pos[] }[] = [];
  for (const z of o.zones ?? []) {
    if (!z?.position || (z.map && z.map.id !== mapId)) continue;
    out.push({ pos: z.position, outline: z.outline?.length ? z.outline : undefined });
  }
  for (const loc of o.possibleLocations ?? []) {
    if (!loc?.map || loc.map.id !== mapId) continue;
    for (const p of loc.positions ?? []) out.push({ pos: p });
  }
  return out;
}

/** Objective markers for the given quests on one map. */
export function questMarkers(
  tasks: Task[],
  map: GameMap,
  doneObjectives: Set<string>,
): MarkerSpec[] {
  const out: MarkerSpec[] = [];
  for (const t of tasks) {
    for (const o of t.objectives) {
      if (!o) continue;
      const done = doneObjectives.has(o.id);
      objectivePositions(o, map.id).forEach((p, i) => {
        out.push({
          id: `q:${t.id}:${o.id}:${i}`,
          layer: 'quest',
          pos: p.pos,
          outline: p.outline,
          title: t.name,
          subtitle: o.description,
          taskId: t.id,
          objectiveId: o.id,
          badge: initials(t.name),
          color: done ? '#666' : undefined,
        });
      });
    }
  }
  return out;
}

/** True if a quest has anything we can place on this map. */
export function questHasMarkersOn(task: Task, mapId: string) {
  return task.objectives.some((o) => o && objectivePositions(o, mapId).length > 0);
}
