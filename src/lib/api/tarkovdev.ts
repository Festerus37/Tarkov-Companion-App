import { cached } from './cache';
import { MAPS_QUERY, TASKS_QUERY } from './queries';
import type { GameData, GameMap, GameMode, Task } from './types';

const API = 'https://api.tarkov.dev/graphql';
// Map rendering config (SVG paths, coordinate transforms, floors) lives in the
// tarkov.dev website repo, not in the API.
const MAP_CONFIG_URL =
  'https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json';

const SIX_HOURS = 6 * 60 * 60 * 1000;
const ONE_DAY = 24 * 60 * 60 * 1000;

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`tarkov.dev API returned HTTP ${res.status}`);
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
  // tarkov.dev often returns partial data with a few errors (e.g. one broken
  // objective). Keep the data when we have it and only log the errors.
  if (body.errors?.length) console.warn('tarkov.dev GraphQL errors', body.errors);
  if (!body.data) throw new Error(body.errors?.[0]?.message ?? 'Empty response from tarkov.dev');
  return body.data;
}

export interface LoadResult {
  data: GameData;
  savedAt: number;
  stale: boolean;
}

export async function loadGameData(mode: GameMode, force = false): Promise<LoadResult> {
  const [maps, tasks] = await Promise.all([
    cached<GameMap[]>(`maps:${mode}`, SIX_HOURS, async () =>
      (await gql<{ maps: GameMap[] }>(MAPS_QUERY, { gameMode: mode })).maps.filter(Boolean),
    force),
    cached<Task[]>(`tasks:${mode}`, SIX_HOURS, async () =>
      (await gql<{ tasks: Task[] }>(TASKS_QUERY, { gameMode: mode })).tasks.filter(Boolean),
    force),
  ]);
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
    const r = await fetch(MAP_CONFIG_URL);
    if (!r.ok) throw new Error(`Map config download failed: HTTP ${r.status}`);
    return (await r.json()) as MapConfigGroup[];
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
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Map image download failed: HTTP ${r.status}`);
    return await r.text();
  });
  return res.value;
}
