// Raid Planner routing: order quest objectives on one map into a rough walking
// route from a spawn to an exfil.
//
// "Smart enough", not optimal: straight-line distances on the ground plane
// (x/z, height ignored), nearest-neighbour to start, then 2-opt plus
// "pick the best of an objective's possible spots" passes until nothing
// improves. It does not know about walls, floors or locked doors.
//
// Each objective is a StopGroup with one or more candidate spots (e.g. a quest
// item that can spawn in 5 places, or "mark one of these"). The route visits
// exactly one candidate per group.
//
// Squad later: a StopGroup will carry which squad members still need it
// (players: {id, color}[]) so the map can draw split, per-player coloured
// markers. The routing itself does not care who needs a stop.

import type { Pos } from '../api/types';

export interface Candidate {
  pos: Pos;
  outline?: Pos[];
}

export interface StopGroup {
  /** Objective id (unique per route). */
  id: string;
  taskId: string;
  objectiveId: string;
  title: string;
  description: string;
  optional: boolean;
  candidates: Candidate[];
}

export interface ExitOption {
  id: string;
  name: string;
  pos: Pos;
  /** Co-op extract: never picked automatically. */
  coop?: boolean;
}

export interface RouteStop {
  group: StopGroup;
  candidate: number;
  pos: Pos;
}

export interface PlannedRoute {
  start: Pos | null;
  stops: RouteStop[];
  exit: ExitOption | null;
  /** Straight-line metres, start -> stops -> exit. */
  total: number;
}

export const dist = (a: Pos, b: Pos) => Math.hypot(a.x - b.x, a.z - b.z);

interface Work {
  groups: StopGroup[];
  /** chosen candidate index per position in `groups` */
  pick: number[];
}

const posOf = (w: Work, i: number) => w.groups[i].candidates[w.pick[i]].pos;

function pathLength(w: Work, start: Pos | null, end: Pos | null): number {
  let total = 0;
  let prev = start;
  for (let i = 0; i < w.groups.length; i++) {
    const p = posOf(w, i);
    if (prev) total += dist(prev, p);
    prev = p;
  }
  if (prev && end) total += dist(prev, end);
  return total;
}

function nearestNeighbour(groups: StopGroup[], start: Pos | null, firstGroup = 0): Work {
  const left = new Set(groups.map((_, i) => i));
  const order: number[] = [];
  const pick: number[] = [];
  let cur: Pos | null = start;
  if (!cur) {
    // No spawn chosen: start at the given group, using its first candidate.
    order.push(firstGroup);
    pick.push(0);
    left.delete(firstGroup);
    cur = groups[firstGroup].candidates[0].pos;
  }
  while (left.size) {
    let best = -1;
    let bestC = 0;
    let bestD = Infinity;
    for (const gi of left) {
      groups[gi].candidates.forEach((c, ci) => {
        const d = dist(cur!, c.pos);
        if (d < bestD) {
          bestD = d;
          best = gi;
          bestC = ci;
        }
      });
    }
    order.push(best);
    pick.push(bestC);
    left.delete(best);
    cur = groups[best].candidates[bestC].pos;
  }
  return { groups: order.map((i) => groups[i]), pick };
}

/** Re-pick each group's candidate given its neighbours. */
function improveCandidates(w: Work, start: Pos | null, end: Pos | null): boolean {
  let changed = false;
  for (let i = 0; i < w.groups.length; i++) {
    const cands = w.groups[i].candidates;
    if (cands.length < 2) continue;
    const prev = i > 0 ? posOf(w, i - 1) : start;
    const next = i < w.groups.length - 1 ? posOf(w, i + 1) : end;
    const cost = (p: Pos) => (prev ? dist(prev, p) : 0) + (next ? dist(p, next) : 0);
    let best = w.pick[i];
    let bestCost = cost(cands[best].pos);
    cands.forEach((c, ci) => {
      const cc = cost(c.pos);
      if (cc < bestCost - 1e-6) {
        best = ci;
        bestCost = cc;
      }
    });
    if (best !== w.pick[i]) {
      w.pick[i] = best;
      changed = true;
    }
  }
  return changed;
}

/** Classic 2-opt on an open path with optional fixed endpoints. */
function twoOpt(w: Work, start: Pos | null, end: Pos | null): boolean {
  const n = w.groups.length;
  let improved = false;
  let again = true;
  while (again) {
    again = false;
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = i > 0 ? posOf(w, i - 1) : start;
        const b = posOf(w, i);
        const c = posOf(w, j);
        const d = j < n - 1 ? posOf(w, j + 1) : end;
        const before = (a ? dist(a, b) : 0) + (d ? dist(c, d) : 0);
        const after = (a ? dist(a, c) : 0) + (d ? dist(b, d) : 0);
        if (after < before - 1e-6) {
          reverse(w.groups, i, j);
          reverse(w.pick, i, j);
          again = improved = true;
        }
      }
    }
  }
  return improved;
}

function reverse<T>(arr: T[], i: number, j: number) {
  while (i < j) {
    [arr[i], arr[j]] = [arr[j], arr[i]];
    i++;
    j--;
  }
}

function optimise(w: Work, start: Pos | null, end: Pos | null) {
  for (let k = 0; k < 20; k++) {
    const a = twoOpt(w, start, end);
    const b = improveCandidates(w, start, end);
    if (!a && !b) break;
  }
}

function solve(groups: StopGroup[], start: Pos | null, end: Pos | null): Work {
  if (start) {
    const w = nearestNeighbour(groups, start);
    optimise(w, start, end);
    return w;
  }
  if (end) {
    // No spawn but a known exit: a path ending at the exit with a free start is
    // the same as one starting at the exit with a free end, walked backwards.
    const w = nearestNeighbour(groups, end);
    optimise(w, end, null);
    w.groups.reverse();
    w.pick.reverse();
    return w;
  }
  // Neither end known: try every objective as the first stop, keep the shortest.
  let best: Work | null = null;
  let bestLen = Infinity;
  for (let g = 0; g < groups.length; g++) {
    const w = nearestNeighbour(groups, null, g);
    optimise(w, null, end);
    const len = pathLength(w, null, end);
    if (len < bestLen) {
      best = w;
      bestLen = len;
    }
  }
  return best!;
}

/**
 * Plan a route. `exits` are the allowed exfils; with `exitId` set that one is
 * forced, otherwise the exit giving the shortest total route is picked.
 */
export function planRoute(groups: StopGroup[], start: Pos | null, exits: ExitOption[], exitId?: string | null): PlannedRoute {
  const usable = groups.filter((g) => g.candidates.length > 0);
  const exitChoices = exitId ? exits.filter((e) => e.id === exitId) : exits;

  if (usable.length === 0) {
    // Nothing to do on the way: just the nearest exit from the spawn.
    let exit: ExitOption | null = null;
    if (start) {
      for (const e of exitChoices) if (!exit || dist(start, e.pos) < dist(start, exit.pos)) exit = e;
    }
    return { start, stops: [], exit, total: start && exit ? dist(start, exit.pos) : 0 };
  }

  let best: { w: Work; exit: ExitOption | null; len: number } | null = null;
  const tries: (ExitOption | null)[] = exitChoices.length ? exitChoices : [null];
  for (const exit of tries) {
    const w = solve(usable, start, exit?.pos ?? null);
    const len = pathLength(w, start, exit?.pos ?? null);
    if (!best || len < best.len) best = { w, exit, len };
  }
  const { w, exit, len } = best!;
  return {
    start,
    exit,
    total: len,
    stops: w.groups.map((group, i) => ({ group, candidate: w.pick[i], pos: posOf(w, i) })),
  };
}

/**
 * Stops within `radius` metres of each other, in route order, merged so the
 * map shows one number for "do these three things in the same room".
 */
export function clusterStops(stops: RouteStop[], radius = 12): RouteStop[][] {
  const out: RouteStop[][] = [];
  for (const s of stops) {
    const last = out[out.length - 1];
    if (last && dist(last[0].pos, s.pos) <= radius) last.push(s);
    else out.push([s]);
  }
  return out;
}
