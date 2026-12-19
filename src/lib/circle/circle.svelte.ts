// Cultist Circle calculator state, per game mode: own items, the 5 slots,
// target value and toggles. Prices come from the Loot data (loot store).
import { app } from '../stores/app.svelte';
import { readJson, writeJson } from '../stores/persist';
import { fleaFee } from '../fleaFee';
import type { LootItem } from '../api/fetchers';
import { SLOTS } from './optimize';

export interface CircleState {
  /** item id -> how many the player has */
  own: Record<string, number>;
  /** item ids in the circle (max 5, repeats allowed) */
  slots: string[];
  target: number;
  amulet: boolean;
  /** also suggest items to buy (flea / traders) */
  buy: boolean;
}

export const TARGETS = [400_000, 350_001];
const key = (mode: string) => `circle:${mode}`;
const empty = (): CircleState => ({ own: {}, slots: [], target: 400_000, amulet: false, buy: true });

class CircleStore {
  #all = $state<Record<string, CircleState>>({
    regular: { ...empty(), ...readJson(key('regular'), {}) },
    pve: { ...empty(), ...readJson(key('pve'), {}) },
  });
  constructor() {
    addEventListener('storage', (e) => {
      for (const m of ['regular', 'pve']) if (e.key === key(m) && e.newValue) this.#all[m] = { ...empty(), ...JSON.parse(e.newValue) };
    });
  }
  get s(): CircleState {
    return this.#all[app.mode] ?? empty();
  }
  #set(patch: Partial<CircleState>) {
    const next = { ...this.s, ...patch };
    this.#all[app.mode] = next;
    writeJson(key(app.mode), next);
  }
  setTarget(v: number) {
    this.#set({ target: Math.max(0, Math.round(v) || 0) });
  }
  setAmulet(v: boolean) {
    this.#set({ amulet: v });
  }
  setBuy(v: boolean) {
    this.#set({ buy: v });
  }
  setOwn(id: string, n: number) {
    const own = { ...this.s.own };
    if (n > 0) own[id] = Math.min(999, Math.round(n));
    else delete own[id];
    this.#set({ own });
  }
  addSlot(id: string) {
    if (this.s.slots.length >= SLOTS) return false;
    this.#set({ slots: [...this.s.slots, id] });
    return true;
  }
  removeSlot(i: number) {
    this.#set({ slots: this.s.slots.filter((_, j) => j !== i) });
  }
  setSlots(ids: string[]) {
    this.#set({ slots: ids.slice(0, SLOTS) });
  }
}

export const circle = new CircleStore();

/** Roubles, money and other stacks don't count as one item: never offered. */
const CURRENCY = new Set(['5449016a4bdc2d6f028b456f', '5696686a4bdc2da3298b456a', '569668774bdc2da2298b4568']);
export const sacrificable = (it: LootItem) => it.basePrice > 0 && !CURRENCY.has(it.id);

const fleaPrice = (it: LootItem) => (it.noFlea ? null : (it.lastLow ?? it.avg24h ?? null));

/** Most you'd get for it: best trader, or flea after the listing fee. */
export function sellValue(it: LootItem): number {
  const p = fleaPrice(it);
  const flea = p ? p - fleaFee(it.basePrice, p) : 0;
  return Math.max(0, flea, ...it.sellTo.map((o) => o.priceRUB));
}

/** Cheapest way to buy one: flea offer or a trader. null when it can't be bought. */
export function buyCost(it: LootItem): { price: number; where: string } | null {
  let best: { price: number; where: string } | null = null;
  const p = fleaPrice(it);
  if (p) best = { price: p, where: 'Flea' };
  for (const o of it.buyFrom) if (!best || o.priceRUB < best.price) best = { price: o.priceRUB, where: o.trader + (o.level ? ` ${o.level}` : '') };
  return best;
}

export const iconOf = (id: string) => `https://assets.tarkov.dev/${id}-icon.webp`;
