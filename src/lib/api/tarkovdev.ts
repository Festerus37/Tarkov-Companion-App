import { cached } from './cache';
import { httpText } from './http';
import { LOOSE_LOOT_QUERY, MAP_EXTRAS_QUERY, MAPS_QUERY, TASKS_QUERY, withArgs } from './queries';
import type { GameData, GameMap, GameMode, Pos, Task } from './types';

const API = 'https://api.tarkov.dev/graphql';
// Map rendering config (SVG paths, coordinate transforms, floors) lives in the
// tarkov.dev website repo, not in the API.
const MAP_CONFIG_URL =
  'https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json';

const SIX_HOURS = 6 * 60 * 60 * 1000;
const ONE_DAY = 24 * 60 * 60 * 1000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Server-side hiccups worth retrying (tarkov.dev origin busy or timed out). */
const transient = (msg: string) => /HTTP (422|429|5\d\d)|unavailable|timed? ?out|timeout/i.test(msg);

async function gql<T>(query: string): Promise<T> {
  let lastErr: unknown;
  for (const wait of [0, 2000, 6000]) {
    if (wait) await sleep(wait);
    try {
      const text = await httpText(API, JSON.stringify({ query }));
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
  query: string,
  field: string,
  mode: GameMode,
  pageSize: number,
  onProgress?: (n: number) => void,
): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const data = await gql<Record<string, T[]>>(withArgs(query, mode, pageSize, offset));
    const page = (data[field] ?? []).filter(Boolean);
    out.push(...page);
    onProgress?.(out.length);
    if (page.length < pageSize) return out;
  }
}

async function fetchMaps(mode: GameMode): Promise<GameMap[]> {
  const maps = await paged<GameMap>(MAPS_QUERY, 'maps', mode, 4);
  try {
    const extras = await paged<Pick<GameMap, 'id' | 'locks' | 'lootContainers'>>(MAP_EXTRAS_QUERY, 'maps', mode, 2);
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

export interface LoadResult {
  data: GameData;
  savedAt: number;
  stale: boolean;
}

export async function loadGameData(mode: GameMode, force = false, onProgress?: (msg: string) => void): Promise<LoadResult> {
  // Sequential on purpose: fewer parallel cache misses on tarkov.dev's side.
  const maps = await cached<GameMap[]>(`maps:${mode}`, SIX_HOURS, () => {
    onProgress?.('maps');
    return fetchMaps(mode);
  }, force);
  const tasks = await cached<Task[]>(`tasks:${mode}`, SIX_HOURS, () =>
    paged<Task>(TASKS_QUERY, 'tasks', mode, 60, (n) => onProgress?.(`quests (${n})`)),
  force);
  return {
    data: { maps: maps.value, tasks: tasks.value },
    savedAt: Math.min(maps.savedAt, tasks.savedAt),
    stale: maps.stale || tasks.stale,
  };
}

// ---- map rendering config (maps.json from the tarkov.dev site) ----

export interface MapLayerConfig {
  name: string;
  svgLayer?: string;
  tilePath?: string;
  show?: boolean;
  extents?: { height: [number, number]; bounds?: [[number, number], [number, number], string][] }[];
}

export interface MapViewConfig {
  key: string;
  projection: string;
  altMaps?: string[];
  svgPath?: string;
  svgLayer?: string;
  tilePath?: string;
  tileSize?: number;
  minZoom?: number;
  maxZoom?: number;
  transform?: [number, number, number, number];
  coordinateRotation?: number;
  bounds?: [[number, number], [number, number]];
  heightRange?: [number, number];
  layers?: MapLayerConfig[];
  labels?: { position: [number, number]; text: string; rotation?: number; size?: number }[];
  author?: string;
  authorLink?: string;
}

interface MapConfigGroup {
  normalizedName: string;
  maps: MapViewConfig[];
}

export async function loadMapConfigs(force = false): Promise<MapConfigGroup[]> {
  const res = await cached<MapConfigGroup[]>('mapconfig', ONE_DAY, async () => {
    return JSON.parse(await httpText(MAP_CONFIG_URL)) as MapConfigGroup[];
  }, force);
  return res.value;
}

/** Find the interactive map config for an API map (normalizedName may be an alt like "night-factory"). */
export function findMapConfig(groups: MapConfigGroup[], normalizedName: string): MapViewConfig | undefined {
  for (const g of groups) {
    for (const m of g.maps) {
      if (m.projection !== 'interactive') continue;
      if (m.key === normalizedName || g.normalizedName === normalizedName || m.altMaps?.includes(normalizedName)) {
        return m;
      }
    }
  }
  return undefined;
}

export async function loadSvg(url: string): Promise<string> {
  const res = await cached<string>(`svg:${url}`, ONE_DAY * 7, async () => {
    return await httpText(url);
  });
  return res.value;
}

// ---- loose loot (Raid Planner cart markers) ----

/** Per map id: spawn points, each with the item ids that can appear there. */
export type LooseLoot = Record<string, { items: string[]; pos: Pos }[]>;

export async function loadLooseLoot(mode: GameMode): Promise<LooseLoot> {
  const res = await cached<LooseLoot>(`loose:${mode}`, ONE_DAY, async () => {
    type Raw = { id: string; lootLoose: { items: { id: string }[] | null; position: Pos | null }[] | null };
    const maps = await paged<Raw>(LOOSE_LOOT_QUERY, 'maps', mode, 1);
    const out: LooseLoot = {};
    for (const m of maps) {
      // Keep only what we need: the raw response repeats full objects.
      out[m.id] = (m.lootLoose ?? [])
        .filter((l) => l.position && l.items?.length)
        .map((l) => ({ items: l.items!.map((i) => i.id), pos: l.position! }));
    }
    return out;
  });
  return res.value;
}
