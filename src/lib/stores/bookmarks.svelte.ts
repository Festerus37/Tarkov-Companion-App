// Bookmarks and Cart. Both are global (not per game mode): a bookmark to the
// Customs map with filters is just as useful in PVE and PVP.

import type { ItemRef } from '../api/types';
import { readJson, writeJson } from './persist';

export type BookmarkKind = 'Quests' | 'Maps' | 'Raid Planner' | 'Loot' | 'Hideout' | 'Enemies';

export interface Bookmark {
  id: string;
  kind: BookmarkKind;
  /** Optional sub-group, e.g. the trader for quests. The dropdown groups by kind, then by this. */
  group?: string;
  label: string;
  /** Hash route, including query (filters). */
  route: string;
  createdAt: number;
}

export interface CartItem {
  item: ItemRef;
  count: number;
  foundInRaid: boolean;
  /** Where it came from, e.g. "Quest: Debut". */
  sources: string[];
}

class Bookmarks {
  list = $state<Bookmark[]>(readJson('bookmarks', []));

  has(route: string) {
    return this.list.some((b) => b.route === route);
  }
  add(b: Omit<Bookmark, 'id' | 'createdAt'>) {
    this.list = [...this.list, { ...b, id: crypto.randomUUID(), createdAt: Date.now() }];
    writeJson('bookmarks', this.list);
  }
  remove(id: string) {
    this.list = this.list.filter((b) => b.id !== id);
    writeJson('bookmarks', this.list);
  }
  rename(id: string, label: string) {
    this.list = this.list.map((b) => (b.id === id ? { ...b, label } : b));
    writeJson('bookmarks', this.list);
  }
}

class Cart {
  items = $state<CartItem[]>(readJson('cart', []));
  totalCount = $derived(this.items.length);
  constructor() {
    addEventListener('storage', (e) => {
      if (e.key === 'cart' && e.newValue) this.items = JSON.parse(e.newValue);
    });
  }
  /** Set by squad sync to send the "added to cart" alert. */
  onAdd: ((c: CartItem, count: number) => void) | null = null;

  add(item: ItemRef, count: number, foundInRaid: boolean, source: string) {
    const existing = this.items.find((c) => c.item.id === item.id && c.foundInRaid === foundInRaid);
    if (existing) {
      if (existing.sources.includes(source)) return;
      existing.count += count;
      existing.sources = [...existing.sources, source];
      this.items = [...this.items];
      this.onAdd?.(existing, count);
    } else {
      const c = { item, count, foundInRaid, sources: [source] };
      this.items = [...this.items, c];
      this.onAdd?.(c, count);
    }
    writeJson('cart', this.items);
  }
  /** Exact amount from the cart's +/- buttons or number field (at least 1). */
  setCount(index: number, count: number) {
    const c = this.items[index];
    const n = Math.max(1, Math.min(9999, Math.round(count) || 1));
    if (!c || c.count === n) return;
    this.items = this.items.map((x, i) => (i === index ? { ...x, count: n } : x));
    writeJson('cart', this.items);
  }
  remove(index: number) {
    this.items = this.items.filter((_, i) => i !== index);
    writeJson('cart', this.items);
  }
  clear() {
    this.items = [];
    writeJson('cart', this.items);
  }
}

export const bookmarks = new Bookmarks();
export const cart = new Cart();
