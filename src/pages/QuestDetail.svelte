<script lang="ts">
  import SquadDots from '../lib/components/SquadDots.svelte';
  import { findMapConfig } from '../lib/api/tarkovdev';
  import type { ItemRef, Objective, Task } from '../lib/api/types';
  import GameMapView from '../lib/map/GameMapView.svelte';
  import { mapMarkers, questMarkers, type LayerId, type MarkerSpec } from '../lib/map/markers';
  import { app, questMapsAll } from '../lib/stores/app.svelte';
  import { bookmarks, cart } from '../lib/stores/bookmarks.svelte';
  import { href, router } from '../lib/stores/router.svelte';

  let { task }: { task: Task } = $props();

  const status = $derived(app.questStatus(task));
  const maps = $derived(questMapsAll(task).map((n) => app.mapsByName.get(n)).filter((m) => !!m));
  // ?m=<map index>&o=<objective id> come from the quest info page.
  let mapIdx = $state(Math.max(0, parseInt(router.route.query.m ?? '0', 10) || 0));
  const gameMap = $derived(maps[mapIdx] ?? maps[0]);
  const config = $derived(gameMap ? findMapConfig(app.mapConfigs, gameMap.normalizedName) : undefined);

  const qMarkers = $derived(gameMap ? questMarkers([task], gameMap, app.objectiveSet) : []);
  // Extracts and transits give context for where objectives are relative to exits.
  const ctxMarkers = $derived(
    gameMap ? mapMarkers(gameMap).filter((m) => m.layer.startsWith('extract') || m.layer === 'transit') : [],
  );
  const markers = $derived([...ctxMarkers, ...qMarkers]);
  const visible = new Set<LayerId>(['quest', 'extract-pmc', 'extract-shared', 'transit']);

  let focus = $state<string[]>([]);
  let selected = $state<string | null>(null);
  let wantObjective = router.route.query.o ?? '';
  $effect(() => {
    // Zoom to the objective picked on the info page, else to all of them.
    const picked = wantObjective ? qMarkers.filter((m) => m.objectiveId === wantObjective) : [];
    focus = (picked.length ? picked : qMarkers).map((m) => m.id);
    if (picked.length) selected = picked[0].id;
    wantObjective = '';
  });

  function focusObjective(o: Objective) {
    const ids = qMarkers.filter((m) => m.objectiveId === o.id).map((m) => m.id);
    if (ids.length) {
      focus = ids;
      selected = ids[0];
      return;
    }
    // Objective is on another of this quest's maps: switch to it.
    const other = maps.findIndex((m) => o.maps?.some((om) => om.id === m.id));
    if (other >= 0 && other !== mapIdx) mapIdx = other;
  }

  const objectiveHasLocation = (o: Objective) =>
    !!o.zones?.some((z) => z?.position) || !!o.possibleLocations?.some((l) => l?.positions?.length);

  const prereqs = $derived(
    task.taskRequirements.filter((r) => r.task).map((r) => ({ req: r, t: app.tasksById.get(r.task!.id) })),
  );
  const unlocks = $derived(
    (app.data?.tasks ?? []).filter((t) => t.taskRequirements.some((r) => r.task?.id === task.id)),
  );

  const keys = $derived.by(() => {
    const out = new Map<string, ItemRef>();
    for (const o of task.objectives) for (const alt of o?.requiredKeys ?? []) for (const k of alt ?? []) out.set(k.id, k);
    for (const nk of task.neededKeys ?? []) for (const k of nk.keys) out.set(k.id, k);
    return [...out.values()];
  });

  const route = $derived(href('quests', task.id));
  const bm = $derived(bookmarks.list.find((b) => b.route === route));
  function toggleBookmark() {
    if (bm) bookmarks.remove(bm.id);
    else bookmarks.add({ kind: 'Quests', group: task.trader.name, label: task.name, route });
  }

  function objectiveItems(o: Objective): ItemRef[] {
    if (o.__typename === 'TaskObjectiveItem') return o.items ?? [];
    if (o.__typename === 'TaskObjectiveMark' && o.markerItem) return [o.markerItem];
    if (o.__typename === 'TaskObjectiveUseItem') return o.useAny ?? [];
    return [];
  }
  const addToCart = (o: Objective, item: ItemRef) =>
    cart.add(item, o.__typename === 'TaskObjectiveItem' ? (o.count ?? 1) : 1, !!o.foundInRaid, `Quest: ${task.name}`);

  const onMarkerClick = (m: MarkerSpec) => (selected = m.id);
</script>

<div class="split">
  <div class="mapcol">
    {#if maps.length > 1}
      <div class="maptabs">
        {#each maps as m, i (m.id)}
          <button class:on={i === mapIdx} onclick={() => (mapIdx = i)}>{m.name}</button>
        {/each}
      </div>
    {/if}
    {#if gameMap}
      {#key gameMap.id}
        <GameMapView map={gameMap} {config} {markers} {visible} {focus} {selected} {onMarkerClick} />
      {/key}
    {:else}
      <div class="nomap muted">This quest isn't tied to a map.</div>
    {/if}
  </div>

  <aside class="side">
    <a class="back" href={href('quests', task.id)}>← Quest info</a>
    <div class="title">
      {#if task.trader.imageLink}<img src={task.trader.imageLink} alt="" width="40" height="40" />{/if}
      <div>
        <h2>{task.name}</h2>
        <div class="muted">
          {task.trader.name}{task.minPlayerLevel ? ` · level ${task.minPlayerLevel}` : ''}{task.experience ? ` · ${task.experience.toLocaleString()} XP` : ''}
        </div>
      </div>
    </div>
    <div class="tags">
      <span class="tag" class:good={status === 'available'} class:warn={status === 'locked'}>{status}</span>
      {#if task.kappaRequired}<span class="tag">Kappa</span>{/if}
      {#if task.lightkeeperRequired}<span class="tag">Lightkeeper</span>{/if}
      {#if task.factionName && task.factionName !== 'Any'}<span class="tag">{task.factionName} only</span>{/if}
    </div>

    <div class="actions">
      <button class:primary={status !== 'completed'} onclick={() => app.setCompleted(task.id)}>
        {status === 'completed' ? 'Undo complete' : 'Complete'}
      </button>
      {#if status !== 'completed'}
        <button onclick={() => app.toggleTracked(task.id)}>{app.trackedSet.has(task.id) ? 'Untrack' : 'Track'}</button>
      {/if}
      <button title="Bookmark" onclick={toggleBookmark}>{bm ? '★' : '☆'}</button>
      {#if task.wikiLink}<a href={task.wikiLink} target="_blank" rel="noreferrer">Wiki</a>{/if}
    </div>

    <h4>Objectives</h4>
    <ol class="objectives">
      {#each task.objectives.filter(Boolean) as o (o.id)}
        {@const done = app.objectiveSet.has(o.id)}
        <li class:done>
          <input type="checkbox" checked={done} onchange={() => app.toggleObjective(o.id)} title="Objective done" />
          <div class="obj">
            <button class="desc" onclick={() => focusObjective(o)} disabled={!objectiveHasLocation(o)}>
              {o.description}{o.optional ? ' (optional)' : ''}
              {#if objectiveHasLocation(o)}<span class="pin" title="Show on map">⌖</span>{/if}
              <SquadDots taskId={task.id} objectiveId={o.id} />
            </button>
            {#if o.__typename === 'TaskObjectiveQuestItem' && o.questItem}
              <div class="muted small">Quest item: {o.questItem.name}</div>
            {/if}
            {#each objectiveItems(o) as item, i (i)}
              <div class="item">
                {#if item.iconLink}<img src={item.iconLink} alt="" width="28" height="28" loading="lazy" />{/if}
                <span>{o.count && o.__typename === 'TaskObjectiveItem' ? `${o.count}× ` : ''}{item.name}</span>
                {#if o.foundInRaid}<span class="tag warn">FIR</span>{/if}
                <button class="mini" title="Add to cart" onclick={() => addToCart(o, item)}>+ Cart</button>
              </div>
            {/each}
            {#if o.requiredKeys?.length}
              <div class="muted small">
                Keys: {o.requiredKeys.map((alt) => (alt ?? []).map((k) => k.shortName ?? k.name).join(' or ')).join(', ')}
              </div>
            {/if}
          </div>
        </li>
      {/each}
    </ol>

    {#if keys.length}
      <h4>Keys needed</h4>
      <ul class="plain">
        {#each keys as k (k.id)}
          <li class="item">
            {#if k.iconLink}<img src={k.iconLink} alt="" width="28" height="28" loading="lazy" />{/if}
            {k.name}
            <button class="mini" onclick={() => cart.add(k, 1, false, `Quest: ${task.name}`)}>+ Cart</button>
          </li>
        {/each}
      </ul>
    {/if}

    {#if prereqs.length}
      <h4>Requires</h4>
      <ul class="plain">
        {#each prereqs as p, i (i)}
          <li>
            <a href={href('quests', p.req.task!.id)}>{p.req.task!.name}</a>
            <span class="muted small">{p.req.status.join('/')}</span>
            {#if p.t}<span class="tag" class:good={app.questStatus(p.t) === 'completed'}>{app.questStatus(p.t)}</span>{/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if unlocks.length}
      <h4>Unlocks</h4>
      <ul class="plain">
        {#each unlocks as u (u.id)}<li><a href={href('quests', u.id)}>{u.name}</a> <span class="muted small">{u.trader.name}</span></li>{/each}
      </ul>
    {/if}
  </aside>
</div>

<style>
  .mapcol {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .maptabs {
    display: flex;
    gap: 4px;
    padding: 6px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }
  .maptabs button.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .mapcol > :global(.map-wrap) {
    flex: 1;
  }
  .nomap {
    display: grid;
    place-items: center;
    height: 100%;
  }
  .back {
    font-size: 0.85rem;
    text-decoration: none;
  }
  .title {
    display: flex;
    gap: 10px;
    align-items: center;
    margin: 10px 0 6px;
  }
  .title h2 {
    margin: 0;
  }
  .title img {
    border-radius: 4px;
  }
  .tags {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
  }
  .actions {
    display: flex;
    gap: 6px;
    align-items: center;
    margin: 12px 0;
    flex-wrap: wrap;
  }
  h4 {
    margin: 16px 0 6px;
    color: var(--accent);
    text-transform: uppercase;
    font-size: 0.75rem;
    letter-spacing: 0.08em;
  }
  .objectives {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .objectives li {
    display: flex;
    gap: 8px;
    padding: 6px 0;
    border-bottom: 1px solid var(--line);
  }
  .objectives li.done .desc {
    color: var(--muted);
    text-decoration: line-through;
  }
  .obj {
    flex: 1;
  }
  .desc {
    border: none;
    background: none;
    padding: 0;
    text-align: left;
    color: var(--text);
  }
  .desc:disabled {
    cursor: default;
  }
  .desc:not(:disabled):hover {
    color: var(--accent);
  }
  .pin {
    color: var(--accent);
    margin-left: 4px;
  }
  .item {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-top: 4px;
  }
  .mini {
    padding: 1px 6px;
    font-size: 0.75rem;
    margin-left: auto;
  }
  .plain {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .plain li {
    padding: 3px 0;
  }
  .small {
    font-size: 0.8rem;
  }
</style>
