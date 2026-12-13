// Squad sync: no accounts. A squad has a 6-letter join code; each player gets a
// private token kept here. Every player's quest progress, story ticks, cart and
// current planner route are pushed (per game mode) and everyone else's pulled
// every few seconds. Backend: supabase/squad.sql.

import type { CartItem } from './bookmarks.svelte';
import { cart } from './bookmarks.svelte';
import { app, type Faction } from './app.svelte';
import { story, type StoryProgress } from './story.svelte';
import { readJson, writeJson } from './persist';
import { rpc, SquadError } from '../squad/api';
import { slotColor } from '../squad/colors';
import type { Pos } from '../api/types';
import { eft, type Pin } from './eft.svelte';
import { hideout } from './hideout.svelte';
import { stats } from '../stats/stats.svelte';
import type { PlayerStats } from '../stats/parse';

export interface SquadSession {
  squadId: string;
  memberId: string;
  token: string;
  /** Only the squad creator has this (kick players, new code). */
  adminToken?: string;
  code: string;
  name: string;
  slot: number;
}

export interface SharedRoute {
  map: string;
  pts: [number, number, number][];
}

/** What one player shares for one game mode. */
export interface MemberData {
  name: string;
  level: number;
  faction: Faction;
  prestige: number;
  completed: string[];
  objectives: string[];
  tracked: string[];
  started?: string[];
  story?: StoryProgress;
  /** Missing when the player has the shared cart switched off. */
  cart?: CartItem[];
  route?: SharedRoute | null;
  /** Last screenshot position ("you are here"). */
  pin?: Pin | null;
  /** Built level per hideout station. */
  hideout?: Record<string, number>;
  /** From the weekly stats screenshot. */
  stats?: PlayerStats | null;
}

export interface Member {
  id: string;
  slot: number;
  name: string;
  lastSeen: string;
  data: MemberData | null;
  color: string;
  completed: Set<string>;
  objectives: Set<string>;
  tracked: Set<string>;
  started: Set<string>;
}

export interface SquadEvent {
  id: number;
  memberId: string | null;
  kind: string;
  body: string;
  at: string;
}

interface PullResult {
  now: string;
  squad: { id: string; code: string; name: string };
  members: { id: string; slot: number; name: string; last_seen: string; updated_at: string | null; data: MemberData | null }[];
  events: { id: number; member_id: string | null; kind: string; body: string; at: string }[];
}

const POLL_MS = 12_000;
const PUSH_DELAY_MS = 1_500;

const toMember = (m: { id: string; slot: number; name: string; last_seen: string }, data: MemberData | null): Member => ({
  id: m.id,
  slot: m.slot,
  name: m.name,
  lastSeen: m.last_seen,
  data,
  color: slotColor(m.slot),
  completed: new Set(data?.completed ?? []),
  objectives: new Set(data?.objectives ?? []),
  tracked: new Set(data?.tracked ?? []),
  started: new Set(data?.started ?? []),
});

class SquadStore {
  session = $state<SquadSession | null>(readJson('squad', null));
  members = $state<Member[]>([]);
  events = $state<SquadEvent[]>([]);
  status = $state<'off' | 'syncing' | 'ok' | 'error'>('off');
  error = $state('');
  /** Shared cart on: my cart goes to the squad and theirs show under mine. */
  shareCart = $state<boolean>(readJson('squad:shareCart', true));
  /** My current Raid Planner route (set by the planner), for Info mode. */
  myRoute = $state<SharedRoute | null>(null);
  #seen = $state<Record<string, number>>(readJson('squad:seen', {}));

  active = $derived(!!this.session);
  me = $derived(this.members.find((m) => m.id === this.session?.memberId));
  others = $derived(this.members.filter((m) => m.id !== this.session?.memberId));
  isAdmin = $derived(!!this.session?.adminToken);
  color = $derived(slotColor(this.session?.slot ?? 0));
  /** Cart alerts from squadmates not opened yet. */
  unread = $derived(this.events.filter((e) => e.id > (this.#seen[app.mode] ?? 0) && e.memberId !== this.session?.memberId).length);

  #since: string | null = null;
  #lastEvent = 0;
  #mode = app.mode;
  #timer: ReturnType<typeof setInterval> | null = null;
  #pushTimer: ReturnType<typeof setTimeout> | null = null;
  #started = false;

  memberById = (id: string | null) => this.members.find((m) => m.id === id);

  // ---- joining ----

  async create(squadName: string, player: string) {
    const r = await rpc<{ squad_id: string; code: string; name: string; member_id: string; slot: number; token: string; admin_token: string }>(
      'squad_create',
      { p_name: squadName, p_player: player },
    );
    this.#setSession({ squadId: r.squad_id, memberId: r.member_id, token: r.token, adminToken: r.admin_token, code: r.code, name: r.name, slot: r.slot });
  }

  async join(code: string, player: string) {
    const r = await rpc<{ squad_id: string; code: string; name: string; member_id: string; slot: number; token: string }>('squad_join', {
      p_code: code,
      p_player: player,
    });
    this.#setSession({ squadId: r.squad_id, memberId: r.member_id, token: r.token, code: r.code, name: r.name, slot: r.slot });
  }

  async leave() {
    const s = this.session;
    if (!s) return;
    try {
      await rpc('squad_leave', { p_member: s.memberId, p_token: s.token });
    } catch (e) {
      if (!(e instanceof SquadError && e.code === 'not_member')) throw e;
    }
    this.#setSession(null);
  }

  async rename(name: string) {
    const s = this.session!;
    await rpc('squad_rename', { p_member: s.memberId, p_token: s.token, p_name: name });
    await this.pull(true);
  }

  async setSlot(slot: number) {
    const s = this.session!;
    await rpc('squad_set_slot', { p_member: s.memberId, p_token: s.token, p_slot: slot });
    this.#setSession({ ...s, slot }, false);
    await this.pull(true);
  }

  async kick(memberId: string) {
    const s = this.session!;
    await rpc('squad_kick', { p_squad: s.squadId, p_admin: s.adminToken, p_target: memberId });
    await this.pull(true);
  }

  async newCode() {
    const s = this.session!;
    const code = await rpc<string>('squad_new_code', { p_squad: s.squadId, p_admin: s.adminToken });
    this.#setSession({ ...s, code }, false);
  }

  async setSquadName(name: string) {
    const s = this.session!;
    await rpc('squad_set_name', { p_squad: s.squadId, p_admin: s.adminToken, p_name: name });
    await this.pull(true);
  }

  setShareCart(on: boolean) {
    this.shareCart = on;
    writeJson('squad:shareCart', on);
    this.schedulePush();
  }

  markSeen() {
    const last = this.events.at(-1)?.id ?? 0;
    if (last > (this.#seen[app.mode] ?? 0)) {
      this.#seen = { ...this.#seen, [app.mode]: last };
      writeJson('squad:seen', this.#seen);
    }
  }

  #setSession(s: SquadSession | null, reset = true) {
    this.session = s;
    writeJson('squad', s);
    if (reset) {
      this.members = [];
      this.events = [];
      this.#since = null;
      this.#lastEvent = 0;
    }
    if (s) {
      this.status = 'syncing';
      void this.push().then(() => this.pull(true));
    } else {
      this.status = 'off';
      this.error = '';
    }
  }

  // ---- syncing ----

  #payload(): MemberData {
    const p = app.progress;
    return {
      name: p.name,
      level: p.level,
      faction: p.faction,
      prestige: p.prestige,
      completed: p.completed,
      objectives: p.objectives,
      tracked: p.tracked,
      started: p.started ?? [],
      story: story.p,
      cart: this.shareCart ? cart.items : undefined,
      route: this.myRoute,
      pin: eft.myPin,
      hideout: hideout.built,
      stats: stats.mine,
    };
  }

  schedulePush() {
    if (!this.session) return;
    if (this.#pushTimer) clearTimeout(this.#pushTimer);
    // A new position pin goes out right away.
    this.#pushTimer = setTimeout(() => void this.push(), PUSH_DELAY_MS);
  }

  async push() {
    const s = this.session;
    if (!s) return;
    if (this.#pushTimer) clearTimeout(this.#pushTimer);
    this.#pushTimer = null;
    try {
      await rpc('squad_push', { p_member: s.memberId, p_token: s.token, p_mode: app.mode, p_data: this.#payload() });
    } catch (e) {
      this.#fail(e);
    }
  }

  async pull(full = false) {
    const s = this.session;
    if (!s) return;
    if (this.#mode !== app.mode) {
      // Other game mode = other characters: start over.
      this.#mode = app.mode;
      full = true;
      this.events = [];
      this.#lastEvent = 0;
    }
    try {
      const r = await rpc<PullResult>('squad_pull', {
        p_member: s.memberId,
        p_token: s.token,
        p_mode: app.mode,
        p_since: full ? null : this.#since,
        p_event: this.#lastEvent,
      });
      if (this.session?.memberId !== s.memberId) return;
      const prev = new Map(this.members.map((m) => [m.id, m.data]));
      this.members = r.members.map((m) => toMember(m, m.data ?? (full ? null : (prev.get(m.id) ?? null))));
      // A few seconds of overlap so a push landing mid-pull is never missed.
      this.#since = new Date(Date.parse(r.now) - 5_000).toISOString();
      if (r.events.length) {
        this.events = [...this.events, ...r.events.map((e) => ({ id: e.id, memberId: e.member_id, kind: e.kind, body: e.body, at: e.at }))].slice(-50);
        this.#lastEvent = this.events.at(-1)!.id;
      }
      const meNow = r.members.find((m) => m.id === s.memberId);
      if (meNow && (meNow.slot !== s.slot || r.squad.code !== s.code || r.squad.name !== s.name)) {
        this.#setSession({ ...s, slot: meNow.slot, code: r.squad.code, name: r.squad.name }, false);
      }
      this.status = 'ok';
      this.error = '';
    } catch (e) {
      this.#fail(e);
    }
  }

  #fail(e: unknown) {
    if (e instanceof SquadError && e.code === 'not_member') {
      // Kicked, or left from another PC.
      this.#setSession(null);
      this.error = e.message;
      return;
    }
    this.status = 'error';
    this.error = e instanceof Error ? e.message : String(e);
  }

  /** Tell the squad about something added to the cart (the one squad alert). */
  async cartAdded(text: string) {
    const s = this.session;
    if (!s || !this.shareCart) return;
    try {
      await rpc('squad_event', { p_member: s.memberId, p_token: s.token, p_mode: app.mode, p_kind: 'cart', p_body: text });
    } catch (e) {
      this.#fail(e);
    }
  }

  /** Called once from App.svelte: pushes on every change, polls while open. */
  start() {
    if (this.#started) return;
    this.#started = true;
    $effect.root(() => {
      $effect(() => {
        // Touch everything that goes into the payload.
        void JSON.stringify([app.progress, story.p, cart.items, this.myRoute, this.shareCart, eft.myPin, hideout.built, stats.mine]);
        void app.mode;
        this.schedulePush();
      });
      $effect(() => {
        void app.mode;
        if (this.session) void this.pull();
      });
    });
    cart.onAdd = (c, count) => void this.cartAdded(`${count}× ${c.item.name}${c.foundInRaid ? ' (FIR)' : ''} · ${c.sources.at(-1) ?? ''}`);
    this.#timer = setInterval(() => {
      if (this.session && document.visibilityState === 'visible') void this.pull();
    }, POLL_MS);
    window.addEventListener('focus', () => this.session && void this.pull());
  }
}

export const squad = new SquadStore();

// ---- helpers for pages ----

/** Me + squadmates, with what each is working on. Solo: just me. */
export interface Person {
  id: string;
  name: string;
  color: string;
  me: boolean;
  /** Quest not finished and started (log) or tracked. */
  active: (taskId: string) => boolean;
  hideout: Record<string, number>;
}
export function people(): Person[] {
  const me: Person = {
    id: 'me',
    name: 'You',
    color: squad.session ? squad.color : '#e8e2cf',
    me: true,
    active: (t) => !app.completedSet.has(t) && (app.startedSet.has(t) || app.trackedSet.has(t)),
    hideout: hideout.built,
  };
  return [
    me,
    ...squad.others.map((m) => ({
      id: m.id,
      name: m.name,
      color: m.color,
      me: false,
      active: (t: string) => !m.completed.has(t) && (m.started.has(t) || m.tracked.has(t)),
      hideout: m.data?.hideout ?? {},
    })),
  ];
}

/** Squadmates (not me) who have completed a quest / tracked it, for coloured ticks. */
export function questDots(taskId: string): { color: string; name: string; done: boolean }[] {
  return squad.others
    .filter((m) => m.completed.has(taskId) || m.tracked.has(taskId))
    .map((m) => ({ color: m.color, name: m.name, done: m.completed.has(taskId) }));
}

/** Everyone (me included) who still needs this quest and has it tracked. */
export function questNeededBy(taskId: string): { color: string; name: string; me: boolean }[] {
  const out = squad.others.filter((m) => m.tracked.has(taskId) && !m.completed.has(taskId)).map((m) => ({ color: m.color, name: m.name, me: false }));
  if (app.trackedSet.has(taskId) && !app.completedSet.has(taskId)) out.unshift({ color: squad.color, name: 'You', me: true });
  return out;
}

export const posTuple = (p: Pos): [number, number, number] => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, Math.round(p.z * 10) / 10];
export const tuplePos = (t: [number, number, number]): Pos => ({ x: t[0], y: t[1], z: t[2] });

/** Fresh "you are here" pins on a map: mine and squadmates', newest first. */
export const PIN_MAX_AGE = 45 * 60_000;
export function pinsOn(mapNormalized: string): { id: string; name: string; color: string; pin: Pin; me: boolean }[] {
  const now = Date.now();
  const out: { id: string; name: string; color: string; pin: Pin; me: boolean }[] = [];
  const mine = eft.myPin;
  if (mine && mine.map === mapNormalized && now - mine.at < PIN_MAX_AGE) out.push({ id: 'me', name: app.progress.name || 'You', color: squad.session ? squad.color : '#e8e2cf', pin: mine, me: true });
  for (const m of squad.others) {
    const p = m.data?.pin;
    if (p && p.map === mapNormalized && now - p.at < PIN_MAX_AGE) out.push({ id: m.id, name: m.name, color: m.color, pin: p, me: false });
  }
  return out;
}
