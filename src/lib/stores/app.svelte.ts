// App-wide state: game mode, game data, and per-mode player progress.
// PVE and PVP keep fully separate progress, as they are separate characters in game.

import { loadGameData, loadMapConfigs } from '../api/tarkovdev';
import { wikiTitle } from '../api/wiki';
import { loadWikiIndex, normMapName, type WikiFacts, type WikiIndex } from '../api/wikiIndex';
import type { GameData, GameMap, GameMode, MapRef, Task } from '../api/types';
import { readJson, writeJson } from './persist';

export type Faction = 'Any' | 'USEC' | 'BEAR';

export interface Progress {
  /** Character name (just for display, per mode). */
  name: string;
  /** Completed quest ids. */
  completed: string[];
  /** Completed objective ids (for partially done quests). */
  objectives: string[];
  /** Quests the player is tracking (feeds the map overlay and the Raid Planner). */
  tracked: string[];
  /** Quests accepted in game (from the logs, or marked by hand), not finished yet. */
  started: string[];
  level: number;
  faction: Faction;
  prestige: number;
}

const emptyProgress = (): Progress => ({
  name: '',
  completed: [],
  objectives: [],
  tracked: [],
  started: [],
  level: 1,
  faction: 'Any',
  prestige: 0,
});

const progressKey = (m: GameMode) => `progress:${m}`;

class AppState {
  mode = $state<GameMode>(readJson<GameMode>('mode', 'pve'));
  data = $state<GameData | null>(null);
  mapConfigs = $state<Awaited<ReturnType<typeof loadMapConfigs>>>([]);
  loading = $state(false);
  error = $state<string | null>(null);
  progressMsg = $state('');
  savedAt = $state<number | null>(null);
  stale = $state(false);
  /** Wiki quest facts (loyalty, maps, objectives); null until loaded or if unreachable. */
  wikiIndex = $state<WikiIndex | null>(null);
  progress = $state<Progress>({ ...emptyProgress(), ...readJson(progressKey(this.mode), {}) });

  completedSet = $derived(new Set(this.progress.completed));
  objectiveSet = $derived(new Set(this.progress.objectives));
  trackedSet = $derived(new Set(this.progress.tracked));
  startedSet = $derived(new Set(this.progress.started ?? []));

  tasksById = $derived(new Map((this.data?.tasks ?? []).map((t) => [t.id, t])));
  mapsByName = $derived(new Map((this.data?.maps ?? []).map((m) => [m.normalizedName, m])));

  private loadToken = 0;

  constructor() {
    // The mini window shares localStorage: follow changes made in the other window.
    addEventListener('storage', (e) => {
      if (e.key === 'mode' && e.newValue) {
        const m = JSON.parse(e.newValue) as GameMode;
        if (m !== this.mode) this.setMode(m);
      } else if (e.key === progressKey(this.mode) && e.newValue) {
        this.progress = { ...emptyProgress(), ...JSON.parse(e.newValue) };
      }
    });
  }

  async load(force = false) {
    const token = ++this.loadToken;
    const mode = this.mode;
    this.loading = true;
    this.error = null;
    try {
      // Map render config failing shouldn't block quests; maps then show a message.
      const [res, configs] = await Promise.all([
        loadGameData(mode, force, (m) => (this.progressMsg = m)),
        loadMapConfigs(force).catch((e) => {
          console.warn('map config failed', e);
          return [];
        }),
      ]);
      if (token !== this.loadToken) return; // mode switched mid-load
      // Ground Zero's tutorial and 21+ variants are the same map: one Ground Zero everywhere.
      this.data = mergeGroundZero(res.data);
      this.savedAt = res.savedAt;
      this.stale = res.stale;
      this.mapConfigs = configs;
      // Wiki facts load in the background; until then tarkov.dev's values show.
      loadWikiIndex(res.data.tasks, force)
        .then((idx) => token === this.loadToken && (this.wikiIndex = idx))
        .catch((e) => console.warn('wiki quest index failed', e));
    } catch (e) {
      if (token !== this.loadToken) return;
      this.error = e instanceof Error ? e.message : String(e);
    } finally {
      if (token === this.loadToken) this.loading = false;
    }
  }

  setMode(mode: GameMode) {
    if (mode === this.mode) return;
    this.mode = mode;
    writeJson('mode', mode);
    this.progress = { ...emptyProgress(), ...readJson(progressKey(mode), {}) };
    this.data = null;
    void this.load();
  }

  private saveProgress() {
    writeJson(progressKey(this.mode), this.progress);
  }

  private toggleIn(list: 'completed' | 'objectives' | 'tracked' | 'started', id: string, on?: boolean) {
    this.progress[list] ??= [];
    const has = this.progress[list].includes(id);
    const want = on ?? !has;
    if (want === has) return;
    this.progress[list] = want ? [...this.progress[list], id] : this.progress[list].filter((x) => x !== id);
    this.saveProgress();
  }

  setCompleted(id: string, on?: boolean) {
    this.toggleIn('completed', id, on);
    // A finished quest no longer needs tracking.
    if (this.completedSet.has(id)) {
      this.toggleIn('tracked', id, false);
      this.toggleIn('started', id, false);
    }
  }
  toggleObjective(id: string) {
    this.toggleIn('objectives', id);
  }
  setStarted(id: string, on?: boolean) {
    this.toggleIn('started', id, on);
  }
  toggleTracked(id: string) {
    this.toggleIn('tracked', id);
  }
  setLevel(level: number) {
    this.progress.level = Math.max(1, Math.min(79, Math.round(level) || 1));
    this.saveProgress();
  }
  setName(name: string) {
    this.progress.name = name.trim().slice(0, 32);
    this.saveProgress();
  }
  setFaction(f: Faction) {
    this.progress.faction = f;
    this.saveProgress();
  }

  /** Wipe: clears quests and objectives, keeps faction and prestige. */
  resetProgress() {
    markLogCutoff(this.mode);
    this.progress = { ...emptyProgress(), name: this.progress.name, faction: this.progress.faction, prestige: this.progress.prestige };
    this.saveProgress();
  }
  /** Prestige: same as a reset, but bumps the prestige counter. */
  prestigeUp() {
    markLogCutoff(this.mode);
    const prestige = this.progress.prestige + 1;
    this.progress = { ...emptyProgress(), name: this.progress.name, faction: this.progress.faction, prestige };
    this.saveProgress();
  }

  // ---- changes from the game's logs (any mode, not only the one shown) ----

  /** Applies an edit to a mode's progress, live if it's the mode shown. */
  editProgress(mode: GameMode, fn: (p: Progress) => Progress) {
    if (mode === this.mode) {
      this.progress = fn({ ...this.progress });
      this.saveProgress();
    } else {
      writeJson(progressKey(mode), fn({ ...emptyProgress(), ...readJson(progressKey(mode), {}) }));
    }
  }

  /** Quest finished in game. With prereqs, quests it needed finished are ticked too. Returns the ids newly ticked. */
  completeFromLog(mode: GameMode, taskId: string, prereqs: boolean): { added: string[]; all: string[] } {
    const ids = new Set([taskId]);
    if (prereqs) {
      const walk = (id: string) => {
        for (const r of this.tasksById.get(id)?.taskRequirements ?? []) {
          if (r.task && r.status.includes('complete') && !ids.has(r.task.id)) {
            ids.add(r.task.id);
            walk(r.task.id);
          }
        }
      };
      walk(taskId);
    }
    let added: string[] = [];
    this.editProgress(mode, (p) => {
      added = [...ids].filter((id) => !p.completed.includes(id));
      return { ...p, completed: [...p.completed, ...added], tracked: p.tracked.filter((id) => !ids.has(id)), started: (p.started ?? []).filter((id) => !ids.has(id)) };
    });
    return { added, all: [...ids] };
  }

  startedFromLog(mode: GameMode, taskId: string, on: boolean) {
    this.editProgress(mode, (p) => {
      const started = p.started ?? [];
      return { ...p, started: on ? (started.includes(taskId) || p.completed.includes(taskId) ? started : [...started, taskId]) : started.filter((id) => id !== taskId) };
    });
  }

  trackFromLog(mode: GameMode, taskId: string, on: boolean) {
    this.editProgress(mode, (p) => ({
      ...p,
      tracked: on ? (p.tracked.includes(taskId) || p.completed.includes(taskId) ? p.tracked : [...p.tracked, taskId]) : p.tracked.filter((id) => id !== taskId),
    }));
  }

  // ---- quest status ----

  /** Status of every quest, recomputed whenever data or progress changes. */
  statusById = $derived.by(() => {
    const out = new Map<string, QuestStatus>();
    const tasks = this.tasksById;
    const completed = this.completedSet;
    const { level, faction } = this.progress;
    const visit = (task: Task, seen: Set<string>): QuestStatus => {
      const memo = out.get(task.id);
      if (memo) return memo;
      let status: QuestStatus = 'available';
      if (completed.has(task.id)) status = 'completed';
      else if (this.startedSet.has(task.id)) status = 'started';
      else if (!factionOk(task, faction)) status = 'other-faction';
      else if ((task.minPlayerLevel ?? 0) > level) status = 'locked';
      else {
        seen.add(task.id);
        for (const req of task.taskRequirements ?? []) {
          const reqTask = req.task ? tasks.get(req.task.id) : undefined;
          if (!reqTask || seen.has(reqTask.id)) continue;
          const reqStatus = visit(reqTask, seen);
          const needsComplete = req.status.includes('complete');
          if (needsComplete ? reqStatus !== 'completed' : reqStatus === 'locked') {
            status = 'locked';
            break;
          }
        }
      }
      out.set(task.id, status);
      return status;
    };
    for (const t of tasks.values()) visit(t, new Set());
    return out;
  });

  questStatus(task: Task): QuestStatus {
    return this.statusById.get(task.id) ?? 'locked';
  }
}

/** After a manual reset/prestige the log reader ignores quest events from before now. */
function markLogCutoff(mode: GameMode) {
  const d = new Date();
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  writeJson(`eft:cutoff:${mode}`, `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`);
}

export type QuestStatus = 'completed' | 'started' | 'available' | 'locked' | 'other-faction';
/** What the UI calls each status (Tomas: "finished"; locked/other faction show nothing). */
export const STATUS_LABEL: Record<QuestStatus, string> = { completed: 'finished', started: 'started', available: '', locked: '', 'other-faction': '' };

function factionOk(task: Task, faction: Faction) {
  if (faction === 'Any' || !task.factionName || task.factionName === 'Any') return true;
  return task.factionName === faction;
}

export const app = new AppState();

/** Ground Zero's tutorial and 21+ copies. */
export const isHiddenMap = (normalizedName: string) => /^ground-zero-(tutorial|21)$/.test(normalizedName);

export function wikiFacts(task: Task): WikiFacts | undefined {
  const title = wikiTitle(task.wikiLink);
  return title ? app.wikiIndex?.[title] : undefined;
}

/**
 * Maps a quest is on, by normalizedName. Uses the wiki's list when it has one
 * that matches maps we know (Tomas found it more reliable), else tarkov.dev's.
 */
export function questMaps(task: Task): string[] {
  const wiki = wikiFacts(task)?.maps ?? [];
  if (wiki.length && app.data) {
    const byNorm = new Map(app.data.maps.map((m) => [normMapName(m.name), m.normalizedName]));
    const names = [...new Set(wiki.map((w) => byNorm.get(normMapName(w))).filter((n): n is string => !!n))];
    if (names.length) return names;
  }
  return questMapsDev(task);
}

/** Maps a quest's objectives have data on (tarkov.dev), plus the wiki's maps. */
export function questMapsAll(task: Task): string[] {
  return [...new Set([...questMaps(task), ...questMapsDev(task)])];
}

/** Loyalty needed: the wiki's level for the quest giver when known, plus other traders' from tarkov.dev. */
export function questLoyalty(task: Task): { level: number; devLevel: number; others: { trader: string; level: number }[] } {
  const devLevel = task.traderLevels?.find((r) => r.trader === task.trader.name)?.level ?? 1;
  const others = (task.traderLevels ?? []).filter((r) => r.trader !== task.trader.name);
  return { level: wikiFacts(task)?.loyalty ?? devLevel, devLevel, others };
}

/** tarkov.dev's maps for the quest's objectives, by normalizedName. */
export function questMapsDev(task: Task): string[] {
  const names = new Set<string>();
  if (task.map) names.add(task.map.normalizedName);
  for (const o of task.objectives) for (const m of o.maps ?? []) names.add(m.normalizedName);
  return [...names].filter((n) => !isHiddenMap(n));
}

export function mapDisplayName(maps: Map<string, GameMap>, normalizedName: string) {
  return maps.get(normalizedName)?.name ?? normalizedName;
}

/** Drops Ground Zero's tutorial and 21+ maps and points every reference to them (quests,
 *  objectives, keys, transits, ...) at the one Ground Zero, so the app never shows them apart. */
function mergeGroundZero(data: GameData): GameData {
  const base = data.maps.find((m) => m.normalizedName === 'ground-zero');
  const maps = data.maps.filter((m) => !isHiddenMap(m.normalizedName));
  if (!base) return { ...data, maps };
  const ref = { id: base.id, name: base.name, normalizedName: base.normalizedName };
  const seen = new WeakSet<object>();
  const fix = (v: unknown): unknown => {
    if (Array.isArray(v)) {
      const out = v.map(fix);
      // ["Ground Zero", "Ground Zero 21+"] -> one entry
      const ids = new Set<string>();
      return out.filter((x) => {
        if (!x || typeof x !== 'object' || !('normalizedName' in x) || (x as MapRef).id !== ref.id) return true;
        if (ids.has(ref.id)) return false;
        ids.add(ref.id);
        return true;
      });
    }
    if (!v || typeof v !== 'object' || seen.has(v)) return v;
    seen.add(v);
    const o = v as Record<string, unknown>;
    if (typeof o.normalizedName === 'string' && isHiddenMap(o.normalizedName) && !('extracts' in o)) Object.assign(o, ref);
    for (const k of Object.keys(o)) o[k] = fix(o[k]);
    return o;
  };
  return fix({ ...data, maps }) as GameData;
}
