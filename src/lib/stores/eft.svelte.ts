// Reads the game's own files: the Logs folder (quests started/finished, PVE/PVP
// session, current map) and the Screenshots folder (your position is in the file
// name). On start it catches up on everything written since the last run, then
// checks for new lines every few seconds. Read-only; never touches the game.

import type { GameMode, Pos } from '../api/types';
import { app, isHiddenMap } from './app.svelte';
import { settings } from './settings.svelte';
import { readJson, writeJson } from './persist';
import { MAP_ALIASES, NAME_ID, parseLog, parseScreenshotName, type LogEvent } from '../eft/logParse';
import { deleteShots, eftPaths, inTauri, listFiles, pathExists, readLog, type EftPaths } from '../eft/native';

export interface Pin {
  map: string;
  pos: Pos;
  /** A point a few metres ahead, so maps can draw the facing. */
  ahead: Pos;
  at: number;
}

interface ReaderState {
  v: 3;
  lastTs: string | null;
  lastKeys: string[];
  mode: GameMode | 'other' | null;
  /** Quests the logs saw finished since the last wipe/prestige, per mode. */
  finished: Partial<Record<GameMode, string[]>>;
  /** Quests the reader ticked (with prerequisites), so a wipe can untick them. */
  logTicked: Partial<Record<GameMode, string[]>>;
  /** When a wipe/prestige was spotted in the logs, per mode. */
  resetAt: Partial<Record<GameMode, string>>;
}

const freshState = (keep?: ReaderState): ReaderState => ({
  v: 3,
  lastTs: null,
  lastKeys: [],
  mode: null,
  finished: {},
  logTicked: keep?.logTicked ?? {},
  resetAt: {},
});

/** 0.11.1 had no wipe detection: read everything again once, so old-character ticks get cleared. */
function loadState(): ReaderState {
  const s = readJson<Partial<ReaderState> | null>('eft:reader', null);
  return s?.v === 3 ? (s as ReaderState) : freshState();
}

export interface Activity {
  at: number;
  text: string;
}

const LOG_POLL_MS = 5_000;
const SHOT_POLL_MS = 2_500;

const evKey = (e: LogEvent) => JSON.stringify(e);
const tsMs = (ts: string) => Date.parse(ts.replace(' ', 'T'));

class EftStore {
  detected = $state<EftPaths | null>(null);
  status = $state<'off' | 'reading' | 'ok' | 'error'>('off');
  error = $state('');
  shotStatus = $state<'off' | 'ok' | 'error'>('off');
  /** False until the game creates the Screenshots folder (first in-game screenshot). */
  shotsExist = $state(true);
  activity = $state<Activity[]>(readJson('eft:activity', []));
  lastRead = $state<number | null>(null);
  /** Map of the raid you're in (normalizedName), from the logs. */
  currentMap = $state<string | null>(visibleMap(readJson('eft:currentMap', null)));
  /** Last ping; stays (also across restarts) until the next one. */
  myPin = $state<Pin | null>(readJson<Pin | null>('eft:myPin', null));
  /** Screenshots that became pins (only these are ever deleted). */
  pinShots = $state<string[]>(readJson('eft:pinShots', []));

  logsPath = $derived(settings.s.logsPath || this.detected?.logs || '');
  screenshotsPath = $derived(settings.s.screenshotsPath || this.detected?.screenshots || '');

  #state: ReaderState = loadState();
  #carry = new Map<string, string>();
  #offsets = new Map<string, number>();
  #lastList = 0;
  #shotsSince = Date.now();
  #seenShots = new Set<string>();
  #logTimer: ReturnType<typeof setInterval> | null = null;
  #shotTimer: ReturnType<typeof setInterval> | null = null;
  #busy = false;

  async start() {
    if (!inTauri) return;
    try {
      this.detected = await eftPaths();
    } catch (e) {
      this.error = String(e);
    }
    // Quest names and prerequisites come from the game data.
    while (!app.data) await new Promise((r) => setTimeout(r, 1000));
    this.restart();
  }

  /** (Re)start both watchers with the current settings. */
  restart() {
    if (this.#logTimer) clearInterval(this.#logTimer);
    if (this.#shotTimer) clearInterval(this.#shotTimer);
    this.#logTimer = this.#shotTimer = null;
    this.#carry.clear();
    this.#offsets.clear();
    this.#lastList = 0;
    if (!inTauri) return;
    if (settings.s.logReader && this.logsPath) {
      this.status = 'reading';
      void this.readLogs(true);
      this.#logTimer = setInterval(() => void this.readLogs(false), LOG_POLL_MS);
    } else this.status = 'off';
    if (settings.s.screenshotPins && this.screenshotsPath) {
      this.shotStatus = 'ok';
      this.#shotTimer = setInterval(() => void this.readShots(), SHOT_POLL_MS);
    } else this.shotStatus = 'off';
  }

  #log(text: string) {
    this.activity = [{ at: Date.now(), text }, ...this.activity].slice(0, 40);
    writeJson('eft:activity', this.activity);
  }

  // Kept in localStorage so the mini window knows the raid's map too.
  #raidJump: ReturnType<typeof setTimeout> | undefined;
  #nextLeg(map: string) {
    const m = /^#\/planner\/([^?]+)\?(.*)$/.exec(location.hash);
    if (!m) return;
    const qs = new URLSearchParams(m[2]);
    const chain = (qs.get('chain') ?? '').split(',');
    const leg = Number(qs.get('leg'));
    const i = Number.isInteger(leg) && chain[leg] === m[1] ? leg : chain.indexOf(m[1]);
    if (i < 0 || chain[i + 1] !== map) return;
    const keep = new URLSearchParams();
    for (const k of ['chain', 'skip', 'cart', 'alts', 'btr', 'sq']) if (qs.get(k)) keep.set(k, qs.get(k)!);
    keep.set('leg', String(i + 1));
    location.hash = `#/planner/${map}?${keep.toString()}`;
  }
  #setMap(m: string | null) {
    m = visibleMap(m);
    this.currentMap = m;
    writeJson('eft:currentMap', m);
  }

  constructor() {
    // Other windows (raid overlay, quest list) follow the map and my latest ping that the
    // main window writes. Storage events alone aren't enough: a hidden window can miss
    // them, so also re-read every 1.5 s (no-op in the main window, values already match).
    const sync = () => {
      const map = visibleMap(readJson<string | null>('eft:currentMap', null));
      if (map !== this.currentMap) this.currentMap = map;
      const pin = readJson<Pin | null>('eft:myPin', null);
      if ((pin?.at ?? 0) !== (this.myPin?.at ?? 0)) this.myPin = pin;
    };
    addEventListener('storage', (e) => {
      if (e.key === 'eft:currentMap' || e.key === 'eft:myPin') sync();
    });
    setInterval(sync, 1500);
  }

  mapFromNameId(nameId: string): string | null {
    const lower = nameId.toLowerCase().trim();
    const flat = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
    // Game id ("bigmap") from PVP logs, or the map's name ("Woods") from PVE transit lines.
    const m =
      app.data?.maps.find((x) => x.nameId?.toLowerCase() === lower) ??
      app.data?.maps.find((x) => flat(x.name) === flat(lower) || flat(x.normalizedName) === flat(lower));
    // Ground Zero has a 21+ copy ("sandbox_high") and a tutorial one; the app only shows the base map.
    if (!m && flat(lower).startsWith('sandbox')) return 'ground-zero';
    return visibleMap(m?.normalizedName ?? NAME_ID[lower] ?? NAME_ID[flat(lower)] ?? MAP_ALIASES[flat(lower)] ?? null);
  }

  async readLogs(initial: boolean) {
    if (this.#busy || !this.logsPath || !app.data) return;
    this.#busy = true;
    try {
      // First pass: files touched since the last processed line (all of them on the very first run).
      const since = initial ? (this.#state.lastTs ? tsMs(this.#state.lastTs) - 86_400_000 : 0) : this.#lastList - 60_000;
      const listedAt = Date.now();
      const files = (await listFiles(this.logsPath, 'log', Math.max(0, since))).filter((f) => /application|notifications/i.test(f.name));
      this.#lastList = listedAt;
      const events: LogEvent[] = [];
      for (const f of files) {
        const off = this.#offsets.get(f.path) ?? 0;
        if (f.size === off) continue;
        const chunk = await readLog(f.path, off);
        const r = parseLog((this.#carry.get(f.path) ?? '') + chunk.text);
        this.#carry.set(f.path, r.rest);
        this.#offsets.set(f.path, chunk.size);
        events.push(...r.events);
      }
      events.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
      this.#apply(events, initial);
      this.status = 'ok';
      this.error = '';
      this.lastRead = Date.now();
    } catch (e) {
      this.status = 'error';
      this.error = e instanceof Error ? e.message : String(e);
    } finally {
      this.#busy = false;
    }
  }

  #apply(events: LogEvent[], initial: boolean) {
    const st = this.#state;
    let lastModeEvent: { ts: string; mode: GameMode } | null = null;
    let changed = false;
    for (const ev of events) {
      const key = evKey(ev);
      if (st.lastTs && (ev.ts < st.lastTs || (ev.ts === st.lastTs && st.lastKeys.includes(key)))) {
        // Already handled; still follow mode and map so live state is right.
        if (ev.kind === 'mode') st.mode = ev.mode;
        continue;
      }
      changed = true;
      if (ev.ts !== st.lastTs) {
        st.lastTs = ev.ts;
        st.lastKeys = [];
      }
      st.lastKeys.push(key);

      if (ev.kind === 'mode') {
        st.mode = ev.mode;
        if (ev.mode !== 'other') lastModeEvent = { ts: ev.ts, mode: ev.mode };
      } else if (ev.kind === 'raid') {
        const map = this.mapFromNameId(ev.mapNameId);
        this.#setMap(map);
        if (ev.transit) {
          // Arrived through a transit: the main planner stays where it was (Tomas), unless
          // it's planning a multi-map chain and this is the chain's next map: then that leg
          // is done and the planner moves on, waiting for where I arrived.
          clearTimeout(this.#raidJump);
          if (map && !initial && Date.now() - tsMs(ev.ts) < 5 * 60_000) this.#nextLeg(map);
        } else if (map && !initial && Date.now() - tsMs(ev.ts) < 5 * 60_000) {
          // New raid: once it's clear it isn't a transit (the transit line follows
          // the scene load), move the main planner there, if it's on the Planner.
          clearTimeout(this.#raidJump);
          this.#raidJump = setTimeout(() => {
            const m = this.currentMap;
            if (m && settings.s.pingOpensPlanner && location.hash.startsWith('#/planner') && !location.hash.startsWith(`#/planner/${m}`)) location.hash = `#/planner/${m}`;
          }, 45_000);
        }
      } else if (ev.kind === 'raid-end') {
        this.#setMap(null);
      } else if (ev.kind === 'task') {
        if (st.mode === 'other') continue; // seasonal: not tracked
        const mode = st.mode ?? app.mode;
        const name = app.tasksById.get(ev.taskId)?.name;
        if (!name) continue; // not a quest we know
        // Manual reset / prestige in the app: older log lines no longer count.
        const cutoff = readJson<string | null>(`eft:cutoff:${mode}`, null);
        if (cutoff && ev.ts < cutoff) continue;
        const tag = mode === 'pve' ? 'PVE' : 'PVP';
        const finished = (st.finished[mode] ??= []);
        if (ev.status === 'started' && (finished.includes(ev.taskId) || (st.logTicked[mode] ?? []).includes(ev.taskId))) {
          // A finished quest started again only happens after a wipe or prestige:
          // everything the logs ticked before this point belonged to the old character.
          this.#wipe(mode, ev.ts);
        }
        if (ev.status === 'finished') {
          (st.finished[mode] ??= []).push(ev.taskId);
          const r = app.completeFromLog(mode, ev.taskId, settings.s.completePrereqs);
          st.logTicked[mode] = [...new Set([...(st.logTicked[mode] ?? []), ...r.all])];
          if (r.added.length) this.#log(`Completed ${name} (${tag})${r.added.length > 1 ? ` + ${r.added.length - 1} earlier quests` : ''}`);
        } else if (ev.status === 'started') {
          app.startedFromLog(mode, ev.taskId, true);
          if (settings.s.trackStarted) app.trackFromLog(mode, ev.taskId, true);
          this.#log(`Started ${name} (${tag})`);
        } else {
          app.startedFromLog(mode, ev.taskId, false);
          app.trackFromLog(mode, ev.taskId, false);
          this.#log(`Failed ${name} (${tag})`);
        }
      }
    }
    if (changed) writeJson('eft:reader', st);
    // Follow the game's PVE/PVP. On start-up only if that session is recent.
    if (settings.s.autoMode && lastModeEvent && lastModeEvent.mode !== app.mode) {
      if (!initial || Date.now() - tsMs(lastModeEvent.ts) < 6 * 3_600_000) {
        app.setMode(lastModeEvent.mode);
        this.#log(`Switched to ${lastModeEvent.mode === 'pve' ? 'PVE' : 'PVP'} (game session)`);
      }
    }
  }

  #wipe(mode: GameMode, ts: string) {
    const st = this.#state;
    const old = new Set(st.logTicked[mode] ?? []);
    let removed = 0;
    app.editProgress(mode, (p) => {
      const completed = p.completed.filter((id) => !old.has(id));
      removed = p.completed.length - completed.length;
      return { ...p, completed, started: [] };
    });
    st.finished[mode] = [];
    st.logTicked[mode] = [];
    st.resetAt[mode] = ts;
    this.#log(`Wipe or prestige found in ${mode === 'pve' ? 'PVE' : 'PVP'} logs (${ts.slice(0, 10)}): cleared ${removed} quests from the old character`);
  }

  /** When the logs last showed a wipe/prestige, per mode. */
  get resetAt() {
    return this.#state.resetAt;
  }

  async readShots() {
    if (!this.screenshotsPath) return;
    try {
      this.shotsExist = await pathExists(this.screenshotsPath);
      if (!this.shotsExist) return;
      const files = [...(await listFiles(this.screenshotsPath, 'png', this.#shotsSince)), ...(await listFiles(this.screenshotsPath, 'jpg', this.#shotsSince))];
      for (const f of files.sort((a, b) => a.modified_ms - b.modified_ms)) {
        if (this.#seenShots.has(f.name)) continue;
        this.#seenShots.add(f.name);
        this.#shotsSince = Math.max(this.#shotsSince, f.modified_ms);
        const p = parseScreenshotName(f.name);
        if (!p || !this.currentMap) continue;
        const rad = (p.yaw * Math.PI) / 180;
        this.myPin = {
          map: this.currentMap,
          pos: { x: p.x, y: p.y, z: p.z },
          ahead: { x: p.x + Math.sin(rad) * 5, y: p.y, z: p.z + Math.cos(rad) * 5 },
          at: Date.now(),
        };
        writeJson('eft:myPin', this.myPin);
        // Jump to the Planner on this map (PMC or Scav raid alike), keeping its
        // options if it's already open there.
        if (settings.s.pingOpensPlanner && !location.hash.startsWith(`#/planner/${this.currentMap}`)) location.hash = `#/planner/${this.currentMap}`;
        if (settings.s.deletePinShots) {
          // Give the game a moment to finish writing the file.
          setTimeout(() => void deleteShots([f.path]).catch(() => {}), 10_000);
        } else {
          this.pinShots = [...this.pinShots, f.path].slice(-2000);
          writeJson('eft:pinShots', this.pinShots);
        }
      }
      this.shotStatus = 'ok';
    } catch {
      this.shotStatus = 'error';
    }
  }

  /** Deletes every screenshot that was used for a pin. Returns how many. */
  async deletePinShots() {
    const n = await deleteShots(this.pinShots);
    this.pinShots = [];
    writeJson('eft:pinShots', this.pinShots);
    return n;
  }

  /** Forget what was read: the next start reads every log again. */
  resetReader() {
    this.#state = freshState(this.#state);
    writeJson('eft:reader', this.#state);
    this.restart();
  }
}

export const eft = new EftStore();

/** Hidden map variants (Ground Zero 21+ / tutorial) as the map the app shows: pins, planner and
 *  quest overlay all key on that one. */
export function visibleMap(m: string | null): string | null {
  return m && isHiddenMap(m) ? m.replace(/-(21|tutorial)$/, '') : m;
}
