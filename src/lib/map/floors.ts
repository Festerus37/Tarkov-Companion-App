// Order a map's floor buttons like a building: top floor first, Ground in its
// place, basements and tunnels at the bottom.
//
// tarkov.dev's maps.json lists floors in no particular order and has no
// explicit "Ground" layer (Ground is the base map). Each floor has height
// extents, so we sort by height and place Ground by the typical ground height,
// taken from the map's spawn points (people spawn on the ground). Names like
// "Technical", "Underground" or "Bunkers" always go below Ground.

import type { MapLayerConfig } from '../api/tarkovdev';
import type { Pos } from '../api/types';

export interface FloorButton {
  /** Layer name; '' is the Ground (base map). */
  name: string;
  label: string;
}

const BELOW = /underground|technical|bunker|basement|tunnel|sewer|cellar|catacomb|underpass|parking/i;

function layerHeight(l: MapLayerConfig): number | null {
  const mids = (l.extents ?? [])
    .map((e) => e.height)
    .filter((h): h is [number, number] => Array.isArray(h) && h.length === 2)
    .map(([a, b]) => (Math.max(a, -1e4) + Math.min(b, 1e4)) / 2);
  return mids.length ? mids.reduce((s, x) => s + x, 0) / mids.length : null;
}

const WORDS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, top: 99, roof: 100 };
/** "3rd Floor" -> 3, "Second Level" -> 2, "Roof" -> 100. */
function floorNumber(name: string): number | null {
  const d = /(\d+)/.exec(name);
  if (d) return +d[1];
  const w = Object.keys(WORDS).find((k) => new RegExp(`\\b${k}\\b`, 'i').test(name));
  return w ? WORDS[w] : null;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function orderFloors(layers: MapLayerConfig[], spawnPoints: Pos[]): FloorButton[] {
  const ground = median(spawnPoints.map((p) => p.y));
  const rows = layers.map((l, i) => {
    const h = layerHeight(l);
    const below = BELOW.test(l.name) || (h !== null && ground !== null && h < ground - 1);
    return { l, i, h, n: floorNumber(l.name), below };
  });
  // Higher first: by height, else by the number in the name, else original order.
  const byHeight = (a: (typeof rows)[number], b: (typeof rows)[number]) => {
    if (a.h !== null && b.h !== null) return b.h - a.h;
    if (a.n !== null && b.n !== null) return b.n - a.n;
    return a.i - b.i;
  };
  const above = rows.filter((r) => !r.below).sort(byHeight);
  const below = rows.filter((r) => r.below).sort(byHeight);
  return [
    ...above.map((r) => ({ name: r.l.name, label: r.l.name })),
    { name: '', label: 'Ground' },
    ...below.map((r) => ({ name: r.l.name, label: r.l.name })),
  ];
}
