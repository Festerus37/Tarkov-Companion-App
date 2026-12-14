<script lang="ts">
  import { t as _ } from '../lib/i18n/index.svelte';
  import { findMapConfig, loadLooseLoot, type LooseLoot } from '../lib/api/tarkovdev';
  import type { Task } from '../lib/api/types';
  import GameMapView from '../lib/map/GameMapView.svelte';
  import MapPicker from '../lib/components/MapPicker.svelte';
  import ExtractPanel from '../lib/components/ExtractPanel.svelte';
  import { MAP_LAYERS as LAYERS, mapMarkers, questHasMarkersOn, questMarkers, valuableLooseMarkers, type LayerId, type MarkerSpec } from '../lib/map/markers';
  import { spawnAreaMarkers, spawnAreasFor } from '../lib/planner/spawns';
  import { app } from '../lib/stores/app.svelte';
  import { bookmarks } from '../lib/stores/bookmarks.svelte';
  import { loot } from '../lib/stores/loot.svelte';
  import { href, router } from '../lib/stores/router.svelte';

  type QuestScope = 'tracked' | 'started' | 'available' | 'all';

  const mapName = $derived(router.route.parts[1]);
  // Hide duplicate variants (night factory etc.) from the picker; they share a map image.
  const pickable = $derived(
    (app.data?.maps ?? []).filter((m) => !/^(night-|infected-)|-21$|-dark$|-tutorial$/.test(m.normalizedName)).sort((a, b) => a.name.localeCompare(b.name)),
  );
  const gameMap = $derived(mapName ? app.mapsByName.get(mapName) : undefined);
  const config = $derived(gameMap ? findMapConfig(app.mapConfigs, gameMap.normalizedName) : undefined);

  // Filters live in the URL query so bookmarks keep them. Without one, the
  // last ticked filters come back (Tomas: nothing ticked on first use).
  const LAST_KEY = 'maps:lastLayers';
  const visible = $derived.by(() => {
    const show = router.route.query.show ?? localStorage.getItem(LAST_KEY) ?? '';
    return new Set<LayerId>(show.split(',').filter(Boolean) as LayerId[]);
  });
  const scope = $derived<QuestScope>((router.route.query.quests as QuestScope) ?? 'available');

  function setQuery(patch: Record<string, string>) {
    const next = { show: [...visible].join(','), quests: scope, ...patch };
    localStorage.setItem(LAST_KEY, next.show);
    router.setQuery(next);
  }
  function toggleLayer(id: LayerId) {
    const next = new Set(visible);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setQuery({ show: [...next].join(',') });
  }

  const mapQuests = $derived.by((): Task[] => {
    if (!gameMap || !app.data) return [];
    return app.data.tasks.filter((t) => {
      const s = app.questStatus(t);
      if (s === 'completed' || s === 'other-faction') return false;
      if (scope === 'tracked' && !app.trackedSet.has(t.id)) return false;
      if (scope === 'available' && s !== 'available') return false;
      if (scope === 'started' && s !== 'started') return false;
      return questHasMarkersOn(t, gameMap.id);
    });
  });

  // PMC spawn points are merged into named areas, same as the Raid Planner.
  const baseMarkers = $derived.by(() => {
    if (!gameMap) return [];
    const all = mapMarkers(gameMap);
    const areas = spawnAreaMarkers(spawnAreasFor(gameMap, config?.labels, all));
    return [...all.filter((m) => m.layer !== 'spawn-pmc'), ...areas];
  });
  // Plain pings here: quest area outlines cluttered small maps (Factory). The
  // Raid Planner still draws the area of each stop on the route.
  const qMarkers = $derived(gameMap ? questMarkers(mapQuests, gameMap, app.objectiveSet).map((m) => ({ ...m, outline: undefined })) : []);
  // Valuable loose loot: needs the items (prices) and loose-loot files, so
  // they load only once the layer is switched on.
  let loose = $state<LooseLoot | null>(null);
  const wantLoose = $derived(visible.has('loot-loose'));
  $effect(() => {
    void app.mode;
    loose = null;
  });
  $effect(() => {
    if (!wantLoose) return;
    loot.ensure();
    if (!loose) loadLooseLoot(app.mode).then((l) => (loose = l)).catch(() => {});
  });
  const looseMarkers = $derived.by(() => {
    if (!wantLoose || !gameMap || !loose || !loot.data) return [];
    return valuableLooseMarkers(loose[gameMap.id] ?? [], (id) => {
      const it = loot.byId.get(id);
      if (!it) return null;
      const flea = it.noFlea ? 0 : (it.avg24h ?? it.lastLow ?? 0);
      const trader = Math.max(0, ...it.sellTo.map((o) => o.priceRUB));
      return { value: Math.max(flea, trader), name: it.shortName || it.name };
    });
  });
  const markers = $derived([...baseMarkers, ...qMarkers, ...looseMarkers]);
  const counts = $derived.by(() => {
    const c: Partial<Record<LayerId, number>> = {};
    for (const m of markers) c[m.layer] = (c[m.layer] ?? 0) + 1;
    return c;
  });

  let selected = $state<MarkerSpec | null>(null);
  let focus = $state<string[]>([]);
  $effect(() => {
    void mapName;
    selected = null;
    focus = [];
  });

  function focusQuest(t: Task) {
    focus = qMarkers.filter((m) => m.taskId === t.id).map((m) => m.id);
  }

  const groups = [...new Set(LAYERS.map((l) => l.group))];
  // Enemy types that only exist on some maps: listed only where present.
  const OPTIONAL = new Set<LayerId>([
    'spawn-cultist',
    'spawn-raider',
    'spawn-rogue',
    'spawn-bd',
    'btr',
    'hazard',
    'switch',
    'stationary',
    'cont-stash',
    'cont-safe',
    'cont-weapon',
    'cont-tech',
    'cont-med',
    'cont-food',
  ]);
  const currentRoute = $derived(`#/${router.route.raw}`);
  const existing = $derived(bookmarks.list.find((b) => b.route === currentRoute));
  function bookmark() {
    if (existing) return bookmarks.remove(existing.id);
    const layerNames = LAYERS.filter((l) => visible.has(l.id)).map((l) => l.label.split(' ')[0]);
    bookmarks.add({
      kind: 'Maps',
      group: gameMap?.name,
      label: `${scope} quests · ${[...new Set(layerNames)].join(', ') || 'no layers'}`,
      route: currentRoute,
    });
  }
  // The data lists some bosses several times (e.g. one entry per PMC raider
  // group), so merge entries by name.
  const bosses = $derived.by(() => {
    const out = new Map<string, { name: string; chance: number; count: number }>();
    for (const b of gameMap?.bosses ?? []) {
      const name = b.boss.name;
      const e = out.get(name);
      if (e) {
        e.count++;
        e.chance = Math.max(e.chance, b.spawnChance);
      } else out.set(name, { name, chance: b.spawnChance, count: 1 });
    }
    return [...out.values()];
  });
  const isExtract = (m: MarkerSpec) => m.id.startsWith('ex:') || m.id.startsWith('tr:');
  const selectedTask = $derived(selected?.taskId ? app.tasksById.get(selected.taskId) : undefined);
</script>

{#if !gameMap}
  <div class="scroll-page">
    <h1>{_('Maps')}</h1>
    <MapPicker maps={pickable} href={(m) => href('maps', m.normalizedName)} />
  </div>
{:else}
  <div class="split">
    {#key gameMap.id}
      <GameMapView
        map={gameMap}
        {config}
        {markers}
        {visible}
        {focus}
        selected={selected?.id ?? null}
        onMarkerClick={(m) => (selected = selected?.id === m.id ? null : m)}
        fadeOtherFloors
      />
    {/key}
    {#if selected && isExtract(selected)}
      {#key selected.id}<ExtractPanel map={gameMap} marker={selected} onClose={() => (selected = null)} />{/key}
    {/if}

    <aside class="side">
      <div class="top">
        <select value={gameMap.normalizedName} onchange={(e) => router.go(href('maps', e.currentTarget.value))}>
          {#each pickable as m (m.id)}<option value={m.normalizedName}>{m.name}</option>{/each}
        </select>
        <button title={existing ? _('Remove bookmark') : _('Bookmark this map with current filters')} onclick={bookmark}>{existing ? '★' : '☆'}</button>
      </div>

      {#if selected && !isExtract(selected)}
        <div class="selected">
          <div class="sel-head">
            <b>{selected.title}</b>
            <button class="x" onclick={() => (selected = null)}>✕</button>
          </div>
          {#if selected.subtitle}<p>{selected.subtitle}</p>{/if}
          {#if selectedTask}
            <p class="muted">{selectedTask.trader.name}</p>
            <div class="row">
              <a href={href('quests', selectedTask.id)}>{_('Open quest')}</a>
              {#if selected.objectiveId}
                <label><input type="checkbox" checked={app.objectiveSet.has(selected.objectiveId)} onchange={() => app.toggleObjective(selected!.objectiveId!)} /> {_('Objective done')}</label>
              {/if}
            </div>
          {/if}
        </div>
      {/if}

      <div class="row">
        <button onclick={() => setQuery({ show: LAYERS.map((l) => l.id).join(',') })}>{_('Show all')}</button>
        <button onclick={() => setQuery({ show: '' })}>{_('Hide all')}</button>
      </div>

      {#each groups as g (g)}
        {@const shownLayers = LAYERS.filter((l) => l.group === g && ((counts[l.id] ?? 0) > 0 || !OPTIONAL.has(l.id)))}
        {#if shownLayers.length}<h4>{_(g)}</h4>{/if}
        {#each shownLayers as l (l.id)}
          <button class="layer" class:off={!visible.has(l.id)} onclick={() => toggleLayer(l.id)}>
            <span class="dot" style:background={l.color}></span>
            <span class="name">{_(l.label)}</span>
            <span class="muted">{counts[l.id] ?? 0}</span>
          </button>
        {/each}
      {/each}

      <h4>{_('Quests on this map')}</h4>
      <div class="row seg">
        {#each ['tracked', 'started', 'available', 'all'] as const as s (s)}
          <button class:on={scope === s} onclick={() => setQuery({ quests: s })}>{_(s)}</button>
        {/each}
      </div>
      {#if mapQuests.length === 0}
        <p class="muted small">
          {scope === 'tracked' ? _('No tracked quests here. Track quests from the Quests page.') : _('No quests with known locations here.')}
        </p>
      {/if}
      <ul class="quests">
        {#each mapQuests as t (t.id)}
          <li>
            <button class="link" onclick={() => focusQuest(t)}>{t.name}</button>
            <span class="muted small">{t.trader.name}</span>
            {#if app.trackedSet.has(t.id)}<span class="tag good">{_('tracked')}</span>{/if}
          </li>
        {/each}
      </ul>

      {#if gameMap.bosses?.length}
        <h4>{_('Bosses')}</h4>
        <ul class="bosses">
          {#each bosses as b (b.name)}
            <li>{b.name}{b.count > 1 ? ` ×${b.count}` : ''} <span class="muted">{Math.round(b.chance * 100)}%</span></li>
          {/each}
        </ul>
      {/if}
    </aside>
  </div>
{/if}

<style>
  .top {
    display: flex;
    gap: 6px;
    margin-bottom: 10px;
  }
  .top select {
    flex: 1;
  }
  .row {
    display: flex;
    gap: 6px;
    align-items: center;
    flex-wrap: wrap;
  }
  h4 {
    margin: 14px 0 4px;
    color: var(--accent);
    text-transform: uppercase;
    font-size: 0.75rem;
    letter-spacing: 0.08em;
  }
  .layer {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    border: none;
    background: none;
    padding: 4px 2px;
    text-align: left;
  }
  .layer .name {
    flex: 1;
  }
  .layer.off .name {
    color: var(--muted);
    text-decoration: line-through;
  }
  .layer.off .dot {
    opacity: 0.3;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 1px solid #000;
  }
  .seg button {
    text-transform: capitalize;
    padding: 3px 10px;
  }
  .seg button.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .quests,
  .bosses {
    list-style: none;
    padding: 0;
    margin: 4px 0;
  }
  .quests li {
    display: flex;
    gap: 6px;
    align-items: baseline;
    padding: 2px 0;
  }
  .link {
    border: none;
    background: none;
    padding: 0;
    text-align: left;
    color: var(--text);
  }
  .link:hover {
    color: var(--accent);
  }
  .small {
    font-size: 0.8rem;
  }
  .selected {
    border: 1px solid var(--accent);
    border-radius: 6px;
    padding: 10px;
    margin-bottom: 10px;
    background: var(--panel-2);
  }
  .selected p {
    margin: 6px 0;
  }
  .sel-head {
    display: flex;
    justify-content: space-between;
  }
  .x {
    border: none;
    background: none;
    color: var(--muted);
    padding: 0 4px;
  }
</style>
