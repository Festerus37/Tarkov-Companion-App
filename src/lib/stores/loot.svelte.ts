// Items + prices + handbook categories, loaded once per game mode for the
// Loot page, category quest objectives and the Hideout page.
import { loadItems, type LootData } from '../api/tarkovdev';
import type { LootItem } from '../api/fetchers';
import type { Objective } from '../api/types';
import { untrack } from 'svelte';
import { app } from './app.svelte';

class LootStore {
  data = $state<LootData | null>(null);
  loading = $state(false);
  err = $state('');
  #mode = '';
  byId = $derived(new Map((this.data?.items ?? []).map((i) => [i.id, i])));
  parentOf = $derived(new Map((this.data?.categories ?? []).map((c) => [c.id, c.parent])));
  catName = $derived(new Map((this.data?.categories ?? []).map((c) => [c.id, c.name])));

  savedAt = $state(0);
  #busy = false;
  /** Loads for the current game mode, or refreshes prices older than 15 min. */
  ensure() {
    const mode = app.mode; // tracked: callers re-run on a mode switch
    untrack(() => this.#ensure(mode));
  }
  #ensure(mode: typeof app.mode) {
    if (this.#busy && this.#mode === mode) return;
    if (this.#mode === mode && this.data && Date.now() - this.savedAt < 15 * 60_000) return;
    if (this.#mode !== mode) this.data = null;
    this.#mode = mode;
    this.#busy = true;
    this.loading = !this.data;
    this.err = '';
    loadItems(mode)
      .then((r) => {
        if (mode !== app.mode) return;
        this.data = r.data;
        this.savedAt = r.savedAt;
      })
      .catch((e) => {
        if (!this.data) this.err = e instanceof Error ? e.message : String(e);
      })
      .finally(() => {
        this.#busy = false;
        this.loading = false;
      });
  }

  /** Whole weapon (handbook "Weapons", minus grenades)? */
  isWeapon(it: LootItem): boolean {
    const names = it.categories.flatMap((c) => this.chain(c)).map((c) => (this.catName.get(c) ?? '').toLowerCase());
    return names.includes('weapons') && !names.some((n) => /throwable|grenade/.test(n));
  }
  /** What the loose-loot map layers need to know about an item. */
  looseInfo(id: string): { value: number; name: string; weapon: boolean } | null {
    const it = this.byId.get(id);
    if (!it) return null;
    const flea = it.noFlea ? 0 : (it.avg24h ?? it.lastLow ?? 0);
    return { value: Math.max(flea, 0, ...it.sellTo.map((o) => o.priceRUB)), name: it.shortName || it.name, weapon: this.isWeapon(it) };
  }

  /** Category and all its ancestors, deepest first. */
  chain(id: string): string[] {
    const out: string[] = [];
    let cur: string | null | undefined = id;
    while (cur && !out.includes(cur)) {
      out.push(cur);
      cur = this.parentOf.get(cur);
    }
    return out;
  }

  /** Deepest handbook category that holds every one of these items. */
  commonCategory(ids: string[]): string | null {
    let common: string[] | null = null;
    for (const id of ids) {
      const it = this.byId.get(id);
      if (!it) continue;
      const mine = new Set(it.categories.flatMap((c) => this.chain(c)));
      common = common ? common.filter((c) => mine.has(c)) : it.categories.length ? this.chain(it.categories[0]) : [];
    }
    return common?.[0] ?? null;
  }
}

export const loot = new LootStore();

/** "Hand over any 50 items like this": too many items to list one by one. */
export const CATEGORY_MIN = 5;
export const isCategoryObjective = (o: Objective) => o.__typename === 'TaskObjectiveItem' && (o.items?.length ?? 0) >= CATEGORY_MIN;

export type { LootItem };
