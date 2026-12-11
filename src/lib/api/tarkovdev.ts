import { cached } from './cache';
import { httpText } from './http';
import { fetchLooseLoot, fetchMaps, fetchTasks, MAP_CONFIG_URL, type LooseLoot } from './fetchers';
import type { GameData, GameMap, GameMode, Task } from './types';

export type { LooseLoot };

const SIX_HOURS = 6 * 60 * 60 * 1000;
const ONE_DAY = 24 * 60 * 60 * 1000;

export interface LoadResult {
  data: GameData;
  savedAt: number;
  stale: boolean;
}

export interface Snapshot {
  generatedAt: number;
  mode: GameMode;
  maps: GameMap[];
  tasks: Task[];
}

/** Data bundled into the installer at build time (scripts/fetch-snapshot.ts). */
async function loadSnapshot<T>(file: string): Promise<T | null> {
  try {
    const res = await fetch(`/snapshot/${file}`);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function loadLive(mode: GameMode, force: boolean, onProgress?: (msg: string) => void): Promise<LoadResult> {
  // Sequential on purpose: fewer parallel cache misses on tarkov.dev's side.
  const maps = await cached<GameMap[]>(`maps:${mode}`, SIX_HOURS, () => {
    onProgress?.('maps');
    return fetchMaps(httpText, mode);
  }, force);
  const tasks = await cached<Task[]>(`tasks:${mode}`, SIX_HOURS, () =>
    fetchTasks(httpText, mode, (n) => onProgress?.(`quests (${n})`)),
  force);
  return {
    data: { maps: maps.value, tasks: tasks.value },
    savedAt: Math.min(maps.savedAt, tasks.savedAt),
    stale: maps.stale || tasks.stale,
  };
}

/**
 * Order of preference: fresh local cache -> tarkov.dev -> stale local cache ->
 * snapshot bundled in the installer. Only fails if all of those are missing.
 */
export async function loadGameData(mode: GameMode, force = false, onProgress?: (msg: string) => void): Promise<LoadResult> {
  try {
    return await loadLive(mode, force, onProgress);
  } catch (err) {
    const snap = await loadSnapshot<Snapshot>(`${mode}.json`);
    if (!snap?.tasks?.length) throw err;
    console.warn('tarkov.dev unreachable, using bundled snapshot', err);
    return { data: { maps: snap.maps, tasks: snap.tasks }, savedAt: snap.generatedAt, stale: true };
  }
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
  try {
    const res = await cached<MapConfigGroup[]>('mapconfig', ONE_DAY, async () => {
      return JSON.parse(await httpText(MAP_CONFIG_URL)) as MapConfigGroup[];
    }, force);
    return res.value;
  } catch (err) {
    const snap = await loadSnapshot<MapConfigGroup[]>('mapconfig.json');
    if (!snap) throw err;
    return snap;
  }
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

export async function loadLooseLoot(mode: GameMode): Promise<LooseLoot> {
  const res = await cached<LooseLoot>(`loose:${mode}`, ONE_DAY, () => fetchLooseLoot(httpText, mode));
  return res.value;
}
