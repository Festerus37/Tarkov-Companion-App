// Order a map's floor buttons like a building: top floor first, Ground in its
// place, basements and tunnels at the bottom.
//
// tarkov.dev's maps.json lists floors in no particular order and has no
// explicit "Ground" layer (Ground is the base map). Each floor has height
// extents [bottom, top], often several (one per building), with ±1000/10000
// meaning "unbounded". We rank a floor by its lowest real bottom, which is
// where that floor starts. Averages don't work: Reserve's 5th floor is one
// short building while its 4th floor spans several, so averages swapped them.
//
// Ground goes below every floor, except floors named like a basement, and,
// when the map gives a real ground height range, floors that start below it.

import type { MapLayerConfig } from '../api/tarkovdev';

export interface FloorButton {
  /** Layer name; '' is the Ground (base map). */
  name: string;
  label: string;
}

const BELOW = /underground|technical|bunker|basement|tunnel|sewer|cellar|catacomb|underpass|garage|parking/i;
const real = (v: number) => Number.isFinite(v) && Math.abs(v) < 999;

/** Where a floor starts: its lowest real bottom, else its lowest real top. */
function floorStart(l: MapLayerConfig): number | null {
  const hs = (l.extents ?? []).map((e) => e.height).filter((h): h is [number, number] => Array.isArray(h) && h.length === 2);
  const bottoms = hs.map((h) => h[0]).filter(real);
  if (bottoms.length) return Math.min(...bottoms);
  const tops = hs.map((h) => h[1]).filter(real);
  return tops.length ? Math.min(...tops) : null;
}

const WORDS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, roof: 100 };
/** "3rd Floor" -> 3, "Second Level" -> 2, "Roof" -> 100. */
function floorNumber(name: string): number | null {
  const d = /(\d+)/.exec(name);
  if (d) return +d[1];
  const w = Object.keys(WORDS).find((k) => new RegExp(`\\b${k}\\b`, 'i').test(name));
  return w ? WORDS[w] : null;
}

export function orderFloors(layers: MapLayerConfig[], heightRange?: [number, number]): FloorButton[] {
  const ground = heightRange && real(heightRange[0]) && real(heightRange[1]) ? heightRange[0] : null;
  const rows = layers.map((l, i) => {
    const h = floorStart(l);
    const below = BELOW.test(l.name) || (ground !== null && h !== null && h < ground);
    return { l, i, h, n: floorNumber(l.name), below };
  });
  // Higher first: by where the floor starts, else by the number in its name, else original order.
  const higherFirst = (a: (typeof rows)[number], b: (typeof rows)[number]) => {
    if (a.h !== null && b.h !== null && a.h !== b.h) return b.h - a.h;
    if (a.n !== null && b.n !== null && a.n !== b.n) return b.n - a.n;
    return a.i - b.i;
  };
  const above = rows.filter((r) => !r.below).sort(higherFirst);
  const below = rows.filter((r) => r.below).sort(higherFirst);
  return [
    ...above.map((r) => ({ name: r.l.name, label: r.l.name })),
    { name: '', label: 'Ground' },
    ...below.map((r) => ({ name: r.l.name, label: r.l.name })),
  ];
}
