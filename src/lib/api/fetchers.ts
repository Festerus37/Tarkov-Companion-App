// Fetching logic shared by the app and scripts/fetch-snapshot.ts.
// Takes the HTTP function as a parameter so it runs in the webview (through
// Rust) and in plain Node (CI snapshot job) alike. Keep imports .ts-suffixed
// and type-only so Node can run it with --experimental-strip-types.

import { LOOSE_LOOT_QUERY, MAP_EXTRAS_QUERY, MAPS_QUERY, TASKS_QUERY, withArgs } from './queries.ts';
import type { GameMap, GameMode, Pos, Task } from './types.ts';

export type HttpText = (url: string, body?: string) => Promise<string>;

export const API = 'https://api.tarkov.dev/graphql';
// Map rendering config (SVG paths, coordinate transforms, floors) lives in the
// tarkov.dev website repo, not in the API.
export const MAP_CONFIG_URL =
  'https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Server-side hiccups worth retrying (tarkov.dev origin busy or timed out). */
const transient = (msg: string) => /HTTP (422|429|5\d\d)|unavailable|timed? ?out|timeout/i.test(msg);

async function gql<T>(http: HttpText, query: string): Promise<T> {
  let lastErr: unknown;
  for (const wait of [0, 2000, 6000]) {
    if (wait) await sleep(wait);
    try {
      const text = await http(API, JSON.stringify({ query }));
      const body = JSON.parse(text) as { data?: T; errors?: ({ message: string } | string)[] };
      // tarkov.dev often returns partial data with a few errors (e.g. one broken
      // objective). Keep the data when we have it and only log the errors.
      if (body.errors?.length) console.warn('tarkov.dev GraphQL errors', body.errors);
      if (!body.data) {
        const first = body.errors?.[0];
        throw new Error(typeof first === 'string' ? first : (first?.message ?? 'Empty response from tarkov.dev'));
      }
      return body.data;
    } catch (e) {
      lastErr = e;
      if (!transient(e instanceof Error ? e.message : String(e))) break;
    }
  }
  throw lastErr;
}

/** Fetch a list query page by page until a short page comes back. */
async function paged<T>(
  http: HttpText,
  query: string,
  field: string,
  mode: GameMode,
  pageSize: number,
  onProgress?: (n: number) => void,
): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const data = await gql<Record<string, T[]>>(http, withArgs(query, mode, pageSize, offset));
    const page = (data[field] ?? []).filter(Boolean);
    out.push(...page);
    onProgress?.(out.length);
    if (page.length < pageSize) return out;
  }
}

export async function fetchMaps(http: HttpText, mode: GameMode): Promise<GameMap[]> {
  const maps = await paged<GameMap>(http, MAPS_QUERY, 'maps', mode, 4);
  try {
    const extras = await paged<Pick<GameMap, 'id' | 'locks' | 'lootContainers'>>(http, MAP_EXTRAS_QUERY, 'maps', mode, 2);
    const byId = new Map(extras.map((e) => [e.id, e]));
    for (const m of maps) {
      const e = byId.get(m.id);
      m.locks = e?.locks ?? [];
      m.lootContainers = e?.lootContainers ?? [];
    }
  } catch (e) {
    // Doors and containers are nice-to-have; the maps still work without them.
    console.warn('map extras failed', e);
    for (const m of maps) {
      m.locks = [];
      m.lootContainers = [];
    }
  }
  return maps;
}

export function fetchTasks(http: HttpText, mode: GameMode, onProgress?: (n: number) => void): Promise<Task[]> {
  return paged<Task>(http, TASKS_QUERY, 'tasks', mode, 60, onProgress);
}

/** Per map id: loose loot spawn points, each with the item ids that can appear there. */
export type LooseLoot = Record<string, { items: string[]; pos: Pos }[]>;

/** Big, so only fetched on demand (Raid Planner cart markers), one map per page. */
export async function fetchLooseLoot(http: HttpText, mode: GameMode): Promise<LooseLoot> {
  type Raw = { id: string; lootLoose: { items: { id: string }[] | null; position: Pos | null }[] | null };
  const maps = await paged<Raw>(http, LOOSE_LOOT_QUERY, 'maps', mode, 1);
  const out: LooseLoot = {};
  for (const m of maps) {
    // Keep only what we need: the raw response repeats full item objects.
    out[m.id] = (m.lootLoose ?? [])
      .filter((l) => l.position && l.items?.length)
      .map((l) => ({ items: l.items!.map((i) => i.id), pos: l.position! }));
  }
  return out;
}
