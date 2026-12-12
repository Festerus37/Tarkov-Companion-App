<script lang="ts">
  // Raid Planner: tracked quests on one map -> rough route spawn -> objectives -> exfil.
  // Everything lives in the side panel; the route redraws as soon as anything changes.
  // State is in the URL query so a bookmark restores the whole plan.
  import { findMapConfig, loadLooseLoot, type LooseLoot } from '../lib/api/tarkovdev';
  import type { Task } from '../lib/api/types';
  import GameMapView from '../lib/map/GameMapView.svelte';
  import MapPicker from '../lib/components/MapPicker.svelte';
  import { mapMarkers, type LayerId, type MapLine, type MarkerSpec } from '../lib/map/markers';
  import { buildPlannerInput, pmcExits, questRelevantOn } from '../lib/planner/groups';
  import { clusterStops, dist, planRoute } from '../lib/planner/route';
  import { spawnAreaMarkers, spawnAreasFor } from '../lib/planner/spawns';
  import ConfirmButton from '../lib/components/ConfirmButton.svelte';
  import ExtractPanel from '../lib/components/ExtractPanel.svelte';
  import { app } from '../lib/stores/app.svelte';
  import { bookmarks, cart } from '../lib/stores/bookmarks.svelte';
  import { href, router } from '../lib/stores/router.svelte';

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

  // ---- inputs ----
  const tracked = $derived((app.progress.tracked.map((id) => app.tasksById.get(id)).filter(Boolean) as Task[]).filter((t) => app.questStatus(t) !== 'completed'));
  const trackedHere = $derived(gameMap ? tracked.filter((t) => questRelevantOn(t, gameMap)) : []);
  const active = $derived(trackedHere.filter((t) => !skipped.has(t.id)));
  const input = $derived(gameMap ? buildPlannerInput(active, gameMap, app.objectiveSet) : null);

  const baseMarkers = $derived(gameMap ? mapMarkers(gameMap) : []);
  // Individual PMC spawn points merged into named areas (see planner/spawns.ts).
  const spawns = $derived(gameMap ? spawnAreasFor(gameMap, config?.labels, baseMarkers) : []);
  const spawn = $derived(spawns.find((s) => s.id === spawnId) ?? null);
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

  const plan = $derived(input ? planRoute(input.groups, spawn?.pos ?? null, exits, forcedExitId) : null);
  const clusters = $derived(plan ? clusterStops(plan.stops) : []);

  // ---- map drawing ----
  const lines = $derived.by((): MapLine[] => {
    if (!plan) return [];
    const pts = [...(plan.start ? [plan.start] : []), ...plan.stops.map((s) => s.pos)];
    const out: MapLine[] = [{ points: pts, color: ROUTE_COLOR }];
    const last = pts[pts.length - 1];
    if (plan.exit && last) out.push({ points: [last, plan.exit.pos], color: '#5fd35f', dashed: true });
    return out;
  });

  let looseLoot = $state<LooseLoot | null>(null);
  let looseState = $state<'idle' | 'loading' | 'error'>('idle');
  let looseError = $state('');
  $effect(() => {
    if (!showCart || looseLoot || looseState !== 'idle') return;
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
      out.push({
        id: `stop:${i}`,
        layer: 'route-stop',
        pos: first.pos,
        outline: first.group.candidates[first.candidate].outline,
        title: `${i + 1}. ${[...new Set(cl.map((s) => s.group.title))].join(' + ')}`,
        subtitle: cl.map((s) => s.group.description).join(' / '),
        taskId: first.group.taskId,
        objectiveId: first.group.objectiveId,
        badge: String(i + 1),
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
  ]);
  const visible = $derived(
    new Set<LayerId>(['spawn-pmc', 'extract-pmc', 'extract-shared', 'route-stop', 'route-alt', 'cart', ...(showBtr ? (['btr'] as LayerId[]) : [])]),
  );

  let focus = $state<string[]>([]);
  let selectedStop = $state<number | null>(null);
  $effect(() => {
    void mapName;
    focus = [];
    selectedStop = null;
  });

  // Extract / transit details slide in over the map.
  let infoMarker = $state<MarkerSpec | null>(null);
  $effect(() => {
    void gameMap?.id;
    infoMarker = null;
  });
  function openExtract(id: string | null | undefined) {
    if (!id || !gameMap) return;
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
  const selectedId = $derived(infoMarker ? infoMarker.id : selectedStop !== null ? `stop:${selectedStop}` : (spawnId ?? null));


  // ---- ticking objectives off during the raid ----
  // Ticks are real quest progress (same as the Quests page). The history makes
  // them undoable, and "Done on this map" lets you bring any of them back.
  let history = $state<string[]>([]);
  $effect(() => {
    void mapName;
    history = [];
  });
  function tick(objectiveId: string) {
    if (!app.objectiveSet.has(objectiveId)) app.toggleObjective(objectiveId);
    history = [...history, objectiveId];
  }
  function untick(objectiveId: string) {
    if (app.objectiveSet.has(objectiveId)) app.toggleObjective(objectiveId);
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
      label: `${active.length} quests${plan?.exit ? ` → ${plan.exit.name}` : ''}`,
      route: currentRoute,
    });
  }

  // Map picker: how many tracked quests each map has.
  const trackedCount = (mapNormalized: string) => {
    const m = app.mapsByName.get(mapNormalized);
    return m ? tracked.filter((t) => questRelevantOn(t, m)).length : 0;
  };
</script>

{#if !gameMap}
  <div class="scroll-page">
    <h1>Raid Planner</h1>
    <p class="muted">Pick the map you're about to play. The route uses the quests you track on the Quests page.</p>
    {#if tracked.length === 0}
      <p class="warn-box">You aren't tracking any quests yet. <a href={href('quests')}>Track some on the Quests page</a> first.</p>
    {/if}
    <MapPicker
      maps={pickable}
      href={(m) => href('planner', m.normalizedName)}
      note={(m) => {
        const n = trackedCount(m.normalizedName);
        return `${n} tracked quest${n === 1 ? '' : 's'}`;
      }}
      dim={(m) => trackedCount(m.normalizedName) === 0}
    />
  </div>
{:else}
  <div class="split">
    {#key gameMap.id}
      <GameMapView map={gameMap} {config} {markers} {visible} {focus} {lines} selected={selectedId} {onMarkerClick} />
    {/key}
    {#if infoMarker}
      {#key infoMarker.id}<ExtractPanel map={gameMap} marker={infoMarker} onClose={() => (infoMarker = null)} />{/key}
    {/if}

    <aside class="side">
      <div class="top">
        <select value={gameMap.normalizedName} onchange={(e) => router.go(href('planner', e.currentTarget.value))}>
          {#each pickable as m (m.id)}<option value={m.normalizedName}>{m.name}</option>{/each}
        </select>
        <button title={existing ? 'Remove bookmark' : 'Bookmark this plan'} onclick={bookmark}>{existing ? '★' : '☆'}</button>
      </div>

      <h4>1. Quests this raid</h4>
      {#if trackedHere.length === 0}
        <p class="muted small">No tracked quests on {gameMap.name}. <a href={href('quests')}>Track quests</a> to plan a route.</p>
      {/if}
      {#each trackedHere as t (t.id)}
        <label class="check">
          <input type="checkbox" checked={!skipped.has(t.id)} onchange={() => toggleSkip(t.id)} />
          <span>{t.name}</span>
          <span class="muted small">{t.trader.name}</span>
        </label>
      {/each}

      <h4>2. Spawn</h4>
      <select value={spawnId ?? ''} onchange={(e) => setQuery({ spawn: e.currentTarget.value || null })}>
        <option value="">Not picked yet (route starts at first objective)</option>
        {#each [...spawns].sort((a, b) => a.name.localeCompare(b.name)) as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
      </select>
      <p class="muted small">Or click a blue spawn arrow on the map once you load in.</p>

      <h4>3. Exfil</h4>
      <div class="exrow">
        <select value={exitChoice} onchange={(e) => setQuery({ exit: e.currentTarget.value === 'auto' ? null : e.currentTarget.value })}>
          <option value="auto">Auto ({requiredExit ? 'quest needs ' + requiredExit.exit.name : 'shortest route'})</option>
          {#each exits as e, i (e.id + i)}<option value={e.id}>{e.name}</option>{/each}
        </select>
        <button title="Requirements and pictures of this exfil" disabled={exitChoice === 'auto' && !plan?.exit} onclick={() => openExtract(exitChoice !== 'auto' ? exitChoice : plan?.exit?.id)}>Info</button>
      </div>
      <p class="muted small">The route doesn't check extract conditions (paid, power, co-op). Click any extract door on the map to see its requirements.</p>

      <div class="opts">
        <label class="check"><input type="checkbox" checked={showAlts} onchange={() => setQuery({ alts: showAlts ? '0' : null })} /> Show other possible spots</label>
        <label class="check">
          <input type="checkbox" checked={showCart} onchange={() => setQuery({ cart: showCart ? null : '1' })} />
          Show Cart item spawns{cart.items.length ? ` (${cart.items.length} items)` : ' (cart is empty)'}
        </label>
        {#if gameMap?.btrStops?.length}
          <label class="check">
            <input type="checkbox" checked={showBtr} onchange={() => setQuery({ btr: showBtr ? '0' : '1' })} />
            Show BTR stops{btrQuest ? ' (a tracked quest needs the BTR)' : ''}
          </label>
        {/if}
        {#if showCart && looseState === 'loading'}<p class="muted small">Loading loose loot spawns from tarkov.dev…</p>{/if}
        {#if showCart && looseState === 'error'}<p class="bad small">Couldn't load item spawns: {looseError}</p>{/if}
        {#if showCart && looseLoot && cart.items.length > 0 && cartMarkers.length === 0}
          <p class="muted small">No known loose spawns on this map for your Cart items.</p>
        {/if}
      </div>

      <div class="route-head">
        <h4>Route</h4>
        <div class="row">
          <button class="mini" disabled={history.length === 0} onclick={undo} title="Bring back the last objective you ticked">↶ Undo</button>
          {#if doneHere.length > 0}
            <ConfirmButton label="Reset route" confirmLabel="Untick {doneHere.length}?" onconfirm={resetAll} />
          {/if}
        </div>
      </div>
      {#if plan}
        <p class="summary">
          {clusters.length} stop{clusters.length === 1 ? '' : 's'}{plan.total ? ` · ~${fmt(plan.total)} straight-line` : ''}
        </p>
        <ol class="route">
          {#if spawn}
            <li class="ends"><span class="num spawn">S</span> Spawn: {spawn.name}</li>
          {/if}
          {#each clusters as cl, i (i)}
            <li id="stop-{i}" class:sel={selectedStop === i}>
              <button class="num" onclick={() => focusStop(i)} title="Show on map">{i + 1}</button>
              <div class="stop">
                {#each cl as s, j (s.group.id + j)}
                  <div class="obj">
                    <label class="check" title="Mark objective done (removes it from the route)">
                      <input type="checkbox" checked={false} onchange={() => tick(s.group.objectiveId)} />
                      <span>
                        <a href={href('quests', s.group.taskId)}>{s.group.title}</a>
                        {#if s.group.optional}<span class="tag">optional</span>{/if}
                        {#if s.group.candidates.length > 1}<span class="tag" title="This objective has several possible spots; the nearest one on the route is used">1 of {s.group.candidates.length} spots</span>{/if}
                        <br /><span class="muted small">{s.group.description}</span>
                      </span>
                    </label>
                  </div>
                {/each}
                {#if i > 0}
                  <span class="muted small leg">~{fmt(dist(clusters[i - 1][clusters[i - 1].length - 1].pos, cl[0].pos))} from previous</span>
                {/if}
              </div>
            </li>
          {/each}
          {#if plan.exit}
            <li class="ends"><span class="num exit">E</span> Exfil: <button class="link" onclick={() => openExtract(plan?.exit?.id)}>{plan.exit.name}</button></li>
          {/if}
        </ol>
      {/if}

      {#if input && input.anywhere.length > 0}
        <h4>Anywhere on {gameMap.name}</h4>
        <p class="muted small">No fixed spot, do these along the way.</p>
        <ul class="plain">
          {#each input.anywhere as a, i (a.objective.id + i)}
            <li>
              <label class="check">
                <input type="checkbox" checked={false} onchange={() => tick(a.objective.id)} />
                <span><a href={href('quests', a.task.id)}>{a.task.name}</a><br /><span class="muted small">{a.objective.description}</span></span>
              </label>
            </li>
          {/each}
        </ul>
      {/if}

      {#if doneHere.length > 0}
        <details class="done">
          <summary>Done on this map ({doneHere.length})</summary>
          <ul class="plain">
            {#each doneHere as o, i (o.objectiveId + i)}
              <li>
                <label class="check" title="Untick to put it back on the route">
                  <input type="checkbox" checked={true} onchange={() => untick(o.objectiveId)} />
                  <span><span class="struck">{o.title}</span><br /><span class="muted small">{o.description}</span></span>
                </label>
              </li>
            {/each}
          </ul>
        </details>
      {/if}

      <p class="muted small foot">Lines are straight and ignore walls, floors and locked doors. Treat the order as a suggestion.</p>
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
  .warn-box {
    border: 1px solid var(--warn);
    color: var(--warn);
    padding: 8px 12px;
    border-radius: 6px;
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
  .foot {
    margin-top: 16px;
  }
</style>
