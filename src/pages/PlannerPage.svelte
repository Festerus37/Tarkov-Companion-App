<script lang="ts" module>
  // What only lives in the page (not the URL): ticked-off undo history, looted
  // stops and the picked stop. Kept when you open a quest from the planner and
  // come back (the "back to Raid Planner" arrow), dropped when the map changes.
  let kept: { map: string; history: string[]; looted: string[]; selectedStop: number | null } | null = null;
</script>

<script lang="ts">
  import { onDestroy } from 'svelte';
  import LayerIcon from '../lib/map/LayerIcon.svelte';
  import { t as _ } from '../lib/i18n/index.svelte';
  // Raid Planner: tracked quests on one map -> rough route spawn -> objectives -> exfil.
  // Everything lives in the side panel; the route redraws as soon as anything changes.
  // State is in the URL query so a bookmark restores the whole plan.
  import { findMapConfig, loadLooseLoot, type LooseLoot } from '../lib/api/tarkovdev';
  import type { Task } from '../lib/api/types';
  import GameMapView from '../lib/map/GameMapView.svelte';
  import LocationSelect from '../lib/components/LocationSelect.svelte';
  import { LAYERS, layerById, mapMarkers, pinMarkers, looseLootMarkers, type LayerId, type MapLine, type MarkerSpec } from '../lib/map/markers';
  import { buildPlannerInput, pmcExits, questRelevantOn } from '../lib/planner/groups';
  import { clusterStops, dist } from '../lib/planner/route';
  import { DEFAULT_LENGTH, LENGTHS, LOOT_KINDS, isLoot, lootStops, planLootRoute, type LootStop } from '../lib/planner/loot';
  import { spawnAreaMarkers, spawnAreasFor } from '../lib/planner/spawns';
  import { linkTo, suggestChain, transitExit, transitLinks } from '../lib/planner/chain';
  import ConfirmButton from '../lib/components/ConfirmButton.svelte';
  import ExtractPanel from '../lib/components/ExtractPanel.svelte';
  import { app } from '../lib/stores/app.svelte';
  import { bookmarks, cart } from '../lib/stores/bookmarks.svelte';
  import { href, router } from '../lib/stores/router.svelte';
  import { isOverlayWindow } from '../lib/overlay';
  import { eft, visibleMap } from '../lib/stores/eft.svelte';
  // In the raid overlay (hotkey window) the panel is compact and has no bookmark button.
  const inOverlay = isOverlayWindow();
  // The main planner publishes what it shows (map + options) so the overlay can mirror it
  // outside a raid; the overlay publishes its map for the quest window.
  $effect(() => {
    void router.route;
    if (router.route.parts[0] !== 'planner') return;
    if (inOverlay) writeJson('overlay:map', router.route.parts[1] ?? null);
    else writeJson('planner:mainHash', location.hash);
  });
  import { pinsOn, posTuple, squad, tuplePos } from '../lib/stores/squad.svelte';
  import SquadLegend from '../lib/components/SquadLegend.svelte';
  import { loot } from '../lib/stores/loot.svelte';
  import { readJson, writeJson } from '../lib/stores/persist';

  const ROUTE_COLOR = '#f0a030';

  const mapName = $derived(router.route.parts[1]);
  const gameMap = $derived(mapName ? app.mapsByName.get(mapName) : undefined);
  const config = $derived(gameMap ? findMapConfig(app.mapConfigs, gameMap.normalizedName) : undefined);
  const pickable = $derived(
    (app.data?.maps ?? []).filter((m) => !/^(night-|infected-)|-21$|-dark$|-tutorial$/.test(m.normalizedName)).sort((a, b) => a.name.localeCompare(b.name)),
  );

  // ---- URL state ----
  const q = $derived(router.route.query);
  const spawnId = $derived(q.spawn || null);
  const exitChoice = $derived(q.exit || 'auto');
  const skipped = $derived(new Set((q.skip ?? '').split(',').filter(Boolean)));
  const showCart = $derived(q.cart === '1');
  const showAlts = $derived(q.alts !== '0');
  // BTR stops: on by default when a tracked quest involves the BTR driver.
  const btrQuest = $derived(
    app.progress.tracked.some((id) => app.tasksById.get(id)?.objectives.some((o) => /\bBTR\b/.test(o?.description ?? ''))),
  );
  const showBtr = $derived(q.btr ? q.btr === '1' : btrQuest);
  // Loot run: container kinds to visit (?loot=cont-safe,cont-weapon) and a length cap (?len=metres, 0 = none).
  const lootKinds = $derived(new Set((q.loot ?? '').split(',').filter((k): k is LayerId => (LOOT_KINDS as string[]).includes(k))));
  const lootLen = $derived(q.len !== undefined && Number.isFinite(+q.len) ? +q.len : DEFAULT_LENGTH);
  function toggleKind(k: LayerId) {
    const s = new Set(lootKinds);
    if (s.has(k)) s.delete(k);
    else s.add(k);
    setQuery({ loot: LOOT_KINDS.filter((x) => s.has(x)).join(',') });
  }

  function setQuery(patch: Record<string, string | null>) {
    const next: Record<string, string> = { ...router.route.query };
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') delete next[k];
      else next[k] = v;
    }
    router.setQuery(next);
  }
  function toggleSkip(id: string) {
    const s = new Set(skipped);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    setQuery({ skip: [...s].join(',') });
  }

  // ---- multi-map chain (?chain=customs,interchange,streets-of-tarkov) ----
  const chain = $derived((q.chain ?? '').split(',').filter(Boolean).map((n) => app.mapsByName.get(n)).filter(Boolean) as typeof pickable);
  // A suggested chain can pass the same map twice (e.g. back through Customs), so the
  // leg is told by ?leg=<index>; without it (old bookmarks) the first visit is used.
  const legIndex = $derived.by(() => {
    if (!gameMap) return -1;
    const li = Number(q.leg);
    return Number.isInteger(li) && chain[li]?.id === gameMap.id ? li : chain.findIndex((m) => m.id === gameMap.id);
  });
  const inChain = $derived(chain.length > 1 && legIndex >= 0);
  const prevMap = $derived(inChain && legIndex > 0 ? chain[legIndex - 1] : null);
  const nextMap = $derived(inChain && legIndex < chain.length - 1 ? chain[legIndex + 1] : null);
  // You arrive next to the transit that leads back where you came from.
  const arrival = $derived(gameMap && prevMap ? (linkTo(gameMap, prevMap.normalizedName) ?? null) : null);
  const departure = $derived(gameMap && nextMap ? (linkTo(gameMap, nextMap.normalizedName) ?? null) : null);
  const mapById = $derived(new Map(pickable.map((m) => [m.normalizedName, m])));
  const lastMap = $derived(inChain ? chain[chain.length - 1] : gameMap);
  // one entry per destination (a map can have two transits to the same place)
  const onward = $derived(
    lastMap
      ? transitLinks(lastMap).filter((l, i, all) => mapById.has(l.to) && !chain.some((c) => c.normalizedName === l.to) && all.findIndex((x) => x.to === l.to) === i)
      : [],
  );
  function setChain(maps: { normalizedName: string }[]) {
    setQuery({ chain: maps.length > 1 ? maps.map((m) => m.normalizedName).join(',') : null, spawn: maps.length > 1 && legIndex > 0 ? null : (q.spawn ?? null), exit: null });
  }
  function suggest() {
    if (!gameMap) return;
    const s = suggestChain(pickable, gameMap.normalizedName, tracked);
    setChain(s.chain.map((id) => mapById.get(id)!).filter(Boolean));
  }
  function addNext(toId: string) {
    const m = mapById.get(toId);
    if (!m || !gameMap) return;
    setChain([...(inChain ? chain : [gameMap]), m]);
  }
  function legHref(m: { normalizedName: string }, i: number) {
    const keep: Record<string, string> = {};
    for (const k of ['chain', 'skip', 'cart', 'alts', 'btr', 'sq', 'loot', 'len']) if (q[k]) keep[k] = q[k];
    if (i === 0 && q.spawn && legIndex === 0) keep.spawn = q.spawn;
    if (i > 0) keep.leg = String(i);
    const qs = new URLSearchParams(keep).toString();
    return href('planner', m.normalizedName) + (qs ? `?${qs}` : '');
  }
  const legStops = (m: (typeof pickable)[number]) => {
    const ts = tracked.filter((t) => questRelevantOn(t, m) && !skipped.has(t.id));
    const inp = buildPlannerInput(ts, m, doneSet);
    return inp.groups.length + inp.anywhere.length;
  };
  const legLoot = (m: (typeof pickable)[number]) => (lootKinds.size ? lootStops(mapMarkers(m), lootKinds).length : 0);
  const leftOut = $derived(
    inChain ? pickable.filter((m) => !chain.some((c) => c.id === m.id) && tracked.some((t) => questRelevantOn(t, m))) : [],
  );

  // ---- squad modes: solo, info (everyone's routes), squad (one route for all) ----
  const sqMode = $derived<'solo' | 'info' | 'squad'>(squad.session && (q.sq === 'info' || q.sq === 'squad') ? q.sq : 'solo');
  /** Who still needs a quest: me (tracked, not done) and squadmates. */
  function needers(taskId: string) {
    const out: { color: string; name: string; done: (objectiveId: string) => boolean }[] = [];
    if (app.trackedSet.has(taskId) && !app.completedSet.has(taskId)) out.push({ color: squad.color, name: 'You', done: (o) => app.objectiveSet.has(o) });
    for (const m of squad.others) if (m.tracked.has(taskId) && !m.completed.has(taskId)) out.push({ color: m.color, name: m.name, done: (o) => m.objectives.has(o) });
    return out;
  }
  const squadTaskIds = $derived([...new Set([...app.progress.tracked, ...squad.others.flatMap((m) => m.data?.tracked ?? [])])].filter((id) => needers(id).length));
  // In squad mode an objective is only skipped once everyone who needs the quest has done it.
  const doneSet = $derived.by(() => {
    if (sqMode !== 'squad') return app.objectiveSet;
    const out = new Set<string>();
    for (const id of squadTaskIds) {
      const ns = needers(id);
      for (const o of app.tasksById.get(id)?.objectives ?? []) if (o && ns.every((n) => n.done(o.id))) out.add(o.id);
    }
    return out;
  });
  const objectiveDots = (taskId: string, objectiveId: string) =>
    squad.session ? needers(taskId).filter((n) => !n.done(objectiveId)).map((n) => n.color) : undefined;

  // ---- inputs ----
  const tracked = $derived(
    sqMode === 'squad'
      ? (squadTaskIds.map((id) => app.tasksById.get(id)).filter(Boolean) as Task[])
      : (app.progress.tracked.map((id) => app.tasksById.get(id)).filter(Boolean) as Task[]).filter((t) => app.questStatus(t) !== 'completed'),
  );
  const trackedHere = $derived(gameMap ? tracked.filter((t) => questRelevantOn(t, gameMap)) : []);
  const active = $derived(trackedHere.filter((t) => !skipped.has(t.id)));
  const input = $derived(gameMap ? buildPlannerInput(active, gameMap, doneSet) : null);

  const baseMarkers = $derived(gameMap ? mapMarkers(gameMap) : []);
  // Individual PMC spawn points merged into named areas (see planner/spawns.ts).
  const spawns = $derived(gameMap ? spawnAreasFor(gameMap, config?.labels, baseMarkers) : []);
  const spawn = $derived(spawns.find((s) => s.id === spawnId) ?? null);
  // A ping at the start of a raid picks the spawn: if my fresh ping (< 2 min old) is
  // within 80 m of a PMC spawn area on this map, the route starts there (also replacing
  // a spawn left over from an earlier raid). Each ping is used once per window.
  $effect(() => {
    const pin = eft.myPin;
    if (!pin || !gameMap || visibleMap(pin.map) !== gameMap.normalizedName) return;
    if (Date.now() - pin.at > 120_000) return;
    const key = `planner:spawnPin:${inOverlay ? 'overlay' : 'main'}`;
    if (readJson<number>(key, 0) === pin.at) return;
    writeJson(key, pin.at);
    if (prevMap) {
      // arrived through a transit: start right where I pinged, if I haven't said yet
      if (!arrivalPos) setQuery({ from: `${Math.round(pin.pos.x)},${Math.round(pin.pos.y)},${Math.round(pin.pos.z)}`, spawn: null });
      return;
    }
    let best: { id: string; d: number } | null = null;
    for (const a of spawns)
      for (const p of a.points) {
        const d = Math.hypot(p.x - pin.pos.x, p.z - pin.pos.z);
        if (!best || d < best.d) best = { id: a.id, d };
      }
    if (best && best.d < 80 && best.id !== spawnId) setQuery({ spawn: best.id });
  });
  const exits = $derived(gameMap ? pmcExits(gameMap) : []);

  // A quest that says "survive and extract through X" decides the exfil in Auto mode.
  const requiredExit = $derived.by(() => {
    for (const r of input?.requiredExits ?? []) {
      const e = exits.find((x) => x.name.toLowerCase() === r.exitName.toLowerCase());
      if (e) return { exit: e, task: r.task };
    }
    return null;
  });
  const forcedExitId = $derived(exitChoice !== 'auto' ? exitChoice : (requiredExit?.exit.id ?? null));

  // After a transit the arrival point isn't fixed (Tomas): the leg waits until the player
  // says where they are: a ping (?from=x,y,z), a spawn area, or "next to the transit".
  const fromPos = $derived.by(() => {
    const v = (q.from ?? '').split(',').map(Number);
    return v.length === 3 && v.every(Number.isFinite) ? { x: v[0], y: v[1], z: v[2] } : null;
  });
  const arrivalPos = $derived(fromPos ?? (q.spawn === 'transit' ? (arrival?.pos ?? null) : (spawn?.pos ?? null)));
  const waitingArrival = $derived(!!prevMap && !arrivalPos);
  const startPos = $derived(prevMap ? arrivalPos : (spawn?.pos ?? null));
  // Loot stops on this map for the picked kinds; looted ones (ticked this raid) drop off the route.
  const lootHere = $derived(lootKinds.size ? lootStops(baseMarkers, lootKinds) : []);
  const lootCount = $derived(new Map(LOOT_KINDS.map((k) => [k, baseMarkers.filter((m) => m.layer === k).length])));
  let looted = $state<Set<string>>(new Set());
  const lootPlan = $derived(
    input && !waitingArrival
      ? departure
        ? planLootRoute(input.groups, lootHere, looted, lootLen, startPos, [transitExit(departure)], departure.markerId)
        : planLootRoute(input.groups, lootHere, looted, lootLen, startPos, forcedExitId ? exits : exits.filter((e) => !e.coop), forcedExitId)
      : null,
  );
  const plan = $derived(lootPlan?.route ?? null);
  const clusters = $derived(plan ? clusterStops(plan.stops) : []);

  // ---- map drawing ----
  const lines = $derived.by((): MapLine[] => {
    if (!plan) return [];
    const pts = [...(plan.start ? [plan.start] : []), ...plan.stops.map((s) => s.pos)];
    const out: MapLine[] = [];
    // Info mode: squadmates' latest planned routes on this map, in their colours.
    if (sqMode === 'info' && gameMap) {
      for (const m of squad.others) {
        const r = m.data?.route;
        if (r && r.map === gameMap.normalizedName && r.pts.length > 1) out.push({ points: r.pts.map(tuplePos), color: m.color, weight: 3 });
      }
    }
    out.push({ points: pts, color: sqMode === 'info' ? squad.color : ROUTE_COLOR });
    const last = pts[pts.length - 1];
    if (plan.exit && last) out.push({ points: [last, plan.exit.pos], color: '#5fd35f', dashed: true });
    return out;
  });

  // Share my route with the squad (Info mode on their side).
  $effect(() => {
    if (!squad.session) return;
    const pts = plan ? [...(plan.start ? [plan.start] : []), ...plan.stops.map((s) => s.pos), ...(plan.exit ? [plan.exit.pos] : [])] : [];
    squad.myRoute = gameMap && pts.length > 1 ? { map: gameMap.normalizedName, pts: pts.map(posTuple) } : null;
  });

  // Extra map layers (same as the Maps page), remembered across raids.
  const EXTRA_IDS: LayerId[] = [
    'extract-scav',
    'spawn-scav',
    'spawn-sniper',
    'spawn-boss',
    'lock',
    'loot-loose',
    'cont-stash',
    'cont-safe',
    'cont-weapon',
    'loot-weapon',
    'cont-pc',
    'cont-tech',
    'cont-med',
    'cont-food',
    'cont-bag',
    'cont-furniture',
    'cont-crate',
    'cont-body',
    'container',
    'switch',
    'stationary',
    'hazard',
  ];
  let extra = $state<Set<LayerId>>(new Set(readJson<LayerId[]>('planner:layers', [])));
  function toggleExtra(id: LayerId) {
    const s = new Set(extra);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    extra = s;
    writeJson('planner:layers', [...s]);
  }
  let layersOpen = $state(false);
  $effect(() => {
    if (extra.has('loot-loose') || extra.has('loot-weapon')) loot.ensure();
  });
  const valuableMarkers = $derived.by(() => {
    if (!(extra.has('loot-loose') || extra.has('loot-weapon')) || !gameMap || !looseLoot || !loot.data) return [];
    return looseLootMarkers(looseLoot[gameMap.id] ?? [], (id) => loot.looseInfo(id), { valuable: extra.has('loot-loose'), weapon: extra.has('loot-weapon') });
  });

  let looseLoot = $state<LooseLoot | null>(null);
  let looseState = $state<'idle' | 'loading' | 'error'>('idle');
  let looseError = $state('');
  $effect(() => {
    if (!(showCart || extra.has('loot-loose') || extra.has('loot-weapon')) || looseLoot || looseState !== 'idle') return;
    looseState = 'loading';
    loadLooseLoot(app.mode)
      .then((l) => {
        looseLoot = l;
        looseState = 'idle';
      })
      .catch((e) => {
        looseError = e instanceof Error ? e.message : String(e);
        looseState = 'error';
      });
  });

  const cartMarkers = $derived.by((): MarkerSpec[] => {
    if (!showCart || !looseLoot || !gameMap) return [];
    const wanted = new Map(cart.items.map((c) => [c.item.id, c.item.shortName ?? c.item.name]));
    if (!wanted.size) return [];
    const out: MarkerSpec[] = [];
    (looseLoot[gameMap.id] ?? []).forEach((spot, i) => {
      const names = spot.items.filter((id) => wanted.has(id)).map((id) => wanted.get(id)!);
      if (!names.length) return;
      out.push({ id: `cart:${i}`, layer: 'cart', pos: spot.pos, title: names.join(', '), subtitle: 'Possible loose spawn (not guaranteed)', radius: 4 });
    });
    return out;
  });

  const routeMarkers = $derived.by((): MarkerSpec[] => {
    const out: MarkerSpec[] = [];
    clusters.forEach((cl, i) => {
      const first = cl[0];
      const allLoot = cl.every((s) => isLoot(s.group));
      out.push({
        id: `stop:${i}`,
        layer: 'route-stop',
        pos: first.pos,
        outline: first.group.candidates[first.candidate].outline,
        title: `${i + 1}. ${[...new Set(cl.map((s) => s.group.title))].join(' + ')}`,
        subtitle: cl.map((s) => s.group.description).filter(Boolean).join(' / ') || undefined,
        taskId: first.group.taskId || undefined,
        objectiveId: isLoot(first.group) ? undefined : first.group.objectiveId,
        badge: String(i + 1),
        color: allLoot && isLoot(first.group) ? layerById[first.group.main].color : undefined,
        dots: isLoot(first.group) ? undefined : objectiveDots(first.group.taskId, first.group.objectiveId),
      });
    });
    if (showAlts) {
      for (const s of plan?.stops ?? []) {
        s.group.candidates.forEach((c, ci) => {
          if (ci === s.candidate) return;
          out.push({
            id: `alt:${s.group.id}:${ci}`,
            layer: 'route-alt',
            pos: c.pos,
            title: s.group.title,
            subtitle: `Other possible spot: ${s.group.description}`,
            taskId: s.group.taskId,
            radius: 4,
          });
        });
      }
    }
    return out;
  });

  // Once you've picked your spawn the others fade out, so the route stands out.
  // They stay clickable in case you picked the wrong one.
  const spawnMarkers = $derived(
    spawnAreaMarkers(spawns, spawnId ? 'click to switch your spawn here' : 'click to start the route here').map((m) =>
      spawnId && m.id !== spawnId ? { ...m, color: '#3d5266', radius: 4 } : m,
    ),
  );
  const markers = $derived([
    ...baseMarkers.filter((m) => m.layer !== 'spawn-pmc'),
    ...spawnMarkers,
    ...cartMarkers,
    ...routeMarkers,
    ...valuableMarkers,
    ...pinMarkers(pinsOn(gameMap?.normalizedName ?? '')),
  ]);
  const visible = $derived(
    new Set<LayerId>([
      'spawn-pmc',
      'extract-pmc',
      'extract-shared',
      'route-stop',
      'route-alt',
      'cart',
      'pin',
      ...(showBtr ? (['btr'] as LayerId[]) : []),
      ...(inChain ? (['transit'] as LayerId[]) : []),
      ...lootKinds,
      ...extra,
    ]),
  );

  let focus = $state<string[]>([]);
  let selectedStop = $state<number | null>(null);
  $effect(() => {
    void mapName;
    focus = [];
    // (no map = Select location screen: mapName and an empty stash are both undefined/null)
    selectedStop = kept && mapName && kept.map === mapName ? kept.selectedStop : null;
  });

  // Extract / transit details slide in over the map.
  let infoMarker = $state<MarkerSpec | null>(null);
  $effect(() => {
    void gameMap?.id;
    infoMarker = null;
  });
  function openExtract(id: string | null | undefined) {
    if (!id || !gameMap) return;
    // second click on Info closes it again
    if (infoMarker?.id === `ex:${id}`) return void (infoMarker = null);
    infoMarker = mapMarkers(gameMap).find((m) => m.id === `ex:${id}`) ?? null;
  }
  function onMarkerClick(m: MarkerSpec) {
    if (m.id.startsWith('ex:') || m.id.startsWith('tr:')) infoMarker = infoMarker?.id === m.id ? null : m;
    else if (m.layer === 'spawn-pmc') setQuery({ spawn: m.id === spawnId ? null : m.id });
    else if (m.id.startsWith('stop:')) {
      selectedStop = +m.id.slice(5);
      document.getElementById(`stop-${selectedStop}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
  function focusStop(i: number) {
    selectedStop = i;
    focus = [`stop:${i}`];
  }
  const selectedId = $derived(
    infoMarker ? infoMarker.id : selectedStop !== null ? `stop:${selectedStop}` : (departure?.markerId ?? spawnId ?? null),
  );


  // ---- ticking objectives off during the raid ----
  // Ticks are real quest progress (same as the Quests page). The history makes
  // them undoable, and "Done on this map" lets you bring any of them back.
  let history = $state<string[]>([]);
  $effect(() => {
    const m = mapName;
    const k = kept && m && kept.map === m ? kept : null;
    history = k ? k.history : [];
    looted = new Set(k ? k.looted : []);
    kept = null;
  });
  onDestroy(() => {
    if (!inOverlay && mapName) kept = { map: mapName, history: [...history], looted: [...looted], selectedStop };
  });
  // Loot stops ("loot:...") are only marked looted for this raid, never saved as progress.
  function tick(objectiveId: string) {
    if (objectiveId.startsWith('loot:')) looted = new Set([...looted, objectiveId]);
    else if (!app.objectiveSet.has(objectiveId)) app.toggleObjective(objectiveId);
    history = [...history, objectiveId];
  }
  function untick(objectiveId: string) {
    if (objectiveId.startsWith('loot:')) looted = new Set([...looted].filter((id) => id !== objectiveId));
    else if (app.objectiveSet.has(objectiveId)) app.toggleObjective(objectiveId);
    history = history.filter((id) => id !== objectiveId);
  }
  function undo() {
    const last = history[history.length - 1];
    if (last) untick(last);
  }
  // Objectives of this raid's quests that are already ticked on this map.
  const doneHere = $derived.by(() => {
    if (!gameMap) return [];
    const all = buildPlannerInput(active, gameMap, new Set());
    return [
      ...all.groups.map((g) => ({ objectiveId: g.objectiveId, taskId: g.taskId, title: g.title, description: g.description })),
      ...all.anywhere.map((a) => ({ objectiveId: a.objective.id, taskId: a.task.id, title: a.task.name, description: a.objective.description })),
    ].filter((o) => app.objectiveSet.has(o.objectiveId));
  });
  function resetAll() {
    for (const o of doneHere) untick(o.objectiveId);
    looted = new Set();
    history = [];
  }
  const fmt = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);

  // ---- bookmarks ----
  const currentRoute = $derived(`#/${router.route.raw}`);
  const existing = $derived(bookmarks.list.find((b) => b.route === currentRoute));
  function bookmark() {
    if (existing) return bookmarks.remove(existing.id);
    bookmarks.add({
      kind: 'Raid Planner',
      group: gameMap?.name,
      label: inChain
        ? chain.map((m) => m.name).join(' → ')
        : `${active.length} quests${lootKinds.size ? ' + loot run' : ''}${plan?.exit ? ` → ${plan.exit.name}` : ''}`,
      route: currentRoute,
    });
  }

  // Map picker: how many tracked quests each map has.
  const trackedCount = (mapNormalized: string) => {
    const m = app.mapsByName.get(mapNormalized);
    return m ? tracked.filter((t) => questRelevantOn(t, m)).length : 0;
  };
</script>

<!-- Quest names link to the quest page; in the raid overlay they do nothing
     (preventDefault also stops the click ticking the objective's checkbox). -->
{#snippet questName(id: string, name: string)}
  {#if inOverlay}<span role="presentation" onclick={(e) => e.preventDefault()}>{name}</span>{:else}<a href={href('quests', id)}>{name}</a>{/if}
{/snippet}

{#if !gameMap}
  <LocationSelect maps={pickable} href={(m) => href('planner', m.normalizedName)} count={(m) => trackedCount(m.normalizedName)} />
{:else}
  <div class="split">
    {#key gameMap.id}
      <GameMapView map={gameMap} {config} {markers} {visible} {focus} {lines} selected={selectedId} {onMarkerClick} viewKey={inOverlay ? undefined : `planner:${gameMap.id}`} />
    {/key}
    {#if infoMarker}
      {#key infoMarker.id}<ExtractPanel map={gameMap} marker={infoMarker} onClose={() => (infoMarker = null)} />{/key}
    {/if}

    <aside class="side" data-tour="planner-side">
      <div class="top">
        <a class="back" href={href('planner')} title={_('Back to Select location')}>←</a>
        <select value={gameMap.normalizedName} onchange={(e) => router.go(href('planner', e.currentTarget.value))}>
          {#each pickable as m (m.id)}<option value={m.normalizedName}>{m.name}</option>{/each}
        </select>
        {#if !inOverlay}<button title={existing ? _('Remove bookmark') : _('Bookmark this plan')} onclick={bookmark}>{existing ? '★' : '☆'}</button>{/if}
      </div>

      <div class="chainbox">
        {#if inChain}
          <div class="chain">
            {#each chain as m, i (i)}
              {#if i}<span class="arr">→</span>{/if}
              <a class="leg" class:cur={i === legIndex} href={legHref(m, i)} title="{legStops(m)} {_('objectives on')} {m.name}">
                <b>{i + 1}</b> {m.name} <small>{[legStops(m) ? `${legStops(m)} obj` : '', legLoot(m) ? `${legLoot(m)} loot` : ''].filter(Boolean).join(' · ') || 'pass'}</small>
              </a>
            {/each}
          </div>
          <div class="chainrow">
            {#if onward.length}
              <select value="" onchange={(e) => { addNext(e.currentTarget.value); e.currentTarget.value = ''; }}>
                <option value="">{_('+ Add a map after')} {lastMap?.name}</option>
                {#each onward as l (l.to)}<option value={l.to}>{mapById.get(l.to)?.name}{l.storyOnly ? ' (story only)' : ''}</option>{/each}
              </select>
            {/if}
            <button class="mini" onclick={() => setChain([])}>{_('Single map')}</button>
          </div>
          {#if leftOut.length}
            <p class="muted small">{_('Not reachable in this chain:')} {leftOut.map((m) => m.name).join(', ')}{_('. Plan')} {leftOut.length === 1 ? 'it' : 'them'} {_('as a separate raid.')}</p>
          {/if}
        {:else}
          <div class="chainrow">
            <button class="mini" onclick={suggest} title={_('Chain the maps of your tracked quests through transits, starting here')}>{_('Plan across maps')}</button>
            {#if onward.length}
              <select value="" onchange={(e) => { addNext(e.currentTarget.value); e.currentTarget.value = ''; }}>
                <option value="">{_('Continue through a transit…')}</option>
                {#each onward as l (l.to)}<option value={l.to}>{mapById.get(l.to)?.name}{l.storyOnly ? ' (story only)' : ''}</option>{/each}
              </select>
            {/if}
          </div>
        {/if}
      </div>

      {#if squad.session}
        <div class="sqmode" role="group" aria-label={_('Squad mode')}>
          {#each [['solo', 'Solo'], ['info', 'Info'], ['squad', 'Squad']] as [id, label] (id)}
            <button class:on={sqMode === id} onclick={() => setQuery({ sq: id === 'solo' ? null : id })}>{_(label)}</button>
          {/each}
        </div>
        <SquadLegend dim={sqMode === 'info' ? squad.others.filter((m) => m.data?.route?.map !== gameMap.normalizedName).map((m) => m.id) : []} />
      {/if}

      <h4>{_('1. Quests this raid')}</h4>
      {#if trackedHere.length === 0}
        <p class="muted small">{_('No tracked quests on')} {gameMap.name}. <a href={href('quests')}>{_('Track quests')}</a> {_('to plan a route.')}</p>
      {/if}
      {#each trackedHere as t (t.id)}
        <label class="check">
          <input type="checkbox" checked={!skipped.has(t.id)} onchange={() => toggleSkip(t.id)} />
          <span>{t.name}</span>
          {#if squad.session}<span class="nd">{#each needers(t.id) as n (n.name)}<i style="background:{n.color}" title={n.name}></i>{/each}</span>{/if}
          <span class="muted small">{t.trader.name}</span>
        </label>
      {/each}

      <h4>{_('2. Loot run')}</h4>
      {#if LOOT_KINDS.every((k) => !lootCount.get(k))}
        <p class="muted small">{_('No container data for')} {gameMap.name}.</p>
      {:else}
        <div class="layers kinds">
          {#each LOOT_KINDS.filter((k) => lootCount.get(k)) as k (k)}
            <label class="check">
              <input type="checkbox" checked={lootKinds.has(k)} onchange={() => toggleKind(k)} />
              <LayerIcon layer={k} color={layerById[k].color} /><span>{_(layerById[k].label)}</span><span class="n">{lootCount.get(k)}</span>
            </label>
          {/each}
        </div>
        {#if lootKinds.size}
          <div class="exrow lootlen">
            <span class="small">{_('Max route')}</span>
            <select value={String(lootLen)} onchange={(e) => setQuery({ len: e.currentTarget.value === String(DEFAULT_LENGTH) ? null : e.currentTarget.value })}>
              {#each LENGTHS as l (l)}<option value={String(l)}>{l ? `${l / 1000} km` : _('No limit')}</option>{/each}
            </select>
            {#if lootPlan && lootPlan.total}<span class="muted small">{lootPlan.kept}/{lootPlan.total} {_('stops')}</span>{/if}
          </div>
        {/if}
      {/if}

      {#if prevMap}
        <h4>{_('3. Arrive')}</h4>
        <p class="small">{_('Through the transit from')} <a href={legHref(prevMap, legIndex - 1)}>{prevMap.name}</a></p>
        <select value={fromPos ? 'ping' : (q.spawn ?? '')} onchange={(e) => setQuery({ spawn: e.currentTarget.value === 'ping' ? null : e.currentTarget.value || null, from: e.currentTarget.value === 'ping' ? (q.from ?? null) : null })}>
          <option value="">{_('Where did you arrive? (screenshot or pick)')}</option>
          {#if fromPos}<option value="ping">{_('Where I pinged')}</option>{/if}
          {#if arrival}<option value="transit">{_('Next to the transit back to')} {prevMap.name}</option>{/if}
          {#each [...spawns].sort((a, b) => a.name.localeCompare(b.name)) as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
        </select>
        {#if waitingArrival}<p class="warn small">{_('Take a screenshot in game or pick a spot: the route starts there.')}</p>{/if}
      {:else}
      <h4>{_('3. Spawn')}</h4>
      <select value={spawnId ?? ''} onchange={(e) => setQuery({ spawn: e.currentTarget.value || null })}>
        <option value="">{_('Not picked yet (route starts at first objective)')}</option>
        {#each [...spawns].sort((a, b) => a.name.localeCompare(b.name)) as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
      </select>
      {/if}

      {#if nextMap}
        <h4>{_('4. Leave')}</h4>
        {#if departure}
          <p class="small">{departure.name}{_(', then continue on')} <a href={legHref(nextMap, legIndex + 1)}>{nextMap.name} →</a></p>
          {#if departure.conditions}<p class="muted small">{departure.conditions}</p>{/if}
        {:else}
          <p class="bad small">{_('No transit from')} {gameMap.name} {_('to')} {nextMap.name}.</p>
        {/if}
      {:else}
      <h4>{_('4. Exfil')}</h4>
      <div class="exrow">
        <select value={exitChoice} onchange={(e) => setQuery({ exit: e.currentTarget.value === 'auto' ? null : e.currentTarget.value })}>
          <option value="auto">{_('Auto (')}{requiredExit ? 'quest needs ' + requiredExit.exit.name : 'shortest route'})</option>
          {#each exits as e, i (e.id + i)}<option value={e.id}>{e.name}</option>{/each}
        </select>
        <button title={_('Requirements and pictures of this exfil')} disabled={exitChoice === 'auto' && !plan?.exit} onclick={() => openExtract(exitChoice !== 'auto' ? exitChoice : plan?.exit?.id)}>{_('Info')}</button>
      </div>
      {/if}

      <div class="opts">
        <label class="check"><input type="checkbox" checked={showAlts} onchange={() => setQuery({ alts: showAlts ? '0' : null })} /> {_('Show other possible spots')}</label>
        <label class="check">
          <input type="checkbox" checked={showCart} onchange={() => setQuery({ cart: showCart ? null : '1' })} />
          {_('Show Cart item spawns')}{cart.items.length ? ` (${cart.items.length} items)` : ' (cart is empty)'}
        </label>
        {#if gameMap?.btrStops?.length}
          <label class="check">
            <input type="checkbox" checked={showBtr} onchange={() => setQuery({ btr: showBtr ? '0' : '1' })} />
            {_('Show BTR stops')}{btrQuest ? ' (a tracked quest needs the BTR)' : ''}
          </label>
        {/if}
        <button class="mini layers-btn" onclick={() => (layersOpen = !layersOpen)}>{layersOpen ? '▾' : '▸'} {_('More map layers')}{extra.size ? ` (${extra.size})` : ''}</button>
        {#if layersOpen}
          <div class="layers">
            {#each LAYERS.filter((l) => EXTRA_IDS.includes(l.id) && (l.id === 'loot-loose' || l.id === 'loot-weapon' || baseMarkers.some((m) => m.layer === l.id))) as l (l.id)}
              <label class="check"><input type="checkbox" checked={extra.has(l.id)} onchange={() => toggleExtra(l.id)} /><LayerIcon layer={l.id} color={l.color} />{_(l.label)}</label>
            {/each}
          </div>
        {/if}
        {#if showCart && looseState === 'loading'}<p class="muted small">{_('Loading loose loot spawns from tarkov.dev…')}</p>{/if}
        {#if showCart && looseState === 'error'}<p class="bad small">{_('Couldn\'t load item spawns:')} {looseError}</p>{/if}
        {#if showCart && looseLoot && cart.items.length > 0 && cartMarkers.length === 0}
          <p class="muted small">{_('No known loose spawns on this map for your Cart items.')}</p>
        {/if}
      </div>

      <div class="route-head">
        <h4>{_('Route')}</h4>
        <div class="row">
          <button class="mini" disabled={history.length === 0} onclick={undo} title={_('Bring back the last objective you ticked')}>{_('↶ Undo')}</button>
          {#if doneHere.length + looted.size > 0}
            <ConfirmButton label="Reset route" confirmLabel="Untick {doneHere.length + looted.size}?" onconfirm={resetAll} />
          {/if}
        </div>
      </div>
      {#if plan}
        <p class="summary">
          {clusters.length} {_('stop')}{clusters.length === 1 ? '' : 's'}{plan.total ? ` · ~${fmt(plan.total)} straight-line` : ''}
        </p>
        <ol class="route">
          {#if prevMap}
            <li class="ends"><span class="num spawn">S</span> {_('Arrive from')} {prevMap.name}</li>
          {:else if spawn}
            <li class="ends"><span class="num spawn">S</span> {_('Spawn:')} {spawn.name}</li>
          {/if}
          {#each clusters as cl, i (i)}
            <li id="stop-{i}" class:sel={selectedStop === i}>
              <button class="num" onclick={() => focusStop(i)} title={_('Show on map')}>{i + 1}</button>
              <div class="stop">
                {#each cl as s, j (s.group.id + j)}
                  {#if isLoot(s.group)}
                    {@const g = s.group as LootStop}
                    <div class="obj">
                      <label class="check" title={_('Looted (removes it from the route)')}>
                        <input type="checkbox" checked={false} onchange={() => tick(g.id)} />
                        <LayerIcon layer={g.main} color={layerById[g.main].color} />
                        <span>{g.title}</span>
                      </label>
                    </div>
                  {:else}
                  <div class="obj">
                    <label class="check" title={_('Mark objective done (removes it from the route)')}>
                      <input type="checkbox" checked={false} onchange={() => tick(s.group.objectiveId)} />
                      <span>
                        {@render questName(s.group.taskId, s.group.title)}
                        {#if s.group.optional}<span class="tag">{_('optional')}</span>{/if}
                        {#if s.group.candidates.length > 1}<span class="tag" title={_('This objective has several possible spots; the nearest one on the route is used')}>{_('1 of')} {s.group.candidates.length} {_('spots')}</span>{/if}
                        <br /><span class="muted small">{s.group.description}</span>
                      </span>
                    </label>
                  </div>
                  {/if}
                {/each}
                {#if i > 0}
                  <span class="muted small leg">~{fmt(dist(clusters[i - 1][clusters[i - 1].length - 1].pos, cl[0].pos))} {_('from previous')}</span>
                {/if}
              </div>
            </li>
          {/each}
          {#if departure && nextMap}
            <li class="ends"><span class="num transit">T</span> <a href={legHref(nextMap, legIndex + 1)}>{departure.name} {_('→ leg')} {legIndex + 2}</a></li>
          {:else if plan.exit}
            <li class="ends"><span class="num exit">E</span> {_('Exfil:')} <button class="link" onclick={() => openExtract(plan?.exit?.id)}>{plan.exit.name}</button></li>
          {/if}
        </ol>
      {/if}

      {#if input && input.anywhere.length > 0}
        <h4>{_('Anywhere on')} {gameMap.name}</h4>
        <p class="muted small">{_('No fixed spot, do these along the way.')}</p>
        <ul class="plain">
          {#each input.anywhere as a, i (a.objective.id + i)}
            <li>
              <label class="check">
                <input type="checkbox" checked={false} onchange={() => tick(a.objective.id)} />
                <span>{@render questName(a.task.id, a.task.name)}<br /><span class="muted small">{a.objective.description}</span></span>
              </label>
            </li>
          {/each}
        </ul>
      {/if}

      {#if doneHere.length > 0}
        <details class="done">
          <summary>{_('Done on this map (')}{doneHere.length})</summary>
          <ul class="plain">
            {#each doneHere as o, i (o.objectiveId + i)}
              <li>
                <label class="check" title={_('Untick to put it back on the route')}>
                  <input type="checkbox" checked={true} onchange={() => untick(o.objectiveId)} />
                  <span><span class="struck">{o.title}</span><br /><span class="muted small">{o.description}</span></span>
                </label>
              </li>
            {/each}
          </ul>
        </details>
      {/if}

    </aside>
  </div>
{/if}

<style>
  .link {
    border: none;
    background: none;
    padding: 0;
    color: var(--accent);
    text-decoration: underline dotted;
  }
  .exrow {
    display: flex;
    gap: 6px;
  }
  .exrow select {
    flex: 1;
    min-width: 0;
  }
  .back {
    display: grid;
    place-items: center;
    width: 32px;
    flex: none;
    border: 1px solid var(--line);
    border-radius: 4px;
    color: var(--text);
    text-decoration: none;
    font-size: 1.1rem;
  }
  .back:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .top {
    display: flex;
    gap: 6px;
    margin-bottom: 4px;
  }
  .top select,
  .side > select {
    flex: 1;
    width: 100%;
  }
  h4 {
    margin: 14px 0 4px;
    color: var(--accent);
    text-transform: uppercase;
    font-size: 0.75rem;
    letter-spacing: 0.08em;
  }
  .check {
    display: flex;
    gap: 6px;
    align-items: flex-start;
    padding: 2px 0;
    cursor: pointer;
  }
  .check input {
    margin-top: 3px;
  }
  .opts {
    margin-top: 10px;
  }
  .kinds .check {
    align-items: center;
    font-size: 0.85rem;
  }
  .kinds .check input {
    margin-top: 0;
  }
  .kinds .n {
    margin-left: auto;
    color: var(--muted);
    font-size: 0.72rem;
  }
  .lootlen {
    align-items: center;
    margin-top: 6px;
  }
  .lootlen select {
    flex: 1;
  }
  .layers-btn {
    margin-top: 6px;
  }
  .layers {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0 8px;
    margin-top: 4px;
  }
  .small {
    font-size: 0.8rem;
  }
  .bad {
    color: var(--bad);
  }
  .summary {
    margin: 2px 0 6px;
  }
  .route {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .route li {
    display: flex;
    gap: 8px;
    padding: 6px 4px;
    border-bottom: 1px solid var(--line);
    border-radius: 4px;
  }
  .route li.sel {
    background: var(--panel-2);
    outline: 1px solid var(--accent);
  }
  .route li.ends {
    align-items: center;
  }
  .num {
    flex: none;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border-radius: 50%;
    background: #f0a030;
    color: #111;
    border: 1px solid #111;
    font-weight: 700;
    font-size: 0.75rem;
  }
  .num.spawn {
    background: #66b3ff;
  }
  .num.exit {
    background: #5fd35f;
  }
  .num.transit {
    background: #b48cff;
  }
  .chainbox {
    margin: 8px 0 2px;
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--panel-2);
  }
  .chain {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    margin-bottom: 6px;
  }
  .arr {
    color: var(--muted);
  }
  .leg {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 7px;
    border: 1px solid var(--line);
    border-radius: 3px;
    color: var(--text);
    text-decoration: none;
    font-size: 0.82rem;
  }
  .leg b {
    color: #b48cff;
  }
  .leg small {
    color: var(--muted);
    font-size: 0.7rem;
  }
  .leg.cur {
    border-color: var(--accent);
    background: rgba(201, 182, 120, 0.15);
  }
  .chainrow {
    display: flex;
    gap: 6px;
  }
  .chainrow select {
    flex: 1;
    min-width: 0;
  }
  .stop {
    flex: 1;
    min-width: 0;
  }
  .obj + .obj {
    margin-top: 4px;
  }
  .leg {
    display: block;
    margin-top: 2px;
  }
  .tag {
    font-size: 0.7rem;
    padding: 0 5px;
    margin-left: 4px;
    border: 1px solid var(--line);
    border-radius: 3px;
    color: var(--muted);
  }
  .plain {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .route-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 6px;
  }
  .route-head .row {
    display: flex;
    gap: 4px;
  }
  .route-head :global(button) {
    font-size: 0.78rem;
    padding: 2px 8px;
  }
  .done {
    margin-top: 12px;
  }
  .done summary {
    cursor: pointer;
    color: var(--muted);
  }
  .struck {
    text-decoration: line-through;
    color: var(--muted);
  }
  .sqmode {
    display: flex;
    margin: 4px 0 8px;
  }
  .sqmode button {
    flex: 1;
    border-radius: 0;
    padding: 4px 0;
  }
  .sqmode button:first-child {
    border-radius: 4px 0 0 4px;
  }
  .sqmode button:last-child {
    border-radius: 0 4px 4px 0;
  }
  .sqmode button + button {
    margin-left: -1px;
  }
  .sqmode button.on {
    background: var(--accent);
    color: #111;
    border-color: var(--accent);
  }
  .nd {
    display: inline-flex;
    gap: 2px;
  }
  .nd i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .warn {
    color: var(--warn);
  }
</style>
