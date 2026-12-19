// Cultist Circle: pick up to 5 items whose summed base value reaches a target,
// for the least roubles given up (sell value of own items, price of bought ones).

export const SLOTS = 5;

/** Sacred Amulet raises the sacrificed value by 15%. */
export const AMULET = 1.15;

export interface Candidate {
  id: string;
  /** Base value of one item (tarkov.dev basePrice). */
  value: number;
  /** Roubles given up per item. */
  cost: number;
  /** How many copies may be used (own stock, or SLOTS for buyable). */
  max: number;
  /** Where it comes from: own stash or bought. */
  src: 'own' | 'buy';
}

export interface Pick {
  c: Candidate;
  n: number;
}

export interface Combo {
  picks: Pick[];
  value: number;
  cost: number;
}

/** Ritual outcome bands by total sacrifice value (community-tracked, not official). */
export interface Band {
  min: number;
  label: string;
  timer: string;
}
export const BANDS: Band[] = [
  { min: 400_000, label: '25% quest / hideout item', timer: '6 h / 14 h' },
  { min: 350_001, label: 'High-value loot', timer: '14 h' },
  { min: 200_001, label: 'Normal loot', timer: '12 h' },
  { min: 1, label: 'Low-value loot', timer: '' },
];
export const bandOf = (v: number) => BANDS.find((b) => v >= b.min) ?? null;

/**
 * Drops items that can never be part of a cheapest set: an item is useless if
 * at least SLOTS copies of items worth as much (or more) for as little (or less) exist.
 */
export function prune(cands: Candidate[]): Candidate[] {
  const sorted = cands
    .filter((c) => c.value > 0 && c.max > 0 && c.cost >= 0)
    .sort((a, b) => b.value - a.value || a.cost - b.cost);
  const out: Candidate[] = [];
  // cheapest-first list of kept items with value >= current, with their copy counts
  for (const c of sorted) {
    let units = 0;
    for (const k of out) {
      if (k.value >= c.value && k.cost <= c.cost) units += k.max;
      if (units >= SLOTS) break;
    }
    if (units < SLOTS) out.push(c);
  }
  return out;
}

/**
 * Cheapest sets of at most `slots` items reaching `need` raw base value.
 * Returns up to `keep` different sets, cheapest first (ties: less overshoot).
 */
export function cheapest(cands: Candidate[], need: number, slots = SLOTS, keep = 5, budget = 3_000_000): Combo[] {
  const items = prune(cands);
  const best: Combo[] = [];
  if (need <= 0 || slots <= 0 || !items.length) return best;
  // minimum cost of any item from index i on (an unfinished set needs at least one more)
  const minCostFrom = new Array<number>(items.length + 1).fill(Infinity);
  for (let i = items.length - 1; i >= 0; i--) minCostFrom[i] = Math.min(items[i].cost, minCostFrom[i + 1]);

  const worst = () => (best.length < keep ? Infinity : best[best.length - 1].cost);
  const picks: Pick[] = [];
  let steps = 0;

  // the same items, only owned vs bought swapped, count as one set
  const keyOf = (ps: Pick[]) => {
    const m = new Map<string, number>();
    for (const p of ps) m.set(p.c.id, (m.get(p.c.id) ?? 0) + p.n);
    return [...m].sort().join(',');
  };
  function record(value: number, cost: number) {
    const combo: Combo = { picks: picks.map((p) => ({ ...p })), value, cost };
    const k = keyOf(combo.picks);
    const same = best.findIndex((b) => keyOf(b.picks) === k);
    if (same >= 0) {
      if (best[same].cost <= cost) return;
      best.splice(same, 1);
    }
    best.push(combo);
    best.sort((a, b) => a.cost - b.cost || a.value - b.value);
    if (best.length > keep) best.pop();
  }

  function dfs(i: number, left: number, value: number, cost: number) {
    if (++steps > budget) return;
    if (value >= need) {
      if (cost < worst()) record(value, cost);
      return;
    }
    if (left === 0 || i >= items.length) return;
    if (cost + minCostFrom[i] >= worst()) return;
    // sorted by value, so items[i] is the most any remaining slot can add
    if (value + left * items[i].value < need) return;
    const c = items[i];
    const most = Math.min(c.max, left);
    for (let n = most; n >= 1; n--) {
      picks.push({ c, n });
      dfs(i + 1, left - n, value + n * c.value, cost + n * c.cost);
      picks.pop();
    }
    dfs(i + 1, left, value, cost);
  }
  dfs(0, slots, 0, 0);
  return best;
}
