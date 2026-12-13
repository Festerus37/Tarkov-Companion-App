import { applyQuestFixes } from './questFixes';
import { cached } from './cache';
import { applyMapFixes } from '../map/fixes';
import { httpText } from './http';
import { dataLang } from '../i18n/index.svelte';
import { fetchItems, fetchLooseLoot, fetchModeData, MAP_CONFIG_URL, type LootData, type LooseLoot, type ModeData } from './fetchers';
import type { GameData, GameMap, GameMode, Task } from './types';

export type { LooseLoot, LootData };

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
  mobs?: GameData['mobs'];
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
  const lang = dataLang();
  const res = await cached<ModeData>(`data7:${mode}:${lang}`, SIX_HOURS, () => fetchModeData(httpText, mode, onProgress, lang), force);
  return { data: res.value, savedAt: res.savedAt, stale: res.stale };
}

/**
 * Order of preference: fresh local cache -> tarkov.dev -> stale local cache ->
 * snapshot bundled in the installer. Only fails if all of those are missing.
 */
export async function loadGameData(mode: GameMode, force = false, onProgress?: (msg: string) => void): Promise<LoadResult> {
  const res = await loadGameDataRaw(mode, force, onProgress);
  return { ...res, data: applyQuestFixes(res.data) };
}

async function loadGameDataRaw(mode: GameMode, force: boolean, onProgress?: (msg: string) => void): Promise<LoadResult> {
  try {
    return await loadLive(mode, force, onProgress);
  } catch (err) {
    const snap = await loadSnapshot<Snapshot>(`${mode}.json`);
    if (!snap?.tasks?.length) throw err;
    console.warn('tarkov.dev unreachable, using bundled snapshot', err);
    return { data: { maps: snap.maps, tasks: snap.tasks, mobs: snap.mobs }, savedAt: snap.generatedAt, stale: true };
  }
}

// ---- map rendering config (maps.json from the tarkov.dev site) ----

export interface MapLayerConfig {
  name: string;
  svgLayer?: string;
  tilePath?: string;
  /** Local fix: several tile sets drawn together for one floor (see map/fixes.ts). */
  tilePaths?: string[];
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
  /** Where the SVG artwork sits, when it differs from bounds (Reserve). */
  svgBounds?: [[number, number], [number, number]];
  heightRange?: [number, number];
  layers?: MapLayerConfig[];
  labels?: { position: [number, number]; text: string; rotation?: number; size?: number }[];
  author?: string;
  authorLink?: string;
  /** Local fixes (map/fixes.ts): name for the base level, and hide it when a floor is picked. */
  groundLabel?: string;
  hideBaseOnFloor?: boolean;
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
        return applyMapFixes(m);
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

// ---- items and prices (Loot page) ----

/** tarkov.dev refreshes flea prices every few minutes. */
const PRICE_MAX_AGE = 15 * 60_000;

export async function loadItems(mode: GameMode, force = false): Promise<{ data: LootData; savedAt: number }> {
  const res = await cached<LootData>(`items3:${mode}`, PRICE_MAX_AGE, () => fetchItems(httpText, mode), force);
  return { data: res.value, savedAt: res.savedAt };
}
