<script lang="ts">
  // Loot (draft): in-game handbook category tree, items with flea/trader prices,
  // what quests need them, and where they spawn loose. #/loot/<itemId> opens an item.
  import { findMapConfig, loadItems, loadLooseLoot, type LooseLoot, type LootData } from '../lib/api/tarkovdev';
  import type { LootItem } from '../lib/api/fetchers';
  import GameMapView from '../lib/map/GameMapView.svelte';
  import type { LayerId, MarkerSpec } from '../lib/map/markers';
  import { app, isHiddenMap } from '../lib/stores/app.svelte';
  import { cart } from '../lib/stores/bookmarks.svelte';
  import { href, router } from '../lib/stores/router.svelte';
  import { squad } from '../lib/stores/squad.svelte';

  const ASSETS = 'https://assets.tarkov.dev';
  let data = $state<LootData | null>(null);
  let err = $state('');
  let loading = $state(false);
  let loadedMode = '';
  $effect(() => {
    const mode = app.mode;
    if (loadedMode === mode) return;
    loadedMode = mode;
    data = null;
    loading = true;
    err = '';
    loadItems(mode)
      .then((r) => mode === app.mode && (data = r.data))
      .catch((e) => (err = e instanceof Error ? e.message : String(e)))
      .finally(() => (loading = false));
  });

  // ---- category tree ----
  const q = $derived(router.route.query);
  const catId = $derived(q.cat ?? '');
  const search = $derived(q.q ?? '');
  const sort = $derived(q.sort ?? 'slot');
  function setQuery(patch: Record<string, string | null>) {
    const next: Record<string, string> = { ...router.route.query };
    for (const [k, v] of Object.entries(patch)) {
      if (!v) delete next[k];
      else next[k] = v;
    }
    router.setQuery(next);
  }
  const children = $derived.by(() => {
    const m = new Map<string | null, LootData['categories']>();
    for (const c of data?.categories ?? []) {
      const k = c.parent && data!.categories.some((x) => x.id === c.parent) ? c.parent : null;
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    for (const list of m.values()) list.sort((a, b) => a.name.localeCompare(b.name));
    return m;
  });
  const parentOf = $derived(new Map((data?.categories ?? []).map((c) => [c.id, c.parent])));
  const catName = $derived(new Map((data?.categories ?? []).map((c) => [c.id, c.name])));
  /** Category and all its ancestors. */
  function chain(id: string): string[] {
    const out: string[] = [];
    let cur: string | null | undefined = id;
    while (cur && !out.includes(cur)) {
      out.push(cur);
      cur = parentOf.get(cur);
    }
    return out;
  }
  const inCat = (it: LootItem, id: string) => it.categories.some((c) => chain(c).includes(id));
  const count = $derived.by(() => {
    const m = new Map<string, number>();
    for (const it of data?.items ?? []) {
      const seen = new Set(it.categories.flatMap(chain));
      for (const c of seen) m.set(c, (m.get(c) ?? 0) + 1);
    }
    return m;
  });
  let open = $state<Set<string>>(new Set());
  $effect(() => {
    // Selected category's branch stays expanded.
    if (catId) open = new Set([...open, ...chain(catId)]);
  });
  const toggle = (id: string) => {
    const s = new Set(open);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    open = s;
  };

  // ---- what you need it for ----
  const questNeeds = $derived.by(() => {
    const m = new Map<string, { task: string; taskId: string; count: number; fir: boolean; open: boolean }[]>();
    for (const t of app.data?.tasks ?? []) {
      const open = app.questStatus(t) !== 'completed';
      for (const o of t.objectives) {
        if (!o || o.__typename !== 'TaskObjectiveItem') continue;
        for (const it of o.items ?? []) {
          m.set(it.id, [...(m.get(it.id) ?? []), { task: t.name, taskId: t.id, count: o.count ?? 1, fir: !!o.foundInRaid, open }]);
        }
      }
    }
    return m;
  });
  const neededOpen = (id: string) => (questNeeds.get(id) ?? []).filter((n) => n.open);
  const inSquadCart = (id: string) => squad.others.filter((m) => m.data?.cart?.some((c) => c.item.id === id));

  // ---- prices ----
  const slots = (it: LootItem) => Math.max(1, it.width * it.height);
  const bestTrader = (it: LootItem) => it.sellTo.reduce<LootItem['sellTo'][number] | null>((b, o) => (!b || o.priceRUB > b.priceRUB ? o : b), null);
  const fleaPrice = (it: LootItem) => (it.noFlea ? null : (it.avg24h ?? it.lastLow));
  const bestPrice = (it: LootItem) => Math.max(fleaPrice(it) ?? 0, bestTrader(it)?.priceRUB ?? 0);
  const rub = (n: number | null | undefined) => (n ? `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')} ₽` : '–');

  const list = $derived.by(() => {
    if (!data) return [];
    const s = search.trim().toLowerCase();
    let out = data.items.filter((it) => (!catId || inCat(it, catId)) && (!s || it.name.toLowerCase().includes(s) || it.shortName.toLowerCase().includes(s)));
    if (q.need === '1') out = out.filter((it) => neededOpen(it.id).length);
    const key: Record<string, (it: LootItem) => number | string> = {
      slot: (it) => -bestPrice(it) / slots(it),
      flea: (it) => -(fleaPrice(it) ?? 0),
      trader: (it) => -(bestTrader(it)?.priceRUB ?? 0),
      name: (it) => it.name,
    };
    const k = key[sort] ?? key.slot;
    return out.sort((a, b) => {
      const x = k(a);
      const y = k(b);
      return typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number);
    });
  });
  const LIMIT = 240;

  // ---- item panel ----
  const itemId = $derived(router.route.parts[1]);
  const item = $derived(itemId ? data?.items.find((i) => i.id === itemId) : undefined);
  let loose = $state<LooseLoot | null>(null);
  $effect(() => {
    if (!item || loose) return;
    loadLooseLoot(app.mode)
      .then((l) => (loose = l))
      .catch(() => {});
  });
  const spawnMaps = $derived.by(() => {
    if (!item || !loose || !app.data) return [];
    return app.data.maps
      .filter((m) => !isHiddenMap(m.normalizedName))
      .map((m) => ({ map: m, spots: (loose![m.id] ?? []).filter((s) => s.items.includes(item.id)) }))
      .filter((x) => x.spots.length)
      .sort((a, b) => b.spots.length - a.spots.length);
  });
  let mapIdx = $state(0);
  $effect(() => {
    void itemId;
    mapIdx = 0;
  });
  const shown = $derived(spawnMaps[Math.min(mapIdx, spawnMaps.length - 1)]);
  const spotMarkers = $derived<MarkerSpec[]>(
    shown ? shown.spots.map((s, i) => ({ id: `ls:${i}`, layer: 'cart', pos: s.pos, title: item?.shortName || item?.name || '', subtitle: 'Possible loose spawn', radius: 5 })) : [],
  );
  const spotVisible = new Set<LayerId>(['cart']);
  function addToCart(it: LootItem) {
    cart.add({ id: it.id, name: it.name, shortName: it.shortName, iconLink: `${ASSETS}/${it.id}-icon.webp` }, 1, false, 'Loot');
  }
</script>

<div class="loot">
  <nav class="tree">
    <button class="cat" class:on={!catId} onclick={() => setQuery({ cat: null })}>All items <small>{data?.items.length ?? ''}</small></button>
    {#snippet branch(parent: string | null, depth: number)}
      {#each children.get(parent) ?? [] as c (c.id)}
        {@const kids = children.get(c.id)?.length}
        <div class="row" style="--d:{depth}">
          {#if kids}<button class="tw" onclick={() => toggle(c.id)}>{open.has(c.id) ? '▾' : '▸'}</button>{:else}<span class="tw"></span>{/if}
          <button class="cat" class:on={catId === c.id} onclick={() => setQuery({ cat: c.id })}>{c.name} <small>{count.get(c.id) ?? 0}</small></button>
        </div>
        {#if kids && open.has(c.id)}{@render branch(c.id, depth + 1)}{/if}
      {/each}
    {/snippet}
    {@render branch(null, 0)}
  </nav>

  <section class="items">
    <div class="bar">
      <input placeholder="Search items…" value={search} oninput={(e) => setQuery({ q: e.currentTarget.value })} />
      <select value={sort} onchange={(e) => setQuery({ sort: e.currentTarget.value })}>
        <option value="slot">Value per slot</option>
        <option value="flea">Flea price</option>
        <option value="trader">Trader price</option>
        <option value="name">Name</option>
      </select>
      <label><input type="checkbox" checked={q.need === '1'} onchange={(e) => setQuery({ need: e.currentTarget.checked ? '1' : null })} /> Needed for quests</label>
      <span class="muted small">{catId ? catName.get(catId) + ' · ' : ''}{list.length} items</span>
    </div>
    {#if loading}
      <p class="muted">Loading items and prices from tarkov.dev…</p>
    {:else if err}
      <p class="err">Couldn't load items: {err}</p>
    {/if}
    <div class="grid">
      {#each list.slice(0, LIMIT) as it (it.id)}
        {@const need = neededOpen(it.id)}
        {@const mates = inSquadCart(it.id)}
        <a class="card" class:sel={it.id === itemId} href={href('loot', it.id) + (router.route.raw.includes('?') ? '?' + router.route.raw.split('?')[1] : '')}>
          <img src="{ASSETS}/{it.id}-grid-image.webp" alt="" loading="lazy" style="aspect-ratio:{it.width}/{it.height}" />
          <b>{it.shortName || it.name}</b>
          <span class="price">{rub(bestPrice(it) / slots(it))}<small>/slot</small></span>
          <span class="flags">
            {#if need.length}<i class="q" title={need.map((n) => `${n.task}: ${n.count}×${n.fir ? ' FIR' : ''}`).join('\n')}>Q</i>{/if}
            {#each mates as m (m.id)}<i class="sq" style="background:{m.color}" title="In {m.name}'s cart"></i>{/each}
          </span>
        </a>
      {/each}
    </div>
    {#if list.length > LIMIT}<p class="muted small">Showing {LIMIT} of {list.length}. Search or pick a category to narrow it down.</p>{/if}
  </section>

  {#if item}
    <aside class="panel">
      <div class="ph">
        <img src="{ASSETS}/{item.id}-512.webp" alt="" />
        <div>
          <h2>{item.name}</h2>
          <p class="muted small">{item.categories.map((c) => catName.get(c)).filter(Boolean).join(' · ')} · {item.width}×{item.height}</p>
          <button onclick={() => addToCart(item)}>+ Cart</button>
          <a class="x" href={href('loot') + (q.cat ? `?cat=${q.cat}` : '')} aria-label="Close">✕</a>
        </div>
      </div>

      <h4>Sell</h4>
      <table>
        <tbody>
          <tr><td>Flea (24 h avg)</td><td>{item.noFlea ? "Can't be sold on flea" : rub(item.avg24h)}</td></tr>
          {#if !item.noFlea}<tr><td>Flea (lowest now)</td><td>{rub(item.lastLow)}</td></tr>{/if}
          {#each [...item.sellTo].sort((a, b) => b.priceRUB - a.priceRUB) as o (o.trader)}
            <tr class:best={o === bestTrader(item)}><td>{o.trader}</td><td>{rub(o.priceRUB)}</td></tr>
          {/each}
        </tbody>
      </table>
      {#if item.buyFrom.length}
        <h4>Buy</h4>
        <table>
          <tbody>
            {#each item.buyFrom as o, i (i)}<tr><td>{o.trader}{o.level ? ` LL${o.level}` : ''}</td><td>{rub(o.priceRUB)}</td></tr>{/each}
          </tbody>
        </table>
      {/if}

      {#if questNeeds.get(item.id)?.length}
        <h4>Quests</h4>
        <ul class="needs">
          {#each questNeeds.get(item.id) ?? [] as n, i (i)}
            <li class:done={!n.open}><a href={href('quests', n.taskId)}>{n.task}</a> {n.count}×{#if n.fir} <span class="tag warn">FIR</span>{/if}</li>
          {/each}
        </ul>
      {/if}

      <h4>Loose spawns</h4>
      {#if !loose}
        <p class="muted small">Loading…</p>
      {:else if !spawnMaps.length}
        <p class="muted small">No known loose spawns (containers, bodies or traders only).</p>
      {:else}
        <div class="maptabs">
          {#each spawnMaps as s, i (s.map.id)}
            <button class:on={i === mapIdx} onclick={() => (mapIdx = i)}>{s.map.name} <small>{s.spots.length}</small></button>
          {/each}
        </div>
        {#if shown}
          <div class="mini">
            {#key shown.map.id + item.id}
              <GameMapView map={shown.map} config={findMapConfig(app.mapConfigs, shown.map.normalizedName)} markers={spotMarkers} visible={spotVisible} compact />
            {/key}
          </div>
        {/if}
      {/if}
      <p class="muted small credit">Prices and spawns: tarkov.dev</p>
    </aside>
  {/if}
</div>

<style>
  .loot {
    display: grid;
    grid-template-columns: 250px 1fr auto;
    height: 100%;
    overflow: hidden;
  }
  .tree {
    overflow-y: auto;
    border-right: 1px solid var(--line);
    padding: 10px 6px;
    background: var(--panel);
  }
  .row {
    display: flex;
    align-items: center;
    padding-left: calc(var(--d) * 14px);
  }
  .tw {
    width: 16px;
    flex: none;
    background: none;
    border: none;
    padding: 0;
    color: var(--muted);
    font-size: 0.75rem;
  }
  .cat {
    flex: 1;
    text-align: left;
    background: none;
    border: none;
    padding: 3px 6px;
    font-size: 0.85rem;
    color: var(--text);
    border-radius: 3px;
    display: flex;
    justify-content: space-between;
    gap: 6px;
  }
  .cat small {
    color: var(--muted);
  }
  .cat.on {
    background: var(--panel-2);
    color: var(--accent);
  }
  .items {
    overflow-y: auto;
    padding: 12px 16px;
  }
  .bar {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-bottom: 12px;
    flex-wrap: wrap;
  }
  .bar input[placeholder] {
    width: 240px;
  }
  .bar label {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 0.85rem;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
    gap: 8px;
  }
  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 8px 6px 6px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 4px;
    color: var(--text);
    text-decoration: none;
  }
  .card:hover,
  .card.sel {
    border-color: var(--accent);
  }
  .card img {
    max-width: 96px;
    max-height: 64px;
    object-fit: contain;
  }
  .card b {
    font-size: 0.78rem;
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
  }
  .price {
    font-size: 0.75rem;
    color: var(--accent);
  }
  .price small {
    color: var(--muted);
  }
  .flags {
    position: absolute;
    top: 4px;
    right: 4px;
    display: flex;
    gap: 3px;
  }
  .flags .q {
    font-style: normal;
    font-size: 0.65rem;
    font-weight: 700;
    background: var(--warn);
    color: #111;
    border-radius: 3px;
    padding: 0 4px;
  }
  .flags .sq {
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }
  .panel {
    width: max(420px, 34vw);
    overflow-y: auto;
    border-left: 1px solid var(--line);
    background: var(--panel);
    padding: 14px 16px;
  }
  .ph {
    display: flex;
    gap: 14px;
    position: relative;
  }
  .ph img {
    width: 128px;
    height: 128px;
    object-fit: contain;
    background: var(--panel-2);
    border-radius: 4px;
  }
  .ph h2 {
    margin: 0 0 4px;
    font-size: 1.1rem;
    padding-right: 24px;
  }
  .x {
    position: absolute;
    top: 0;
    right: 0;
    color: var(--muted);
    text-decoration: none;
  }
  h4 {
    margin: 16px 0 6px;
    font-size: 0.75rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--accent);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.88rem;
  }
  td {
    padding: 3px 4px;
    border-bottom: 1px solid var(--line);
  }
  td:last-child {
    text-align: right;
  }
  tr.best td {
    color: var(--good);
  }
  .needs {
    margin: 0;
    padding-left: 18px;
    font-size: 0.88rem;
  }
  .needs li.done {
    opacity: 0.45;
  }
  .needs a {
    color: var(--text);
  }
  .maptabs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 6px;
  }
  .maptabs button {
    font-size: 0.78rem;
    padding: 2px 8px;
  }
  .maptabs button.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .mini {
    height: 320px;
    border: 1px solid var(--line);
    border-radius: 4px;
    overflow: hidden;
  }
  .credit {
    margin-top: 14px;
  }
  .err {
    color: var(--bad);
  }
  .small {
    font-size: 0.8rem;
  }
</style>
