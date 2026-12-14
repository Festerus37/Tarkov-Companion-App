// App-side shapes of tarkov.dev data (originally the GraphQL shapes; the JSON
// API is converted into these in fetchers.ts).

export type GameMode = 'regular' | 'pve';

export interface Pos {
  x: number;
  y: number;
  z: number;
}

export interface MapRef {
  id: string;
  name?: string;
  normalizedName: string;
}

export interface ItemRef {
  id: string;
  name: string;
  shortName?: string;
  iconLink?: string;
}

export interface Zone {
  id: string;
  map: MapRef | null;
  position: Pos | null;
  outline: Pos[] | null;
  top: number | null;
  bottom: number | null;
}

export interface Objective {
  __typename: string;
  id: string;
  type: string;
  description: string;
  optional: boolean;
  maps: MapRef[];
  zones?: Zone[] | null;
  requiredKeys?: (ItemRef[] | null)[] | null;
  // TaskObjectiveItem
  items?: ItemRef[];
  count?: number;
  foundInRaid?: boolean;
  // TaskObjectiveQuestItem
  questItem?: ItemRef;
  possibleLocations?: { map: MapRef | null; positions: Pos[] | null }[] | null;
  // TaskObjectiveMark
  markerItem?: ItemRef;
  // TaskObjectiveShoot
  targetNames?: string[];
  zoneNames?: string[];
  // TaskObjectiveExtract
  exitName?: string | null;
  // TaskObjectiveUseItem
  useAny?: ItemRef[];
  // TaskObjectivePlayerLevel
  playerLevel?: number;
}

export interface Task {
  id: string;
  name: string;
  normalizedName: string;
  trader: { id: string; name: string; normalizedName: string; imageLink?: string };
  map: MapRef | null;
  experience: number;
  wikiLink: string | null;
  taskImageLink: string | null;
  minPlayerLevel: number | null;
  kappaRequired: boolean | null;
  lightkeeperRequired: boolean | null;
  factionName: string | null;
  taskRequirements: { task: { id: string; name: string } | null; status: string[] }[];
  objectives: Objective[];
  /** Keys the quest needs, per map. */
  neededKeys?: { keys: ItemRef[]; map: MapRef | null }[];
  /** Trader loyalty levels needed to get the quest (e.g. Prapor LL2). */
  traderLevels?: { trader: string; level: number }[];
  /** Given when the quest is accepted / completed. */
  startRewards?: Rewards;
  finishRewards?: Rewards;
  restartable?: boolean;
}

export interface Rewards {
  items: { item: ItemRef; count: number }[];
  traderStanding: { trader: string; standing: number }[];
  /** Items the trader starts selling, at loyalty level `level`. */
  offerUnlock: { trader: string; level: number; item: ItemRef }[];
  craftUnlock: { station: string; level: number; item: ItemRef; count: number }[];
  skillLevelReward: { skill: string; level: number }[];
  traderUnlock: string[];
  /** Achievements, customization and other one-off unlocks, as display text. */
  other: string[];
}

export interface Extract {
  id: string;
  name: string | null;
  faction: string | null;
  position: Pos | null;
  outline: Pos[] | null;
  top: number | null;
  bottom: number | null;
}

export interface Transit {
  id: string;
  description: string | null;
  conditions: string | null;
  map: MapRef | null;
  position: Pos | null;
}

export interface Spawn {
  zoneName: string | null;
  position: Pos;
  sides: string[] | null;
  categories: string[] | null;
}

export interface Lock {
  lockType: string | null;
  needsPower: boolean | null;
  key: ItemRef | null;
  position: Pos | null;
}

export interface LootContainerPos {
  lootContainer: { id: string; name: string; normalizedName: string } | null;
  position: Pos | null;
}

export interface Boss {
  boss: { id: string; name: string; normalizedName: string; imagePortraitLink?: string };
  spawnChance: number;
  spawnLocations: { spawnKey: string; name: string; chance: number }[];
  /** Guards that come with the boss; counts = possible group sizes. */
  escorts?: { id: string; name: string; counts: number[] }[];
}

/** One enemy type (boss, guard, raider…) from tarkov.dev's mob list. */
export interface Mob {
  id: string;
  name: string;
  normalizedName: string;
  portrait?: string;
  poster?: string;
  /** Total HP over all body parts. */
  health?: number;
}

export interface GameMap {
  id: string;
  name: string;
  normalizedName: string;
  /** In-game location id ("bigmap"), used by the game's logs. */
  nameId?: string;
  description: string | null;
  wiki: string | null;
  raidDuration: number | null;
  players: string | null;
  enemies: string[] | null;
  bosses: Boss[];
  spawns: Spawn[] | null;
  extracts: Extract[] | null;
  transits: Transit[] | null;
  locks: Lock[] | null;
  lootContainers: LootContainerPos[] | null;
  /** Where the BTR (Woods, Streets) stops for passengers and deliveries. */
  btrStops?: { name: string; position: Pos }[];
  /** Minefields, sniper zones, radiation… */
  hazards?: { name: string; type: string; position: Pos; outline: Pos[] | null }[];
  /** Levers, power switches, buttons. */
  switches?: { name: string; position: Pos }[];
  /** Mounted machine guns and grenade launchers. */
  stationary?: { name: string; position: Pos }[];
}

export interface HideoutLevel {
  level: number;
  items: { item: ItemRef; count: number; fir: boolean }[];
  stations: { id: string; level: number }[];
  traders: { name: string; level: number }[];
  skills: { name: string; level: number }[];
  /** Seconds. */
  time: number;
}
export interface HideoutStation {
  id: string;
  name: string;
  normalizedName: string;
  /** tarkov.dev station icon. */
  image?: string;
  levels: HideoutLevel[];
}

export interface GameData {
  maps: GameMap[];
  /** Enemy types by tarkov.dev id (bossKilla…). */
  mobs?: Record<string, Mob>;
  tasks: Task[];
  /** Missing in the bundled snapshot. */
  hideout?: HideoutStation[];
}
