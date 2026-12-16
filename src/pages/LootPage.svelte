<script lang="ts">
  import { t as _ } from '../lib/i18n/index.svelte';
  import { untrack } from 'svelte';
  // Loot: All items (default) or the Flea / FIR / Misc sections, each with the
  // in-game handbook tree; items with prices, who needs them, where they spawn.
  // #/loot/<itemId> opens an item.
  import { findMapConfig, loadLooseLoot, type LooseLoot, type LootData } from '../lib/api/tarkovdev';
  import type { LootItem } from '../lib/api/fetchers';
  import { loadItemSpawns, type WikiItemSpawns } from '../lib/api/wikiItem';
  import GameMapView from '../lib/map/GameMapView.svelte';
  import type { LayerId, MarkerSpec } from '../lib/map/markers';
  import SquadLegend from '../lib/components/SquadLegend.svelte';
  import { fleaFee } from '../lib/fleaFee';
  import { app, isHiddenMap } from '../lib/stores/app.svelte';
  import { bookmarks, cart } from '../lib/stores/bookmarks.svelte';
  import { hideoutNeeds } from '../lib/stores/hideout.svelte';
  import { loot } from '../lib/stores/loot.svelte';
  import { href, router } from '../lib/stores/router.svelte';
  import { people, squad } from '../lib/stores/squad.svelte';

  const ASSETS = 'https://assets.tarkov.dev';
  $effect(() => {
    loot.ensure();
    const t = setInterval(() => loot.ensure(), 60_000);
    return () => clearInterval(t);
  });
  const data = $derived(loot.data);

  // ---- query ----
  const q = $derived(router.route.query);
  const catId = $derived(q.cat ?? '');
  const search = $derived(q.q ?? '');
  type Sec = 'all' | 'flea' | 'fir' | 'misc';
  const sec = $derived<Sec>(q.sec === 'flea' || q.sec === 'fir' || q.sec === 'misc' ? q.sec : 'all');
  const sort = $derived(sec !== 'all' && (q.sort === 'flea' || q.sort === 'trader') ? 'slot' : (q.sort ?? 'slot'));
  const need = $derived(q.need === '1' ? 'quests' : (q.need ?? ''));
  function setQuery(patch: Record<string, string | null>) {
    const next: Record<string, string> = { ...router.route.query };
    for (const [k, v] of Object.entries(patch)) {
      if (!v) delete next[k];
      else next[k] = v;
    }
    router.setQuery(next);
  }

  // ---- sections ----
  const fleaPrice = (it: LootItem) => (it.noFlea ? null : (it.avg24h ?? it.lastLow));
  /** Flea: buyable on flea or from traders. FIR: only found, but sells. Misc: the rest. */
  // Quest-only "Task items" (e.g. Prapor's letter) are never Flea items.
  const isTaskItem = (it: LootItem) => it.categories.some((c) => loot.chain(c).some((x) => /^task items?$/i.test(loot.catName.get(x) ?? '')));
  const sectionOf = (it: LootItem): Exclude<Sec, 'all'> => (isTaskItem(it) ? 'misc' : it.buyFrom.length || fleaPrice(it) ? 'flea' : it.sellTo.length ? 'fir' : 'misc');
  const secCount = $derived.by(() => {
    const c = { all: data?.items.length ?? 0, flea: 0, fir: 0, misc: 0 };
    for (const it of data?.items ?? []) c[sectionOf(it)]++;
    return c;
  });
  const secItems = $derived(!data ? [] : sec === 'all' ? data.items : data.items.filter((it) => sectionOf(it) === sec));

  // ---- category tree (only categories with items in this section) ----
  const count = $derived.by(() => {
    const m = new Map<string, number>();
    for (const it of secItems) {
      const seen = new Set(it.categories.flatMap((c) => loot.chain(c)));
      for (const c of seen) m.set(c, (m.get(c) ?? 0) + 1);
    }
    return m;
  });
  const children = $derived.by(() => {
    const m = new Map<string | null, LootData['categories']>();
    for (const c of data?.categories ?? []) {
      if (!count.get(c.id)) continue;
      const k = c.parent && loot.catName.has(c.parent) ? c.parent : null;
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    for (const list of m.values()) list.sort((a, b) => a.name.localeCompare(b.name));
    return m;
  });
  const inCat = (it: LootItem, id: string) => it.categories.some((c) => loot.chain(c).includes(id));
  let open = $state<Set<string>>(new Set());
  $effect(() => {
    // Selected category's branch stays expanded.
    const add = catId ? loot.chain(catId) : [];
    if (add.length) untrack(() => (open = new Set([...open, ...add])));
  });
  const toggle = (id: string) => {
    const s = new Set(open);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    open = s;
  };

  // ---- who needs it ----
  /** item id -> quests that ask for it (one entry per quest). */
  const questItems = $derived.by(() => {
    const m = new Map<string, { taskId: string; task: string; fir: boolean }[]>();
    for (const t of app.data?.tasks ?? []) {
      if (app.questStatus(t) === 'other-faction') continue;
      for (const o of t.objectives) {
        if (!o) continue;
        const items = o.__typename === 'TaskObjectiveItem' ? (o.items ?? []) : o.__typename === 'TaskObjectiveMark' && o.markerItem ? [o.markerItem] : [];
        for (const it of items) {
          const list = m.get(it.id) ?? [];
          const e = list.find((x) => x.taskId === t.id);
          if (e) e.fir ||= !!o.foundInRaid;
          else list.push({ taskId: t.id, task: t.name, fir: !!o.foundInRaid });
          m.set(it.id, list);
        }
      }
    }
    return m;
  });
  const ppl = $derived(people());
  const stations = $derived(app.data?.hideout ?? []);
  const hNeeds = $derived(new Map(ppl.map((p) => [p.id, hideoutNeeds(stations, p.hideout)])));
  type Needer = { id: string; name: string; color: string; quests: string[]; hideout: string[] };
  function needers(itemId: string): Needer[] {
    const qs = questItems.get(itemId) ?? [];
    const out: Needer[] = [];
    for (const p of ppl) {
      const quests = qs.filter((x) => p.active(x.taskId)).map((x) => x.task);
      const h = hNeeds.get(p.id)?.get(itemId);
      const hideout = h ? h.uses.map((u) => `${u.station} ${u.level}`) : [];
      if (quests.length || hideout.length) out.push({ id: p.id, name: p.name, color: p.color, quests, hideout });
    }
    return out;
  }
  const inSquadCart = (id: string) => squad.others.filter((m) => m.data?.cart?.some((c) => c.item.id === id));

  // ---- objective filter (from a quest's "any item from category") ----
  const objFilter = $derived.by(() => {
    if (!q.obj) return null;
    for (const t of app.data?.tasks ?? []) {
      const o = t.objectives.find((x) => x?.id === q.obj);
      if (o) return { task: t, ids: new Set((o.items ?? []).map((i) => i.id)) };
    }
    return null;
  });

  // ---- prices ----
  const slots = (it: LootItem) => Math.max(1, it.width * it.height);
  const bestTrader = (it: LootItem) => it.sellTo.reduce<LootItem['sellTo'][number] | null>((b, o) => (!b || o.priceRUB > b.priceRUB ? o : b), null);
  const bestPrice = (it: LootItem) => Math.max(fleaPrice(it) ?? 0, bestTrader(it)?.priceRUB ?? 0);
  const rub = (n: number | null | undefined) => (n ? `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')} ₽` : '–');

  const list = $derived.by(() => {
    if (!data) return [];
    const s = search.trim().toLowerCase();
    let out = (objFilter ? data.items : secItems).filter(
      (it) => (!catId || objFilter || inCat(it, catId)) && (!s || it.name.toLowerCase().includes(s) || it.shortName.toLowerCase().includes(s)),
    );
    if (objFilter) out = out.filter((it) => objFilter.ids.has(it.id));
    if (need === 'quests') out = out.filter((it) => needers(it.id).some((n) => n.quests.length));
    else if (need === 'hideout') out = out.filter((it) => needers(it.id).some((n) => n.hideout.length));
    else if (need) out = out.filter((it) => needers(it.id).some((n) => n.id === need));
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
  const keepQuery = $derived(router.route.raw.includes('?') ? '?' + router.route.raw.split('?')[1] : '');

  // ---- item panel ----
  const itemId = $derived(router.route.parts[1]);
  const item = $derived(itemId ? loot.byId.get(itemId) : undefined);

  // ---- bookmarks: the current list view (section, category, filters), or one item ----
  const listRoute = $derived(`#/loot${keepQuery}`);
  const listMark = $derived(bookmarks.list.find((b) => b.kind === 'Loot' && b.route === listRoute));
  function bookmarkList() {
    if (listMark) return bookmarks.remove(listMark.id);
    const secName = { all: 'All items', flea: 'Flea', fir: 'FIR', misc: 'Misc' }[sec];
    const bits = [catId ? loot.catName.get(catId) : '', search ? `"${search}"` : '', need === 'quests' ? 'needed for quests' : need === 'hideout' ? 'needed for hideout' : need ? 'needed by squadmate' : ''].filter(Boolean);
    bookmarks.add({ kind: 'Loot', group: secName, label: bits.join(' · ') || secName, route: listRoute });
  }
  const itemRoute = $derived(itemId ? `#/loot/${itemId}` : '');
  const itemMark = $derived(itemRoute ? bookmarks.list.find((b) => b.kind === 'Loot' && b.route === itemRoute) : undefined);
  function bookmarkItem(it: LootItem) {
    if (itemMark) return bookmarks.remove(itemMark.id);
    bookmarks.add({ kind: 'Loot', group: 'Items', label: it.name, route: itemRoute });
  }
  const itemNeeders = $derived(item ? needers(item.id) : []);
  const fee = $derived(item && !item.noFlea && (item.lastLow ?? item.avg24h) ? fleaFee(item.basePrice, (item.lastLow ?? item.avg24h)!) : 0);
  const fleaNet = $derived(item ? (item.lastLow ?? item.avg24h ?? 0) - fee : 0);
  const traderBeatsFlea = $derived(!!item && fee > 0 && (bestTrader(item)?.priceRUB ?? 0) >= fleaNet);
  const hideoutUses = $derived.by(() => {
    if (!item) return [];
    const out: { station: string; stationId: string; level: number; count: number; fir: boolean }[] = [];
    for (const st of stations) for (const l of st.levels) for (const r of l.items) if (r.item.id === item.id) out.push({ station: st.name, stationId: st.id, level: l.level, count: r.count, fir: r.fir });
    return out;
  });
  const myBuilt = $derived(ppl[0]?.hideout ?? {});

  let loose = $state<LooseLoot | null>(null);
  $effect(() => {
    if (!item || loose) return;
    loadLooseLoot(app.mode)
      .then((l) => (loose = l))
      .catch(() => {});
  });
  const containerNames = $derived([...new Set((app.data?.maps ?? []).flatMap((m) => (m.lootContainers ?? []).map((c) => c.lootContainer?.name ?? '')).filter(Boolean))]);
  let spawnInfo = $state<WikiItemSpawns | null>(null);
  let spawnState = $state<'idle' | 'loading' | 'error'>('idle');
  $effect(() => {
    const it = item;
    const names = containerNames;
    spawnInfo = null;
    if (!it || !names.length) return;
    spawnState = 'loading';
    loadItemSpawns(it.wiki || it.name, names)
      .then((r) => it.id === itemId && ((spawnInfo = r), (spawnState = 'idle')))
      .catch(() => it.id === itemId && (spawnState = 'error'));
  });
  const holders = $derived(new Set(spawnInfo?.containers ?? []));
  const spawnMaps = $derived.by(() => {
    if (!item || !app.data) return [];
    return app.data.maps
      .filter((m) => !isHiddenMap(m.normalizedName))
      .map((m) => ({
        map: m,
        spots: (loose?.[m.id] ?? []).filter((s) => s.items.includes(item.id)),
        boxes: (m.lootContainers ?? []).filter((c) => c.position && holders.has(c.lootContainer?.name ?? '')),
      }))
      .filter((x) => x.spots.length || x.boxes.length)
      .sort((a, b) => b.spots.length - a.spots.length || b.boxes.length - a.boxes.length);
  });
  let mapIdx = $state(0);
  $effect(() => {
    void itemId;
    mapIdx = 0;
  });
  const shown = $derived(spawnMaps[Math.min(mapIdx, spawnMaps.length - 1)]);
  const spotMarkers = $derived<MarkerSpec[]>(
    shown
      ? [
          ...shown.boxes.map((c, i) => ({ id: `lc:${i}`, layer: 'container' as LayerId, pos: c.position!, title: c.lootContainer?.name ?? 'Container', subtitle: 'Can hold this item' })),
          ...shown.spots.map((s, i) => ({ id: `ls:${i}`, layer: 'cart' as LayerId, pos: s.pos, title: item?.shortName || item?.name || '', subtitle: 'Possible loose spawn', radius: 5 })),
        ]
      : [],
  );
  const spotVisible = new Set<LayerId>(['cart', 'container']);
  function addToCart(it: LootItem) {
    cart.add({ id: it.id, name: it.name, shortName: it.shortName, iconLink: `${ASSETS}/${it.id}-icon.webp` }, 1, false, 'Loot');
  }
  let lens = $state<{ x: number; y: number } | null>(null);
  function lensMove(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    lens = { x: Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)), y: Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100)) };
  }
  let bigMap = $state(false);
  $effect(() => {
    void itemId;
    bigMap = false;
  });
  const needTitle = (n: Needer) => [n.name, ...n.quests, ...n.hideout.map((h) => `Hideout: ${h}`)].join('\n');
</script>

<div class="loot">
  <nav class="tree">
    <button class="sec-all" class:on={sec === 'all' && !objFilter} onclick={() => setQuery({ sec: null, cat: null, obj: null })}>
      {_('All items')} <small>{secCount.all || ''}</small>
    </button>
    <div class="secs">
      {#each [['flea', 'Flea'], ['fir', 'FIR'], ['misc', 'Misc']] as const as [id, label] (id)}
        <button class:on={sec === id && !objFilter} onclick={() => setQuery({ sec: id, cat: null, obj: null, sort: q.sort === 'flea' || q.sort === 'trader' ? null : (q.sort ?? null) })}>
          {label}<small>{secCount[id] || ''}</small>
        </button>
      {/each}
    </div>
    {#snippet branch(parent: string | null, depth: number)}
      {#each children.get(parent) ?? [] as c (c.id)}
        {@const kids = children.get(c.id)?.length}
        <div class="row" style="--d:{depth}">
          {#if kids}<button class="tw" aria-label={open.has(c.id) ? _('Collapse') : _('Expand')} onclick={() => toggle(c.id)}>{open.has(c.id) ? '▾' : '▸'}</button>{:else}<span class="tw"></span>{/if}
          <button class="cat" class:top={depth === 0} class:on={catId === c.id} onclick={() => setQuery({ cat: catId === c.id ? null : c.id, obj: null })}>{c.name} <small>{count.get(c.id) ?? 0}</small></button>
        </div>
        {#if kids && open.has(c.id)}{@render branch(c.id, depth + 1)}{/if}
      {/each}
    {/snippet}
    {@render branch(null, 0)}
  </nav>

  <section class="items">
    <div class="bar">
      <span class="search">
        <input placeholder={_('Search items…')} value={search} oninput={(e) => setQuery({ q: e.currentTarget.value })} onkeydown={(e) => e.key === 'Escape' && search && setQuery({ q: null })} />
        {#if search}<button class="clr" aria-label={_('Clear')} onclick={(e) => { setQuery({ q: null }); (e.currentTarget.previousElementSibling as HTMLInputElement | null)?.focus(); }}>✕</button>{/if}
      </span>
      <select value={sort} onchange={(e) => setQuery({ sort: e.currentTarget.value })}>
        <option value="slot">{_('Value per slot')}</option>
        {#if sec === 'all'}
          <option value="flea">{_('Flea price')}</option>
          <option value="trader">{_('Trader price')}</option>
        {/if}
        <option value="name">{_('Name')}</option>
      </select>
      <select value={need} onchange={(e) => setQuery({ need: e.currentTarget.value || null })}>
        <option value="">{_('All items')}</option>
        <option value="quests">{_('Needed for quests')}</option>
        <option value="hideout">{_('Needed for hideout')}</option>
        {#if squad.session}
          {#each ppl as p (p.id)}<option value={p.id}>{_('Needed by')} {p.name}</option>{/each}
        {/if}
      </select>
      <span class="muted small">{catId ? loot.catName.get(catId) + ' · ' : ''}{list.length} {_('items')}{loot.savedAt ? ` · prices ${new Date(loot.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
      <span class="grow"></span>
      <SquadLegend />
      <button class="star" class:on={!!listMark} title={listMark ? _('Remove bookmark') : _('Bookmark this view with current filters')} onclick={bookmarkList}>{listMark ? '★' : '☆'}</button>
    </div>
    {#if objFilter}
      <div class="objchip">
        {_('Any item for')} <a href={href('quests', objFilter.task.id)}>{objFilter.task.name}</a>
        <button class="mini" onclick={() => setQuery({ obj: null, cat: null })} aria-label={_('Clear')}>✕</button>
      </div>
    {/if}
    {#if loot.loading}
      <p class="muted">{_('Loading items and prices from tarkov.dev…')}</p>
    {:else if loot.err}
      <p class="err">{_('Couldn\'t load items:')} {loot.err}</p>
    {/if}
    <div class="grid">
      {#each list.slice(0, LIMIT) as it (it.id)}
        {@const nd = needers(it.id)}
        {@const mates = inSquadCart(it.id)}
        <a class="card" class:sel={it.id === itemId} href={href('loot', it.id) + keepQuery}>
          <img src="{ASSETS}/{it.id}-grid-image.webp" alt="" loading="lazy" style="aspect-ratio:{it.width}/{it.height}" />
          <b>{it.shortName || it.name}</b>
          <span class="price">{rub(bestPrice(it) / slots(it))}<small>{_('/slot')}</small></span>
          <span class="flags">
            {#if squad.session}
              {#each nd as n (n.id)}<i class="nd" style="background:{n.color}" title={needTitle(n)}></i>{/each}
            {:else}
              {#if nd.some((n) => n.quests.length)}<i class="q" title={nd[0].quests.join('\n')}>Q</i>{/if}
              {#if nd.some((n) => n.hideout.length)}<i class="q h" title={nd[0].hideout.join('\n')}>H</i>{/if}
            {/if}
            {#each mates as m (m.id)}<i class="sq" style="border-color:{m.color}" title="In {m.name}'s cart"></i>{/each}
          </span>
        </a>
      {/each}
    </div>
    {#if list.length > LIMIT}<p class="muted small">{_('Showing')} {LIMIT} {_('of')} {list.length}{_('. Search or pick a category to narrow it down.')}</p>{/if}
  </section>

  {#if item}
    <aside class="panel">
      <div class="ph">
        <div class="zoomwrap" role="img" onmousemove={lensMove} onmouseleave={() => (lens = null)}>
          <img src="{ASSETS}/{item.id}-512.webp" alt="" />
          {#if lens}
            <div class="lens" style="background-image:url({ASSETS}/{item.id}-512.webp);background-position:{lens.x}% {lens.y}%"></div>
          {/if}
        </div>
        <div>
          <h2>{item.name}</h2>
          <p class="muted small">{item.categories.map((c) => loot.catName.get(c)).filter(Boolean).join(' · ')} · {item.width}×{item.height}</p>
          <button onclick={() => addToCart(item)}>{_('+ Cart')}</button>
          <button class="star" class:on={!!itemMark} title={itemMark ? _('Remove bookmark') : _('Bookmark this item')} onclick={() => bookmarkItem(item)}>{itemMark ? '★' : '☆'}</button>
          {#if itemNeeders.length}
            <div class="who">{#each itemNeeders as n (n.id)}<span style="--c:{n.color}" title={needTitle(n)}><i></i>{n.name}</span>{/each}</div>
          {/if}
          <a class="x" href={href('loot') + keepQuery} aria-label={_('Close')}>✕</a>
        </div>
      </div>

      <h4>{_('Sell')}</h4>
      <table>
        <tbody>
          <tr><td>{_('Flea (24 h avg)')}</td><td>{item.noFlea ? "Can't be sold on flea" : rub(item.avg24h)}</td></tr>
          {#if !item.noFlea}<tr><td>{_('Flea (lowest now)')}</td><td>{rub(item.lastLow)}</td></tr>{/if}
          {#if fee}<tr class="fee"><td>{_('Flea fee at that price')}</td><td>−{rub(fee)} <small class="muted">{_('(you get')} {rub(fleaNet)})</small></td></tr>{/if}
          {#each [...item.sellTo].sort((a, b) => b.priceRUB - a.priceRUB) as o (o.trader)}
            <tr class:best={o === bestTrader(item)}><td>{o.trader}</td><td>{rub(o.priceRUB)}</td></tr>
          {/each}
        </tbody>
      </table>
      {#if traderBeatsFlea}<p class="warnline">{_('⚠ After the flea fee,')} {bestTrader(item)?.trader} {_('pays more.')}</p>{/if}
      {#if item.buyFrom.length}
        <h4>{_('Buy')}</h4>
        <table>
          <tbody>
            {#each item.buyFrom as o, i (i)}<tr><td>{o.trader}{o.level ? ` LL${o.level}` : ''}</td><td>{rub(o.priceRUB)}</td></tr>{/each}
          </tbody>
        </table>
      {/if}

      {#if questItems.get(item.id)?.length}
        <h4>{_('Quests')}</h4>
        <ul class="needs">
          {#each questItems.get(item.id) ?? [] as n (n.taskId)}
            <li class:done={app.completedSet.has(n.taskId)}>
              <a href={href('quests', n.taskId)}>{n.task}</a>{#if n.fir} <span class="tag warn">{_('FIR')}</span>{/if}
              {#each ppl.filter((p) => p.active(n.taskId)) as p (p.id)}<i class="pd" style="background:{p.color}" title={p.name}></i>{/each}
            </li>
          {/each}
        </ul>
      {/if}

      {#if hideoutUses.length}
        <h4>{_('Hideout')}</h4>
        <ul class="needs">
          {#each hideoutUses as h (h.stationId + h.level)}
            <li class:done={(myBuilt[h.stationId] ?? 0) >= h.level}>
              <a href={href('hideout') + `?st=${h.stationId}`}>{h.station} {h.level}</a> {h.count}×{#if h.fir} <span class="tag warn">{_('FIR')}</span>{/if}
            </li>
          {/each}
        </ul>
      {/if}

      <h4>{_('Containers')}</h4>
      {#if spawnState === 'loading'}
        <p class="muted small">{_('Checking the wiki…')}</p>
      {:else if spawnInfo?.containers.length}
        <div class="boxes">{#each spawnInfo.containers as c (c)}<span>{c}</span>{/each}</div>
      {:else}
        <p class="muted small">{_('None listed on the wiki.')}</p>
      {/if}

      <h4>{_('Where on the maps')}</h4>
      {#if !loose && spawnState === 'loading'}
        <p class="muted small">{_('Loading…')}</p>
      {:else if !spawnMaps.length}
        <p class="muted small">{_('No known spawns (bodies or traders only).')}</p>
      {:else}
        <div class="maptabs">
          {#each spawnMaps as s, i (s.map.id)}
            <button class:on={i === mapIdx} onclick={() => (mapIdx = i)}>{s.map.name} <small>{s.spots.length ? s.spots.length + ' loose' : ''}{s.spots.length && s.boxes.length ? ' · ' : ''}{s.boxes.length ? s.boxes.length + ' boxes' : ''}</small></button>
          {/each}
        </div>
        {#if shown}
          {#if bigMap}<button class="backdrop" aria-label={_('Close')} onclick={() => (bigMap = false)}></button>{/if}
          <div class="mini" class:big={bigMap}>
            <button class="expand" title={bigMap ? _('Close') : _('Enlarge')} onclick={() => (bigMap = !bigMap)}>{bigMap ? '✕' : '⤢'}</button>
            {#key shown.map.id + item.id + bigMap}
              <GameMapView map={shown.map} config={findMapConfig(app.mapConfigs, shown.map.normalizedName)} markers={spotMarkers} visible={spotVisible} compact />
            {/key}
          </div>
        {/if}
      {/if}
      <p class="muted small credit">{_('Prices and spawns: tarkov.dev · Containers:')} <a href={spawnInfo?.url ?? 'https://escapefromtarkov.fandom.com'} target="_blank" rel="noreferrer">{_('EFT wiki')}</a> {_('(CC BY-SA)')}</p>
    </aside>
  {/if}
</div>

<style>
  .sec-all {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    width: 100%;
    padding: 12px 12px;
    font-size: 1.15rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: var(--panel-2);
    color: var(--text);
  }
  .sec-all.on {
    border-color: var(--accent);
    color: var(--accent);
    box-shadow: inset 4px 0 0 var(--accent);
  }
  .sec-all small,
  .secs small {
    font-size: 0.72rem;
    font-weight: 400;
    color: var(--muted);
    letter-spacing: 0;
  }
  .secs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 5px;
    margin: 6px 0 10px;
  }
  .secs button {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 7px 4px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    font-size: 0.85rem;
    border-radius: 4px;
  }
  .secs button.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .grow {
    flex: 1;
  }
  .objchip {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    padding: 4px 8px;
    margin-bottom: 10px;
    border: 1px solid var(--accent);
    border-radius: 4px;
    font-size: 0.85rem;
  }
  .flags .nd {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    box-shadow: 0 0 0 1px #0008;
  }
  .flags .q.h {
    background: #6fb7e0;
  }
  .who {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin-top: 8px;
    font-size: 0.8rem;
  }
  .who span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--c);
  }
  .who i,
  .pd {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c);
    display: inline-block;
  }
  .pd {
    margin-left: 4px;
  }
  tr.fee td {
    color: var(--muted);
  }
  .warnline {
    color: var(--warn);
    font-size: 0.85rem;
    margin: 6px 0 0;
  }
  .boxes {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .boxes span {
    font-size: 0.8rem;
    padding: 2px 8px;
    border: 1px solid #7a6a4f;
    border-radius: 10px;
  }
  .loot {
    display: grid;
    grid-template-columns: 280px 1fr auto;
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
    align-items: stretch;
    padding-left: calc(var(--d) * 18px);
  }
  .tw {
    width: 28px;
    min-height: 30px;
    flex: none;
    background: none;
    border: none;
    border-radius: 4px;
    padding: 0;
    color: var(--muted);
    font-size: 1.1rem;
    line-height: 1;
  }
  .tw:hover {
    background: var(--panel-2);
    color: var(--accent);
  }
  .cat {
    flex: 1;
    text-align: left;
    background: none;
    border: none;
    padding: 5px 8px;
    font-size: 0.95rem;
    align-items: center;
    color: var(--text);
    border-radius: 3px;
    display: flex;
    justify-content: space-between;
    gap: 6px;
  }
  .cat small {
    color: var(--muted);
  }
  .cat.top {
    font-size: 1.02rem;
    font-weight: 700;
    letter-spacing: 0.02em;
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
    padding-right: 26px;
  }
  .search {
    position: relative;
    display: inline-flex;
  }
  .clr {
    position: absolute;
    right: 3px;
    top: 50%;
    transform: translateY(-50%);
    width: 22px;
    height: 22px;
    padding: 0;
    border: none;
    background: none;
    color: var(--muted);
    line-height: 1;
  }
  .clr:hover {
    color: var(--text, #fff);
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
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 2px solid;
    box-sizing: border-box;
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
  .zoomwrap {
    position: relative;
    flex: none;
    cursor: zoom-in;
  }
  .lens {
    position: fixed;
    z-index: 50;
    width: 340px;
    height: 340px;
    right: calc(max(420px, 34vw) + 20px);
    top: 70px;
    border: 1px solid var(--accent);
    border-radius: 6px;
    background-color: var(--panel-2);
    background-size: 300%;
    background-repeat: no-repeat;
    box-shadow: 0 8px 30px #000a;
    pointer-events: none;
  }
  .mini {
    position: relative;
  }
  .mini.big {
    position: fixed;
    z-index: 60;
    inset: 6vh 6vw;
    height: auto;
    background: var(--bg);
  }
  .expand {
    position: absolute;
    z-index: 1000;
    top: 6px;
    right: 6px;
    padding: 0 7px;
  }
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 55;
    background: #000a;
    border: none;
    border-radius: 0;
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
  .star {
    font-size: 1.05rem;
    line-height: 1;
    padding: 4px 9px;
  }
  .star.on {
    color: var(--accent);
    border-color: var(--accent);
  }
</style>
