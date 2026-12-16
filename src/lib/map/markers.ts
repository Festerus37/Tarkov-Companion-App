// Turns API map/quest data into plain marker specs that GameMapView draws.
// Keeping this separate from Leaflet makes it reusable for the Raid Planner later
// (route = ordered list of these same markers).

import type { GameMap, Objective, Pos, Task } from '../api/types';
import { heightFinder, marketFixFor, near, sameName, toPos, type MarketSpawnLayer, type MPoint } from './marketFixes';

export type LayerId =
  | 'extract-pmc'
  | 'extract-scav'
  | 'extract-shared'
  | 'transit'
  | 'spawn-pmc'
  | 'spawn-scav'
  | 'spawn-boss'
  | 'spawn-sniper'
  | 'spawn-cultist'
  | 'spawn-raider'
  | 'spawn-rogue'
  | 'spawn-bd'
  | 'lock'
  | 'container'
  | 'cont-stash'
  | 'cont-weapon'
  | 'cont-tech'
  | 'cont-pc'
  | 'cont-bag'
  | 'cont-body'
  | 'cont-furniture'
  | 'cont-crate'
  | 'cont-med'
  | 'cont-safe'
  | 'cont-food'
  | 'loot-loose'
  | 'loot-weapon'
  | 'hazard'
  | 'switch'
  | 'stationary'
  | 'quest'
  | 'route-stop'
  | 'route-alt'
  | 'cart'
  | 'btr'
  | 'pin';

export interface LayerDef {
  id: LayerId;
  label: string;
  group: 'Extractions' | 'Spawns' | 'Quests' | 'Keys' | 'Loot' | 'Usable' | 'Hazards' | 'Transport';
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
  { id: 'spawn-cultist', label: 'Cultists', group: 'Spawns', color: '#b98ae6', defaultOn: false },
  { id: 'spawn-raider', label: 'Raiders', group: 'Spawns', color: '#e8893a', defaultOn: false },
  { id: 'spawn-rogue', label: 'Rogues', group: 'Spawns', color: '#d9577f', defaultOn: false },
  { id: 'spawn-bd', label: 'Black Division', group: 'Spawns', color: '#8f9c4a', defaultOn: false },
  { id: 'spawn-boss', label: 'Boss spawns', group: 'Spawns', color: '#e0524f', defaultOn: false },
  { id: 'quest', label: 'Quest objectives', group: 'Quests', color: '#f0a030', defaultOn: true },
  { id: 'lock', label: 'Locked doors', group: 'Keys', color: '#d8d8d8', defaultOn: false },
  { id: 'loot-loose', label: 'Valuable loose loot', group: 'Loot', color: '#f5d76e', defaultOn: false },
  { id: 'cont-stash', label: 'Hidden stashes', group: 'Loot', color: '#3fae6a', defaultOn: false },
  { id: 'cont-safe', label: 'Safes & cash registers', group: 'Loot', color: '#e0c050', defaultOn: false },
  { id: 'cont-weapon', label: 'Weapon & ammo boxes', group: 'Loot', color: '#c0613a', defaultOn: false },
  { id: 'loot-weapon', label: 'Loose weapon spawns', group: 'Loot', color: '#ff8a50', defaultOn: false },
  { id: 'cont-pc', label: 'PCs', group: 'Loot', color: '#7fd0ff', defaultOn: false },
  { id: 'cont-tech', label: 'Tech crates & toolboxes', group: 'Loot', color: '#3f7fc0', defaultOn: false },
  { id: 'cont-med', label: 'Medical containers', group: 'Loot', color: '#e66b8a', defaultOn: false },
  { id: 'cont-food', label: 'Ration supply crates', group: 'Loot', color: '#9ac24a', defaultOn: false },
  { id: 'cont-bag', label: 'Jackets & bags', group: 'Loot', color: '#a98bd6', defaultOn: false },
  { id: 'cont-furniture', label: 'Drawers & filing cabinets', group: 'Loot', color: '#c9a77a', defaultOn: false },
  { id: 'cont-crate', label: 'Wooden crates', group: 'Loot', color: '#8a6d3b', defaultOn: false },
  { id: 'cont-body', label: 'Dead bodies', group: 'Loot', color: '#b0b8a0', defaultOn: false },
  { id: 'container', label: 'Other containers', group: 'Loot', color: '#7a6a4f', defaultOn: false },
  { id: 'switch', label: 'Switches & levers', group: 'Usable', color: '#5ad1e6', defaultOn: false },
  { id: 'stationary', label: 'Stationary weapons', group: 'Usable', color: '#b0b0b0', defaultOn: false },
  { id: 'hazard', label: 'Hazards (mines, snipers…)', group: 'Hazards', color: '#e0524f', defaultOn: false },
  { id: 'btr', label: 'BTR stops', group: 'Transport', color: '#a8c84a', defaultOn: false },
  { id: 'pin', label: 'Position pins', group: 'Transport', color: '#e8e2cf', defaultOn: true, plannerOnly: true },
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
  /** Text always shown beside the symbol (boss names). */
  label?: string;
  /** Height unknown (market gave x/z only): never fade it as "another floor". */
  anyFloor?: boolean;
  /** Squad colours drawn under a badge marker (players who still need it). */
  dots?: string[];
  /** Position pins: a point ahead of the player, to draw the facing. */
  ahead?: Pos;
}

const MARKET_LAYER: Record<MarketSpawnLayer, LayerId> = {
  pmc: 'spawn-pmc',
  scav: 'spawn-scav',
  sniper: 'spawn-sniper',
  cultist: 'spawn-cultist',
  raider: 'spawn-raider',
  rogue: 'spawn-rogue',
  bd: 'spawn-bd',
};

export interface MapLine {
  points: Pos[];
  color: string;
  dashed?: boolean;
  weight?: number;
}

const has = (arr: string[] | null | undefined, v: string) => !!arr?.some((x) => x.toLowerCase() === v);

export function mapMarkers(map: GameMap): MarkerSpec[] {
  const out: MarkerSpec[] = [];
  const fix = marketFixFor(map);
  const heightAt = heightFinder(map);
  const usedIds = new Set<string>();
  // tarkov.dev reuses one id for the PMC and scav side of some extracts.
  const uniqueId = (id: string) => {
    let u = id;
    for (let n = 2; usedIds.has(u); n++) u = `${id}~${n}`;
    usedIds.add(u);
    return u;
  };
  const layerOf = (faction: string | null | undefined): LayerId => {
    const f = (faction ?? '').toLowerCase();
    return f === 'pmc' ? 'extract-pmc' : f === 'scav' ? 'extract-scav' : 'extract-shared';
  };
  const hidden = (name: string | null, faction: string | null, pos: Pos) =>
    (fix?.hideExtracts ?? []).some((h) =>
      Array.isArray(h)
        ? sameName(h[0], name) && (h[1] === null || h[1] === (faction ?? '').toLowerCase())
        : near(pos, h.near) && (!h.faction || h.faction === (faction ?? '').toLowerCase()),
    );
  for (const e of map.extracts ?? []) {
    if (!e.position || hidden(e.name, e.faction, e.position)) continue;
    const moved = fix?.moveExtracts?.find((m) => sameName(m.name, e.name) && (!m.faction || m.faction === (e.faction ?? '').toLowerCase()));
    const pos = moved ? toPos(moved.p, heightAt) : e.position;
    const layer = layerOf(e.faction);
    const spec: MarkerSpec = {
      id: uniqueId(`ex:${e.id}`),
      layer,
      pos,
      outline: moved ? undefined : (e.outline ?? undefined),
      title: e.name ?? 'Extract',
      subtitle: `${e.faction ?? 'Shared'} extract`,
    };
    out.push(spec);
    if (layer !== 'extract-scav' && fix?.alsoScav?.some((n) => sameName(n, e.name))) {
      out.push({ ...spec, id: uniqueId(`ex:${e.id}`), layer: 'extract-scav', subtitle: 'Scav extract (also PMC)' });
    }
  }
  (fix?.addExtracts ?? []).forEach((a, i) => {
    out.push({
      id: uniqueId(`ex:market-${i}`),
      layer: layerOf(a.faction),
      pos: toPos(a.p, heightAt),
      title: a.name,
      subtitle: `${a.faction === 'shared' ? 'Shared' : a.faction} extract (from tarkov.market; missing on tarkov.dev)`,
    });
  });
  for (const t of map.transits ?? []) {
    if (!t.position || fix?.hideTransits?.some((h) => near(t.position, h))) continue;
    const tm = fix?.moveTransits?.find((m) => near(t.position, m.near));
    out.push({
      id: uniqueId(`tr:${t.id}`),
      layer: 'transit',
      pos: tm ? toPos(tm.p, heightAt) : t.position,
      title: t.description ?? `Transit to ${t.map?.name ?? '?'}`,
      subtitle: t.conditions && !/^[A-Za-z0-9_]+$/.test(t.conditions) ? t.conditions : undefined,
    });
  }

  // Spawns: market's list replaces tarkov.dev's for every layer it covers.
  const replaced = new Set<LayerId>();
  for (const [k, pts] of Object.entries(fix?.spawns ?? {}) as [MarketSpawnLayer, MPoint[] | undefined][]) {
    const layer = MARKET_LAYER[k];
    replaced.add(layer);
    (pts ?? []).forEach((p, i) => {
      out.push({ id: `mk:${k}:${i}`, layer, pos: toPos(p, heightAt), anyFloor: p.length < 3, title: layerById[layer].label.replace(/s$/, '') });
    });
  }
  if (fix?.bosses) {
    replaced.add('spawn-boss');
    fix.bosses.forEach((b, i) => {
      out.push({
        id: `mk:boss:${i}`,
        layer: 'spawn-boss',
        pos: toPos(b.p, heightAt),
        anyFloor: b.p.length < 3,
        title: b.boss ? `Boss: ${b.boss.replace(/\?$/, '')}` : 'Boss spawn (boss unknown)',
        subtitle: b.boss?.endsWith('?') ? 'Our best guess, not confirmed yet' : (b.note ?? (b.boss ? undefined : 'tarkov.market shows a boss here; which one is still unknown')),
        label: b.boss ? b.boss.replace(/ \(.*\)/, '') : 'Unknown boss',
      });
    });
  }
  const fromDev: MarkerSpec[] = [];
  (map.spawns ?? []).forEach((s, i) => {
    if (!s?.position) return;
    let layer: LayerId | null = null;
    if (has(s.categories, 'boss')) layer = 'spawn-boss';
    // Ground Zero tags its PMC spawns "player/sniper": a player spawn is a PMC spawn.
    else if (has(s.categories, 'player') && (has(s.sides, 'pmc') || has(s.sides, 'all'))) layer = 'spawn-pmc';
    else if (has(s.categories, 'sniper')) layer = 'spawn-sniper';
    else if (has(s.categories, 'bot') || has(s.sides, 'scav')) layer = 'spawn-scav';
    if (!layer || replaced.has(layer)) return;
    fromDev.push({
      id: `sp:${i}`,
      layer,
      pos: s.position,
      title: layer === 'spawn-boss' ? 'Boss / guard / raider spawn' : (s.zoneName ?? layerById[layer].label),
      subtitle: [s.sides?.join('/'), s.categories?.join('/')].filter(Boolean).join(' · '),
    });
  });
  out.push(...fromDev);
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
  // tarkov.dev lists ~800 containers twice (same kind, same spot): keep one.
  const seenBox = new Set<string>();
  (map.lootContainers ?? []).forEach((c, i) => {
    if (!c.position) return;
    const key = `${c.lootContainer?.name}|${Math.round(c.position.x * 5)}|${Math.round(c.position.y * 5)}|${Math.round(c.position.z * 5)}`;
    if (seenBox.has(key)) return;
    seenBox.add(key);
    out.push({
      id: `lc:${i}`,
      layer: containerLayer(c.lootContainer?.name ?? ''),
      pos: c.position,
      title: c.lootContainer?.name ?? 'Container',
      radius: 4,
    });
  });
  (map.hazards ?? []).forEach((h, i) => {
    out.push({ id: `hz:${i}`, layer: 'hazard', pos: h.position, outline: h.outline ?? undefined, title: h.name, subtitle: h.type && h.type !== h.name ? h.type : undefined, radius: 5 });
  });
  (map.switches ?? []).forEach((w, i) => {
    out.push({ id: `sw:${i}`, layer: 'switch', pos: w.position, title: w.name, radius: 5 });
  });
  (map.stationary ?? []).forEach((w, i) => {
    out.push({ id: `sg:${i}`, layer: 'stationary', pos: w.position, title: w.name, radius: 5 });
  });
  return out;
}

/** Container sub-layer by the container's name (tarkov.dev's English names).
 *  Checked 2026-12 against the 27 names in json.tarkov.dev: none falls through to 'container'. */
export function containerLayer(name: string): LayerId {
  const n = name.toLowerCase();
  if (/cache|stash/.test(n)) return 'cont-stash';
  if (/safe|register/.test(n)) return 'cont-safe';
  if (/weapon|ammo|grenade|rifle/.test(n)) return 'cont-weapon';
  if (/med/.test(n)) return 'cont-med';
  if (/pc block|computer|server/.test(n)) return 'cont-pc';
  if (/tool|technical|electronic/.test(n)) return 'cont-tech';
  if (/ration|fridge|food/.test(n)) return 'cont-food';
  if (/jacket|bag|suitcase|backpack|pocket/.test(n)) return 'cont-bag';
  if (/drawer|cabinet|desk|locker/.test(n)) return 'cont-furniture';
  if (/dead|body|corpse|scav$/.test(n)) return 'cont-body';
  if (/wooden crate|crate|box/.test(n)) return 'cont-crate';
  return 'container';
}

export interface LooseInfo {
  value: number;
  name: string;
  weapon: boolean;
}

/** Loose-loot spots: where something worth at least `min` roubles can appear
 *  (valuable layer), and where a whole weapon can lie (weapon layer). */
export function looseLootMarkers(
  spots: { items: string[]; pos: Pos }[],
  info: (id: string) => LooseInfo | null,
  want: { valuable: boolean; weapon: boolean },
  min = 40_000,
): MarkerSpec[] {
  const out: MarkerSpec[] = [];
  const k = (n: number) => `${Math.round(n / 1000)}k`;
  spots.forEach((s, i) => {
    const all = s.items.map((id) => info(id)).filter((v): v is LooseInfo => !!v);
    if (want.weapon) {
      const guns = all.filter((v) => v.weapon).sort((a, b) => b.value - a.value);
      if (guns.length)
        out.push({
          id: `lw:${i}`,
          layer: 'loot-weapon',
          pos: s.pos,
          title: guns
            .slice(0, 3)
            .map((v) => v.name)
            .join(', '),
          subtitle: guns.length > 3 ? `+${guns.length - 3} more weapons can spawn here` : 'Can spawn here',
          radius: 4,
        });
    }
    if (!want.valuable) return;
    const vals = all.filter((v) => !v.weapon && v.value >= min).sort((a, b) => b.value - a.value);
    if (!vals.length) return;
    out.push({
      id: `vl:${i}`,
      layer: 'loot-loose',
      pos: s.pos,
      title: vals
        .slice(0, 3)
        .map((v) => `${v.name} ${k(v.value)}`)
        .join(', '),
      subtitle: vals.length > 3 ? `+${vals.length - 3} more valuable items can spawn here` : 'Can spawn here',
      radius: 4,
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

/** "You are here" pins (from screenshots) as map markers. */
export function pinMarkers(pins: { id: string; name: string; color: string; pin: { pos: Pos; ahead: Pos; at: number }; me: boolean }[]): MarkerSpec[] {
  return pins.map((p) => {
    const mins = Math.round((Date.now() - p.pin.at) / 60_000);
    return {
      id: `pin:${p.id}`,
      layer: 'pin' as LayerId,
      pos: p.pin.pos,
      ahead: p.pin.ahead,
      color: p.color,
      title: p.name,
      subtitle: mins < 1 ? 'just now' : mins < 90 ? `${mins} min ago` : mins < 48 * 60 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} days ago`,
      label: p.name,
      anyFloor: true,
    };
  });
}
