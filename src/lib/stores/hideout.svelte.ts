// Hideout progress: built level per station, per game mode.
import type { HideoutLevel, HideoutStation } from '../api/types';
import { app } from './app.svelte';
import { readJson, writeJson } from './persist';

const key = (mode: string) => `hideout:${mode}`;

class HideoutStore {
  #all = $state<Record<string, Record<string, number>>>({
    regular: readJson(key('regular'), {}),
    pve: readJson(key('pve'), {}),
  });
  constructor() {
    addEventListener('storage', (e) => {
      for (const m of ['regular', 'pve']) if (e.key === key(m) && e.newValue) this.#all[m] = JSON.parse(e.newValue);
    });
  }
  get built(): Record<string, number> {
    return this.#all[app.mode] ?? {};
  }
  set built(v: Record<string, number>) {
    this.#all[app.mode] = v;
  }
  level(stationId: string) {
    return this.built[stationId] ?? 0;
  }
  setLevel(stationId: string, level: number) {
    this.built = { ...this.built, [stationId]: Math.max(0, level) };
    writeJson(key(app.mode), this.built);
  }
  reset() {
    this.built = {};
    writeJson(key(app.mode), this.built);
  }
}

export const hideout = new HideoutStore();

/** Levels not built yet, given a built-level map. */
export function openLevels(stations: HideoutStation[], built: Record<string, number>): { station: HideoutStation; level: HideoutLevel }[] {
  const out: { station: HideoutStation; level: HideoutLevel }[] = [];
  for (const st of stations) for (const l of st.levels) if (l.level > (built[st.id] ?? 0)) out.push({ station: st, level: l });
  return out;
}

/** item id -> total still needed for unbuilt levels (+ which station levels). */
export function hideoutNeeds(stations: HideoutStation[], built: Record<string, number>) {
  const m = new Map<string, { count: number; fir: boolean; uses: { station: string; stationId: string; level: number; count: number }[] }>();
  for (const { station, level } of openLevels(stations, built)) {
    for (const r of level.items) {
      const e = m.get(r.item.id) ?? { count: 0, fir: false, uses: [] };
      e.count += r.count;
      e.fir ||= r.fir;
      e.uses.push({ station: station.name, stationId: station.id, level: level.level, count: r.count });
      m.set(r.item.id, e);
    }
  }
  return m;
}
