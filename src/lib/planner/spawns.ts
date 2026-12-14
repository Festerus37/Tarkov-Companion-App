// PMC spawn areas for the Raid Planner.
//
// The game data has dozens of PMC spawn points per map, and their zoneName
// values are internal ids, not something a player recognises. In raid you
// only know roughly where you are ("near Pinewood Hotel"), so we merge spawn
// points that are close together into one area and name it after the nearest
// label printed on the map.

import type { GameMap, Pos } from '../api/types';
import { mapMarkers, type MarkerSpec } from '../map/markers';
import { dist } from './route';

export interface SpawnArea {
  id: string;
  name: string;
  /** Centre of the area: the route starts here. */
  pos: Pos;
  points: Pos[];
}

export interface MapLabel {
  text: string;
  /** Map label position [x, z] (tarkov.dev maps.json format). */
  position: [number, number];
}

/** Spawn points closer than this (metres) end up in the same area. */
const LINK = 60;

export function spawnAreas(points: Pos[], labels: MapLabel[] = []): SpawnArea[] {
  // Single-linkage clustering: small n (< 100 points), O(n^2) is fine.
  const parent = points.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      if (dist(points[i], points[j]) <= LINK) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, Pos[]>();
  points.forEach((p, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), p]);
  });

  const usable = labels.filter((l) => l.text && Array.isArray(l.position));
  const areas = [...groups.values()].map((pts) => {
    const pos = {
      x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
      z: pts.reduce((s, p) => s + p.z, 0) / pts.length,
    };
    let name = '';
    let best = Infinity;
    for (const l of usable) {
      const d = Math.hypot(l.position[0] - pos.x, l.position[1] - pos.z);
      if (d < best) {
        best = d;
        name = l.text.replace(/\s+/g, ' ').trim();
      }
    }
    return { pos, points: pts, name: name ? `Near ${name}` : '' };
  });

  // Stable order (west to east, then north to south) so ids survive reloads.
  areas.sort((a, b) => a.pos.x - b.pos.x || a.pos.z - b.pos.z);

  // Same nearest label twice: number them so the names stay distinct.
  const byName = new Map<string, typeof areas>();
  for (const a of areas) byName.set(a.name, [...(byName.get(a.name) ?? []), a]);
  for (const [name, list] of byName) {
    if (name && list.length > 1) list.forEach((a, i) => (a.name = `${name} (${i + 1})`));
  }

  return areas.map((a, i) => ({
    id: `area:${i}`,
    name: a.name || `Spawn area ${i + 1}`,
    pos: a.pos,
    points: a.points,
  }));
}

/** PMC spawn areas of a map, ready to draw (one marker per area, id = area id). */
export function spawnAreasFor(map: GameMap, labels?: MapLabel[], base: MarkerSpec[] = mapMarkers(map)): SpawnArea[] {
  return spawnAreas(base.filter((m) => m.layer === 'spawn-pmc').map((m) => m.pos), labels);
}

export function spawnAreaMarkers(areas: SpawnArea[], hint = ''): MarkerSpec[] {
  return areas.map((a) => ({
    id: a.id,
    layer: 'spawn-pmc',
    pos: a.pos,
    title: a.name,
    subtitle: `${a.points.length} spawn point${a.points.length === 1 ? '' : 's'}${hint ? ` · ${hint}` : ''}`,
    radius: 8,
  }));
}
