// Fetching logic shared by the app and scripts/fetch-snapshot.ts.
// Takes the HTTP function as a parameter so it runs in the webview (through
// Rust) and in plain Node (CI snapshot job) alike. Keep imports .ts-suffixed
// and type-only so Node can run it with --experimental-strip-types.
//
// Source: tarkov.dev's static JSON API (https://json.tarkov.dev/endpoints),
// the same data their website runs on. We used their GraphQL API first, but it
// has had multi-day outages ("GraphQL server unavailable"), while the JSON
// files kept working.
//
// JSON format notes:
// - Collections are objects keyed by id; references are plain id strings.
// - Text fields hold translation keys; English text lives in separate
//   `<endpoint>_en` files: {"data": {"<key>": "<text>"}}.
// - PVP is /regular/..., PVE is /pve/... with the same schema.
// We resolve all of that here into the shapes in types.ts.

import type { Boss, Rewards, Extract, GameMap, GameMode, HideoutLevel, HideoutStation, ItemRef, Lock, LootContainerPos, MapRef, Mob, Objective, Pos, Spawn, Task, Transit, Zone } from './types.ts';

export type HttpText = (url: string, body?: string) => Promise<string>;

export const JSON_BASE = 'https://json.tarkov.dev';
// Map rendering config (SVG paths, coordinate transforms, floors) lives in the
// tarkov.dev website repo, not in the data API.
export const MAP_CONFIG_URL =
  'https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const transient = (msg: string) => /HTTP (408|425|429|5\d\d)|timed? ?out|timeout|connect/i.test(msg);

async function getJson<T>(http: HttpText, path: string): Promise<T> {
  let lastErr: unknown;
  for (const wait of [0, 2000, 6000]) {
    if (wait) await sleep(wait);
    try {
      return JSON.parse(await http(`${JSON_BASE}${path}`)) as T;
    } catch (e) {
      lastErr = e;
      if (!transient(e instanceof Error ? e.message : String(e))) break;
    }
  }
  throw lastErr;
}

type Dict = Record<string, string>;
type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

interface Ctx {
  tasksEn: Dict;
  /** Objective texts in the interface language (falls back to English). */
  tasksLoc: Dict;
  mapsEn: Dict;
  itemsEn: Dict;
  tradersEn: Dict;
  maps: Record<string, Raw>;
  traders: Record<string, Raw>;
  questItems: Record<string, Raw>;
  achievements: Record<string, Raw>;
  /** Hideout station id -> name. */
  stations: Record<string, string>;
}

const tr = (d: Dict, key: unknown): string => (typeof key === 'string' ? (d[key] ?? key) : '');
const asArray = <T>(v: Record<string, T> | T[] | null | undefined): T[] => (Array.isArray(v) ? v : Object.values(v ?? {}));

function mapRef(c: Ctx, id: unknown): MapRef | null {
  if (typeof id !== 'string') return null;
  const m = c.maps[id];
  return { id, name: m ? tr(c.mapsEn, m.name) : id, normalizedName: m?.normalizedName ?? id };
}

function itemRef(c: Ctx, id: unknown): ItemRef | null {
  if (typeof id !== 'string') return null;
  const q = c.questItems[id];
  if (q) {
    return { id, name: tr(c.tasksLoc, q.name), shortName: tr(c.tasksLoc, q.shortName), iconLink: q.iconLink };
  }
  return {
    id,
    name: c.itemsEn[`${id} Name`] ?? id,
    shortName: c.itemsEn[`${id} ShortName`],
    iconLink: `https://assets.tarkov.dev/${id}-icon.webp`,
  };
}

const items = (c: Ctx, ids: unknown): ItemRef[] =>
  (Array.isArray(ids) ? ids : []).map((id) => itemRef(c, id)).filter((x): x is ItemRef => !!x);

function zones(c: Ctx, raw: unknown): Zone[] {
  return (Array.isArray(raw) ? raw : []).map((z: Raw) => ({
    id: z.id,
    map: mapRef(c, z.map),
    position: z.position ?? null,
    outline: z.outline ?? null,
    top: z.top ?? null,
    bottom: z.bottom ?? null,
  }));
}

const TYPENAME: Record<string, string> = {
  giveItem: 'TaskObjectiveItem',
  findItem: 'TaskObjectiveItem',
  plantItem: 'TaskObjectiveItem',
  sellItem: 'TaskObjectiveItem',
  findQuestItem: 'TaskObjectiveQuestItem',
  giveQuestItem: 'TaskObjectiveQuestItem',
  plantQuestItem: 'TaskObjectiveQuestItem',
  mark: 'TaskObjectiveMark',
  shoot: 'TaskObjectiveShoot',
  extract: 'TaskObjectiveExtract',
  useItem: 'TaskObjectiveUseItem',
  playerLevel: 'TaskObjectivePlayerLevel',
};

function objective(c: Ctx, o: Raw): Objective {
  const keys = Array.isArray(o.requiredKeys)
    ? o.requiredKeys.map((alt: unknown) => items(c, Array.isArray(alt) ? alt : [alt]))
    : undefined;
  return {
    __typename: TYPENAME[o.type] ?? 'TaskObjectiveBasic',
    id: o.id,
    type: o.type,
    description: tr(c.tasksLoc, o.description),
    optional: !!o.optional,
    maps: (o.maps ?? []).map((m: string) => mapRef(c, m)).filter(Boolean),
    zones: zones(c, o.zones),
    requiredKeys: keys,
    items: o.items ? items(c, o.items) : undefined,
    count: o.count,
    foundInRaid: o.foundInRaid,
    questItem: itemRef(c, o.questItem) ?? undefined,
    possibleLocations: Array.isArray(o.possibleLocations)
      ? o.possibleLocations.map((l: Raw) => ({ map: mapRef(c, l.map), positions: l.positions ?? [] }))
      : null,
    markerItem: itemRef(c, o.markerItem) ?? undefined,
    targetNames: Array.isArray(o.targetNames) ? o.targetNames.map((t: string) => tr(c.tasksLoc, t)) : undefined,
    zoneNames: o.zoneNames,
    exitName: o.exitName ? tr(c.tasksLoc, o.exitName) : null,
    useAny: o.useAny ? items(c, o.useAny) : undefined,
    playerLevel: o.playerLevel,
  };
}

const traderName = (c: Ctx, id: unknown) =>
  typeof id === 'string' ? (c.tradersEn[`${id} Nickname`] ?? c.traders[id]?.normalizedName ?? id) : '?';

function rewards(c: Ctx, r: Raw | null | undefined): Rewards | undefined {
  if (!r) return undefined;
  const arr = (v: unknown): Raw[] => (Array.isArray(v) ? v : []);
  const out: Rewards = {
    items: arr(r.items)
      .map((i) => ({ item: itemRef(c, i.item)!, count: i.count ?? 1 }))
      .filter((i) => i.item),
    traderStanding: arr(r.traderStanding).map((s) => ({ trader: traderName(c, s.trader), standing: s.standing ?? 0 })),
    offerUnlock: arr(r.offerUnlock)
      .map((o) => ({ trader: traderName(c, o.trader), level: o.level ?? 1, item: itemRef(c, o.item)! }))
      .filter((o) => o.item),
    craftUnlock: arr(r.craftUnlock)
      .map((o) => ({ station: c.stations[o.station] ?? 'Hideout', level: o.level ?? 1, item: itemRef(c, o.item)!, count: o.count ?? 1 }))
      .filter((o) => o.item),
    skillLevelReward: arr(r.skillLevelReward).map((s) => ({ skill: String(s.skill ?? '?'), level: s.level ?? 0 })),
    traderUnlock: arr(r.traderUnlock).map((id) => traderName(c, typeof id === 'string' ? id : (id as Raw)?.id)),
    other: [
      ...arr(r.achievement).map((a) => {
        const id = typeof a === 'string' ? a : (a as Raw)?.id;
        const name = c.achievements[id]?.name;
        return `Achievement${name ? `: ${tr(c.tasksEn, name)}` : ''}`;
      }),
      ...arr(r.customization).map((x) => {
        const name = c.tasksEn[x.name] ?? c.itemsEn[x.name];
        return name ? `Customization: ${name}` : 'Customization unlock';
      }),
    ],
  };
  const empty = Object.values(out).every((v) => !v.length);
  return empty ? undefined : out;
}

function task(c: Ctx, t: Raw, names: Map<string, string>): Task {
  const trader = c.traders[t.trader];
  return {
    id: t.id,
    name: tr(c.tasksEn, t.name),
    normalizedName: t.normalizedName,
    trader: {
      id: t.trader,
      name: c.tradersEn[`${t.trader} Nickname`] ?? trader?.normalizedName ?? '?',
      normalizedName: trader?.normalizedName ?? '',
      imageLink: trader?.imageLink,
    },
    map: mapRef(c, t.map),
    experience: t.experience ?? 0,
    wikiLink: t.wikiLink ?? null,
    taskImageLink: t.taskImageLink ?? null,
    minPlayerLevel: t.minPlayerLevel ?? null,
    kappaRequired: t.kappaRequired ?? null,
    lightkeeperRequired: t.lightkeeperRequired ?? null,
    factionName: t.factionName ?? null,
    taskRequirements: (t.taskRequirements ?? []).map((r: Raw) => ({
      task: r.task ? { id: r.task, name: names.get(r.task) ?? r.task } : null,
      status: r.status ?? [],
    })),
    objectives: (t.objectives ?? []).map((o: Raw) => objective(c, o)),
    traderLevels: (Array.isArray(t.traderRequirements) ? t.traderRequirements : [])
      .filter((r: Raw) => r.requirementType === 'level' && typeof r.value === 'number')
      .map((r: Raw) => ({ trader: traderName(c, r.trader), level: r.value })),
    startRewards: rewards(c, t.startRewards),
    finishRewards: rewards(c, t.finishRewards),
    restartable: !!t.restartable,
    neededKeys: Array.isArray(t.neededKeys)
      ? t.neededKeys.map((k: Raw) => ({ keys: items(c, k.keys), map: mapRef(c, k.map) }))
      : [],
  };
}

function gameMap(c: Ctx, m: Raw, mobs: Record<string, Raw>, containers: Record<string, Raw>, guns: Record<string, Raw> = {}): GameMap {
  const pos = (p: unknown) => (p ?? null) as Pos | null;
  return {
    id: m.id,
    name: tr(c.mapsEn, m.name),
    normalizedName: m.normalizedName,
    nameId: typeof m.nameId === 'string' ? m.nameId : undefined,
    description: m.description ? tr(c.mapsEn, m.description) : null,
    wiki: m.wiki ?? null,
    raidDuration: m.raidDuration ?? null,
    players: m.players ?? null,
    enemies: m.enemies ?? null,
    bosses: (m.bosses ?? []).map((b: Raw): Boss => {
      const mob = mobs[b.mob];
      return {
        boss: { id: b.mob, name: mob ? tr(c.mapsEn, mob.name) : b.mob, normalizedName: mob?.normalizedName ?? b.mob, imagePortraitLink: mob?.imagePortraitLink },
        spawnChance: b.spawnChance ?? 0,
        spawnLocations: (b.spawnLocations ?? []).map((l: Raw) => ({ spawnKey: l.spawnKey, name: l.name, chance: l.chance })),
        escorts: (Array.isArray(b.escorts) ? b.escorts : []).map((e: Raw) => ({
          id: e.mob,
          name: mobs[e.mob] ? tr(c.mapsEn, mobs[e.mob].name) : e.mob,
          counts: (Array.isArray(e.amount) ? e.amount : []).map((a: Raw) => a.count).filter((n: unknown) => typeof n === 'number'),
        })),
      };
    }),
    spawns: (m.spawns ?? []) as Spawn[],
    extracts: (m.extracts ?? []).map((e: Raw): Extract => ({
      id: e.id,
      name: tr(c.mapsEn, e.name),
      faction: e.faction ?? null,
      position: pos(e.position),
      outline: e.outline ?? null,
      top: e.top ?? null,
      bottom: e.bottom ?? null,
    })),
    transits: (m.transits ?? []).map((t: Raw): Transit => ({
      id: t.id,
      description: t.description ? tr(c.mapsEn, t.description) : null,
      conditions: t.conditions ? tr(c.mapsEn, t.conditions) : null,
      map: mapRef(c, t.map),
      position: pos(t.position),
    })),
    locks: (m.locks ?? []).map((l: Raw): Lock => ({
      lockType: l.lockType ?? null,
      needsPower: l.needsPower ?? null,
      key: itemRef(c, l.key),
      position: pos(l.position),
    })),
    btrStops: (Array.isArray(m.btrStops) ? m.btrStops : [])
      .filter((b: Raw) => typeof b.x === 'number')
      .map((b: Raw) => ({ name: tr(c.mapsEn, b.name), position: { x: b.x, y: b.y ?? 0, z: b.z } })),
    hazards: (Array.isArray(m.hazards) ? m.hazards : [])
      .filter((h: Raw) => h?.position)
      .map((h: Raw) => ({ name: tr(c.mapsEn, h.name) || h.hazardType || 'Hazard', type: h.hazardType ?? '', position: h.position, outline: Array.isArray(h.outline) && h.outline.length ? h.outline : null })),
    switches: (Array.isArray(m.switches) ? m.switches : [])
      .filter((w: Raw) => w?.position)
      .map((w: Raw) => ({ name: tr(c.mapsEn, w.name) || 'Switch', position: w.position })),
    stationary: (Array.isArray(m.stationaryWeapons) ? m.stationaryWeapons : [])
      .filter((w: Raw) => w?.position)
      .map((w: Raw) => {
        const def = guns[w.stationaryWeapon];
        return { name: (def ? tr(c.mapsEn, def.name) || tr(c.itemsEn, def.name) : '') || 'Stationary weapon', position: w.position };
      }),
    lootContainers: (m.lootContainers ?? []).map((lc: Raw): LootContainerPos => {
      const def = containers[lc.lootContainer];
      return {
        lootContainer: def ? { id: def.id, name: tr(c.mapsEn, def.name), normalizedName: def.normalizedName } : null,
        position: pos(lc.position),
      };
    }),
  };
}

export interface ModeData {
  maps: GameMap[];
  tasks: Task[];
  mobs?: Record<string, Mob>;
  hideout?: HideoutStation[];
}

/** Everything the app needs for one game mode. */
export async function fetchModeData(http: HttpText, mode: GameMode, onProgress?: (msg: string) => void, lang = 'en'): Promise<ModeData> {
  const get = <T>(file: string) => getJson<T>(http, `/${mode}/${file}`);
  onProgress?.('maps');
  const [mapsRaw, mapsEn] = await Promise.all([get<Raw>('maps'), get<{ data: Dict }>('maps_en')]);
  onProgress?.('quests');
  const [tasksRaw, tasksEn, tasksLang] = await Promise.all([
    get<Raw>('tasks'),
    get<{ data: Dict }>('tasks_en'),
    lang !== 'en' ? get<{ data: Dict }>(`tasks_${lang}`).catch(() => ({ data: {} })) : Promise.resolve({ data: {} }),
  ]);
  onProgress?.('traders and item names');
  const [tradersRaw, tradersEn, itemsEn, hideoutRaw, hideoutEn] = await Promise.all([
    get<Raw>('traders'),
    get<{ data: Dict }>('traders_en'),
    get<{ data: Dict }>('items_en'),
    // Only for station names in craft-unlock rewards; a failure isn't fatal.
    get<Raw>('hideout').catch(() => ({ data: {} })),
    get<{ data: Dict }>('hideout_en').catch(() => ({ data: {} })),
  ]);
  const hideoutDict: Record<string, Raw> = hideoutRaw.data?.hideoutStations ?? hideoutRaw.data ?? {};
  const stations: Record<string, string> = {};
  for (const st of asArray<Raw>(hideoutDict)) if (st?.id) stations[st.id] = tr(hideoutEn.data ?? {}, st.name);

  const c: Ctx = {
    tasksEn: tasksEn.data ?? {},
    tasksLoc: { ...(tasksEn.data ?? {}), ...(tasksLang.data ?? {}) },
    mapsEn: mapsEn.data ?? {},
    itemsEn: itemsEn.data ?? {},
    tradersEn: tradersEn.data ?? {},
    maps: mapsRaw.data?.maps ?? {},
    // traders: data is {id: trader} directly, or under data.traders.
    traders: tradersRaw.data?.traders ?? tradersRaw.data ?? {},
    questItems: tasksRaw.data?.questItems ?? {},
    achievements: tasksRaw.data?.achievements ?? {},
    stations,
  };

  const rawTasks = asArray<Raw>(tasksRaw.data?.tasks);
  const names = new Map(rawTasks.map((t) => [t.id as string, tr(c.tasksEn, t.name)]));
  const tasks = rawTasks.map((t) => task(c, t, names));
  const maps = asArray<Raw>(c.maps).map((m) => gameMap(c, m, mapsRaw.data?.mobs ?? {}, mapsRaw.data?.lootContainers ?? {}, mapsRaw.data?.stationaryWeapons ?? {}));
  if (!tasks.length || !maps.length) throw new Error(`tarkov.dev returned no ${tasks.length ? 'maps' : 'quests'} for ${mode}`);
  const mobs: Record<string, Mob> = {};
  for (const [id, m] of Object.entries((mapsRaw.data?.mobs ?? {}) as Record<string, Raw>)) {
    const hp = (Array.isArray(m.health) ? m.health : []).reduce((n: number, h: Raw) => n + (typeof h.max === 'number' ? h.max : 0), 0);
    mobs[id] = {
      id,
      name: tr(c.mapsEn, m.name),
      normalizedName: m.normalizedName ?? id,
      portrait: m.imagePortraitLink ?? undefined,
      poster: m.imagePosterLink ?? undefined,
      health: hp || undefined,
    };
  }
  return { maps, tasks, mobs, hideout: hideoutStations(c, hideoutDict, hideoutEn.data ?? {}) };
}

function hideoutStations(c: Ctx, dict: Record<string, Raw>, en: Dict): HideoutStation[] {
  const isFir = (a: unknown) =>
    Array.isArray(a) ? a.some((x: Raw) => x?.name === 'foundInRaid' && (x.value === true || x.value === 'true')) : !!(a as Raw)?.foundInRaid;
  return asArray<Raw>(dict)
    .filter((st) => st?.id && Array.isArray(st.levels))
    .map((st) => ({
      id: st.id,
      name: tr(en, st.name) || st.normalizedName || st.id,
      normalizedName: st.normalizedName ?? st.id,
      image: typeof st.imageLink === 'string' ? st.imageLink : undefined,
      levels: st.levels
        .map((l: Raw): HideoutLevel => ({
          level: num(l.level) ?? 0,
          items: (Array.isArray(l.itemRequirements) ? l.itemRequirements : [])
            .map((r: Raw) => ({ item: itemRef(c, idOf(r.item)), count: num(r.count) ?? num(r.quantity) ?? 1, fir: isFir(r.attributes) }))
            .filter((r: { item: ItemRef | null }) => r.item) as HideoutLevel['items'],
          stations: (Array.isArray(l.stationLevelRequirements) ? l.stationLevelRequirements : []).map((r: Raw) => ({ id: idOf(r.station) ?? '', level: num(r.level) ?? 1 })),
          traders: (Array.isArray(l.traderRequirements) ? l.traderRequirements : []).map((r: Raw) => ({
            name: traderName(c, idOf(r.trader)),
            level: num(r.value) ?? num(r.level) ?? 1,
          })),
          skills: (Array.isArray(l.skillRequirements) ? l.skillRequirements : []).map((r: Raw) => ({ name: tr(en, r.name) || tr(c.itemsEn, r.name) || r.skill?.name || r.name || '?', level: num(r.level) ?? 1 })),
          time: num(l.constructionTime) ?? 0,
        }))
        .sort((a: HideoutLevel, b: HideoutLevel) => a.level - b.level),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Per map id: loose loot spawn points, each with the item ids that can appear there. */
export type LooseLoot = Record<string, { items: string[]; pos: Pos }[]>;

/**
 * Loose loot spawns (Raid Planner cart markers). They ride along in the maps
 * file, but are big, so the main load drops them and this fetches them only
 * when asked, keeping just item ids and positions.
 */
export async function fetchLooseLoot(http: HttpText, mode: GameMode): Promise<LooseLoot> {
  const raw = await getJson<Raw>(http, `/${mode}/maps`);
  const out: LooseLoot = {};
  for (const m of asArray<Raw>(raw.data?.maps)) {
    const spots = Array.isArray(m.lootLoose) ? m.lootLoose : [];
    out[m.id] = spots
      .map((l: Raw) => ({
        items: (Array.isArray(l.items) ? l.items : []).map((i: unknown) => (typeof i === 'string' ? i : (i as Raw)?.id)).filter(Boolean),
        pos: l.position as Pos,
      }))
      .filter((l: { items: string[]; pos: Pos | undefined }) => l.pos && l.items.length);
  }
  return out;
}

// ---- items, prices and the in-game category tree (Loot page) ----

export interface LootCategory {
  id: string;
  name: string;
  parent: string | null;
}

export interface TraderOffer {
  trader: string;
  priceRUB: number;
  /** Buying from a trader: loyalty level needed. */
  level?: number;
}

export interface LootItem {
  id: string;
  name: string;
  shortName: string;
  width: number;
  height: number;
  basePrice: number;
  /** Flea average over 24 h, and the lowest offer right now (RUB). */
  avg24h: number | null;
  lastLow: number | null;
  /** In-game handbook categories (the tree), most specific first. */
  categories: string[];
  sellTo: TraderOffer[];
  buyFrom: TraderOffer[];
  noFlea: boolean;
  /** EFT wiki page title. */
  wiki: string;
}

export interface LootData {
  items: LootItem[];
  categories: LootCategory[];
  fleaMinLevel: number | null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const idOf = (v: unknown): string | null => (typeof v === 'string' ? v : typeof (v as Raw)?.id === 'string' ? (v as Raw).id : null);

/** Drops the game's "[!]" (new) marker; a missing translation shows as its raw id. */
const categoryName = (name: string, normalized: unknown) => {
  const n = (name ?? '').replace(/\s*\[!\]\s*$/, '').trim();
  if (n && !/^[0-9a-f]{24}( Name)?$/i.test(n)) return n;
  return typeof normalized === 'string' && normalized && !/^[0-9a-f]{24}$/i.test(normalized)
    ? normalized.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())
    : 'Uncategorized';
};

const wikiTitle = (link: unknown) => {
  if (typeof link !== 'string' || !link.includes('/wiki/')) return '';
  try {
    return decodeURIComponent(link.split('/wiki/')[1]).replace(/_/g, ' ');
  } catch {
    return '';
  }
};

/** The big items file, trimmed to what the Loot page shows. Fetched only when the Loot page opens. */
export async function fetchItems(http: HttpText, mode: GameMode): Promise<LootData> {
  const [raw, en, tradersRaw, tradersEn] = await Promise.all([
    getJson<Raw>(http, `/${mode}/items`),
    getJson<{ data: Dict }>(http, `/${mode}/items_en`),
    getJson<Raw>(http, `/${mode}/traders`),
    getJson<{ data: Dict }>(http, `/${mode}/traders_en`),
  ]);
  const d = raw.data ?? {};
  const itemsEn = en.data ?? {};
  const traders: Record<string, Raw> = tradersRaw.data?.traders ?? tradersRaw.data ?? {};
  const tEn = tradersEn.data ?? {};
  const traderName = (id: unknown) => (typeof id === 'string' ? (tEn[`${id} Nickname`] ?? tr(tEn, traders[id]?.name) ?? id) : '?');

  const categories: LootCategory[] = asArray<Raw>(d.handbookCategories).map((c) => ({
    id: c.id,
    name: categoryName(tr(itemsEn, c.name), c.normalizedName),
    parent: idOf(c.parent),
  }));
  // Some exports list children instead of parents.
  const byId = new Map(categories.map((c) => [c.id, c]));
  for (const c of asArray<Raw>(d.handbookCategories)) {
    for (const ch of Array.isArray(c.children) ? c.children : []) {
      const k = byId.get(idOf(ch) ?? '');
      if (k && !k.parent) k.parent = c.id;
    }
  }

  const items: LootItem[] = asArray<Raw>(d.items)
    .filter((it) => it?.id && !(Array.isArray(it.types) && it.types.includes('preset')))
    .map((it) => ({
      id: it.id,
      name: tr(itemsEn, it.name) || itemsEn[`${it.id} Name`] || it.id,
      shortName: tr(itemsEn, it.shortName) || itemsEn[`${it.id} ShortName`] || '',
      width: num(it.width) ?? 1,
      height: num(it.height) ?? 1,
      basePrice: num(it.basePrice) ?? 0,
      avg24h: num(it.avg24hPrice),
      lastLow: num(it.lastLowPrice),
      categories: (Array.isArray(it.handbookCategories) ? it.handbookCategories : []).map(idOf).filter((x: string | null): x is string => !!x),
      sellTo: (Array.isArray(it.sellToTrader) ? it.sellToTrader : [])
        .map((o: Raw) => ({ trader: traderName(o.trader), priceRUB: num(o.priceRUB) ?? num(o.price) ?? 0 }))
        .filter((o: TraderOffer) => o.priceRUB > 0),
      buyFrom: (Array.isArray(it.buyFromTrader) ? it.buyFromTrader : [])
        .map((o: Raw) => ({ trader: traderName(o.trader), priceRUB: num(o.priceRUB) ?? num(o.price) ?? 0, level: num(o.minTraderLevel) ?? undefined }))
        .filter((o: TraderOffer) => o.priceRUB > 0),
      noFlea: Array.isArray(it.types) && it.types.includes('noFlea'),
      wiki: wikiTitle(it.wikiLink),
    }));
  if (!items.length) throw new Error(`tarkov.dev returned no items for ${mode}`);
  return { items, categories, fleaMinLevel: num(d.fleaMarket?.minPlayerLevel) };
}
