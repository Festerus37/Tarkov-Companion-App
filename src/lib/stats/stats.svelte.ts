// Player stats from a weekly screenshot of the in-game stats screen, per mode.
import { app } from '../stores/app.svelte';
import { readJson, writeJson } from '../stores/persist';
import type { PlayerStats } from './parse';

const WEEK = 7 * 24 * 3600_000;
const key = (mode: string) => `stats:${mode}`;

class StatsStore {
  #all = $state<Record<string, PlayerStats | null>>({ regular: readJson(key('regular'), null), pve: readJson(key('pve'), null) });
  /** Modal open (weekly reminder or by hand). */
  open = $state(false);
  get mine(): PlayerStats | null {
    return this.#all[app.mode] ?? null;
  }
  save(s: PlayerStats) {
    this.#all[app.mode] = s;
    writeJson(key(app.mode), s);
  }
  /** Weekly reminder due for the current mode? Snoozed for a day with "Later". */
  get due() {
    const snooze = readJson<number>(`stats:snooze:${app.mode}`, 0);
    return Date.now() > snooze && Date.now() - (this.mine?.at ?? 0) > WEEK;
  }
  later() {
    writeJson(`stats:snooze:${app.mode}`, Date.now() + 24 * 3600_000);
    this.open = false;
  }
}
export const stats = new StatsStore();
