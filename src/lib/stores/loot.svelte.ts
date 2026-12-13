// Items + prices + handbook categories, loaded once per game mode for the
// Loot page, category quest objectives and the Hideout page.
import { loadItems, type LootData } from '../api/tarkovdev';
import type { LootItem } from '../api/fetchers';
import type { Objective } from '../api/types';
import { app } from './app.svelte';

class LootStore {
  data = $state<LootData | null>(null);
  loading = $state(false);
  err = $state('');
  #mode = '';
  byId = $derived(new Map((this.data?.items ?? []).map((i) => [i.id, i])));
  parentOf = $derived(new Map((this.data?.categories ?? []).map((c) => [c.id, c.parent])));
  catName = $derived(new Map((this.data?.categories ?? []).map((c) => [c.id, c.name])));

  /** Starts loading for the current game mode (no-op when already loaded). */
  ensure() {
    const mode = app.mode;
    if (this.#mode === mode) return;
    this.#mode = mode;
    this.data = null;
    this.loading = true;
    this.err = '';
    loadItems(mode)
      .then((r) => mode === app.mode && (this.data = r.data))
      .catch((e) => {
        this.err = e instanceof Error ? e.message : String(e);
        this.#mode = '';
      })
      .finally(() => (this.loading = false));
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
