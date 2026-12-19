<script lang="ts">
  // Background: a hideout picture from the Escape from Tarkov Wiki (CC BY-SA, loaded at runtime,
  // like the home tiles); Reserve underneath shows if it can't load.
  const HIDEOUT_ART = 'https://static.wikia.nocookie.net/escapefromtarkov_gamepedia/images/2/22/Hideout_Showcase_16.png/revision/latest/scale-to-width-down/1600';
  import { t as _ } from '../lib/i18n/index.svelte';
  // Hideout: one column per station, every level with its requirements.
  // Built levels are ticked by hand (per game mode); unbuilt requirements feed
  // the Cart and the Loot page's "needed for hideout" marks.
  import type { HideoutLevel, HideoutStation } from '../lib/api/types';
  import SquadLegend from '../lib/components/SquadLegend.svelte';
  import { app } from '../lib/stores/app.svelte';
  import { cart } from '../lib/stores/bookmarks.svelte';
  import { hideout, hideoutNeeds } from '../lib/stores/hideout.svelte';
  import { href, router } from '../lib/stores/router.svelte';
  import { loadStationPhoto } from '../lib/api/wikiStation';
  import { squad } from '../lib/stores/squad.svelte';

  const CURRENCY = new Set(['5449016a4bdc2d6f028b456f', '5696686a4bdc2da3298b456a', '569668774bdc2da2298b4568']);
  const stations = $derived(app.data?.hideout ?? []);
  const byId = $derived(new Map(stations.map((s) => [s.id, s])));
  const q = $derived(router.route.query);
  const focusId = $derived(q.st ?? '');

  const built = (id: string) => hideout.level(id);
  const met = (l: HideoutLevel) => l.stations.every((r) => built(r.id) >= r.level);
  const isNext = (st: HideoutStation, l: HideoutLevel) => l.level === built(st.id) + 1;

  const maxLevel = $derived(Math.max(1, ...stations.map((s) => s.levels.at(-1)?.level ?? 0)));
  let photos = $state<Record<string, string>>({});
  const asked = new Set<string>();
  $effect(() => {
    for (const st of stations) {
      if (asked.has(st.id)) continue;
      asked.add(st.id);
      loadStationPhoto(st.name)
        .then((src) => src && (photos = { ...photos, [st.id]: src }))
        .catch(() => {});
    }
  });

  function toCart(st: HideoutStation, l: HideoutLevel) {
    for (const r of l.items) if (!CURRENCY.has(r.item.id)) cart.add(r.item, r.count, r.fir, `Hideout: ${st.name} ${l.level}`);
  }
  /** Every next level that can be built now (station requirements met). */
  const ready = $derived(stations.flatMap((st) => st.levels.filter((l) => isNext(st, l) && met(l)).map((l) => ({ st, l }))));
  function allReadyToCart() {
    for (const { st, l } of ready) toCart(st, l);
  }
  const totalNeeded = $derived([...hideoutNeeds(stations, hideout.built).entries()].filter(([id]) => !CURRENCY.has(id)).length);

  /** Squadmates who already built this level. */
  const mates = (stId: string, level: number) => squad.others.filter((m) => (m.data?.hideout?.[stId] ?? 0) >= level);

  let cols = $state<HTMLElement | null>(null);
  $effect(() => {
    if (!focusId || !cols) return;
    cols.querySelector(`[data-st="${focusId}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  });
  const rub = (n: number) => n.toLocaleString('en-US').replace(/,/g, ' ');
  const time = (s: number) => (s >= 3600 ? `${Math.round(s / 360) / 10} h` : s >= 60 ? `${Math.round(s / 60)} min` : s ? `${s} s` : '');
</script>

<div class="hideout art" style="--art: url({HIDEOUT_ART}), url(/maps/reserve.jpg)">
  <div class="bar">
    <button disabled={!ready.length} onclick={allReadyToCart} title={_('Adds the items of every upgrade you can start now')}>{_('+ Cart: all')} {ready.length} {_('ready upgrades')}</button>
    <span class="muted small">{totalNeeded} {_('different items still needed')}</span>
    <a class="circle-btn" href={href('hideout', 'circle')}>{_('Cultist Circle calculator')}</a>
    <span class="grow"></span>
    <SquadLegend />
  </div>
  {#if !stations.length}
    <p class="muted pad">{_('No hideout data for')} {app.mode === 'pve' ? 'PVE' : 'PVP'} {_('yet. Refresh the data from the header if this stays empty.')}</p>
  {/if}
  <div class="scroller" bind:this={cols}>
    <div class="grid" style="grid-template-columns: repeat({stations.length}, 270px); grid-template-rows: auto repeat({maxLevel}, auto)">
      {#each stations as st, ci (st.id)}
        {@const lvl = built(st.id)}
        {@const max = st.levels.at(-1)?.level ?? 0}
        <header class="head" class:focus={focusId === st.id} data-st={st.id} style="grid-column:{ci + 1};grid-row:1">
          <div class="pic">
            {#if photos[st.id] || st.image}<img src={photos[st.id] ?? st.image} alt="" loading="lazy" />{/if}
          </div>
          <h3>{st.name}</h3>
          <div class="lv">
            <button class="mini" disabled={lvl <= 0} onclick={() => hideout.setLevel(st.id, lvl - 1)} aria-label={_('Lower built level')}>−</button>
            <b class:done={lvl >= max}>{lvl}<small>/{max}</small></b>
            <button class="mini" disabled={lvl >= max} onclick={() => hideout.setLevel(st.id, lvl + 1)} aria-label={_('Raise built level')}>+</button>
          </div>
        </header>
        {#each st.levels as l (l.level)}
          {@const next = isNext(st, l)}
          <article
            class="level"
            class:built={l.level <= lvl}
            class:ready={next && met(l)}
            class:blocked={next && !met(l)}
            style="grid-column:{ci + 1};grid-row:{l.level + 1}"
          >
            {#if l.level > 1}<span class="arrow" aria-hidden="true">↓</span>{/if}
            <div class="lh">
              <span class="num">{_('Level')} {l.level}</span>
              {#each mates(st.id, l.level) as m (m.id)}<i class="md" style="background:{m.color}" title="{m.name} built this"></i>{/each}
              {#if l.time}<span class="muted small">{time(l.time)}</span>{/if}
            </div>
            {#if l.stations.length || l.traders.length || l.skills.length}
              <div class="reqs">
                {#each l.stations as r (r.id)}
                  <a href={href('hideout') + `?st=${r.id}`} class:bad={built(r.id) < r.level}>{byId.get(r.id)?.name ?? '?'} {r.level}</a>
                {/each}
                {#each l.traders as r (r.name)}<span>{r.name} {_('LL')}{r.level}</span>{/each}
                {#each l.skills as r (r.name)}<span>{r.name} {r.level}</span>{/each}
              </div>
            {/if}
            <ul>
              {#each l.items as r (r.item.id)}
                <li>
                  {#if r.item.iconLink}<img src={r.item.iconLink} alt="" width="28" height="28" loading="lazy" />{/if}
                  <span class="cnt">{CURRENCY.has(r.item.id) ? rub(r.count) : `${r.count}×`}</span>
                  {#if CURRENCY.has(r.item.id)}<span>{r.item.shortName ?? r.item.name}</span>{:else}<a href={href('loot', r.item.id)}>{r.item.name}</a>{/if}
                  {#if r.fir}<span class="tag warn">{_('FIR')}</span>{/if}
                </li>
              {/each}
            </ul>
            {#if l.level > lvl}
              <div class="acts">
                <button class="mini" onclick={() => toCart(st, l)}>{_('+ Cart')}</button>
                {#if next}<button class="mini" onclick={() => hideout.setLevel(st.id, l.level)}>{_('Built')}</button>{/if}
              </div>
            {/if}
          </article>
        {/each}
      {/each}
    </div>
  </div>
  <p class="muted small credit">{_('Station pictures:')} <a href="https://escapefromtarkov.fandom.com/wiki/Hideout" target="_blank" rel="noreferrer">{_('EFT wiki')}</a> {_('(CC BY-SA) where available, otherwise tarkov.dev')}</p>
</div>

<style>
  .hideout {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
  }
  .bar {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 10px 16px;
    border-bottom: 1px solid var(--line);
    flex-wrap: wrap;
  }
  .grow {
    flex: 1;
  }
  .circle-btn {
    border: 1px solid color-mix(in srgb, var(--bad) 55%, var(--line));
    border-radius: 4px;
    padding: 5px 10px;
    color: var(--text);
    text-decoration: none;
    background: color-mix(in srgb, #7a1d1d 25%, var(--panel-2));
  }
  .circle-btn:hover {
    border-color: var(--accent);
  }
  .pad {
    padding: 16px;
  }
  .scroller {
    flex: 1;
    overflow: auto;
    padding: 12px 16px;
  }
  .grid {
    display: grid;
    gap: 26px 28px;
    align-items: stretch;
  }
  .head {
    position: sticky;
    top: -12px;
    z-index: 2;
    background: var(--bg);
    padding-bottom: 6px;
    border-bottom: 2px solid var(--line);
  }
  .head.focus {
    border-bottom-color: var(--accent);
  }
  /* Station pictures are small icons: show them whole and never blow them up. */
  .pic {
    height: 84px;
    border-radius: 5px;
    background: var(--panel-2);
    display: grid;
    place-items: center;
    padding: 8px;
  }
  .pic img {
    max-width: 100%;
    max-height: 68px;
    width: auto;
    height: auto;
    object-fit: contain;
  }
  h3 {
    margin: 8px 0 4px;
    font-size: 1.15rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--accent);
  }
  .lv {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .lv b {
    min-width: 40px;
    text-align: center;
    font-size: 1.05rem;
  }
  .lv b.done {
    color: var(--good);
  }
  .lv small {
    color: var(--muted);
    font-weight: 400;
  }
  .mini {
    padding: 1px 7px;
    font-size: 0.78rem;
  }
  .level {
    position: relative;
    border: 1px solid var(--line);
    border-radius: 5px;
    padding: 7px 8px;
    background: var(--panel);
    display: flex;
    flex-direction: column;
  }
  .arrow {
    position: absolute;
    top: -15px;
    left: 50%;
    transform: translateX(-50%);
    font-size: 0.85rem;
    color: var(--muted);
    line-height: 1;
  }
  .level.built {
    opacity: 0.4;
    filter: grayscale(1);
  }
  .level.ready {
    border-color: var(--good);
    background: color-mix(in srgb, var(--good) 9%, var(--panel));
  }
  .level.blocked {
    border-color: var(--warn);
    background: color-mix(in srgb, var(--warn) 9%, var(--panel));
  }
  .lh {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .num {
    font-weight: 700;
    font-size: 0.88rem;
    margin-right: auto;
  }
  .md {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .reqs {
    display: flex;
    flex-wrap: wrap;
    gap: 3px 8px;
    font-size: 0.78rem;
    margin-top: 3px;
    color: var(--muted);
  }
  .reqs a {
    color: var(--muted);
  }
  .reqs a.bad {
    color: var(--warn);
  }
  ul {
    list-style: none;
    margin: 4px 0 0;
    padding: 0;
    flex: 1;
  }
  li {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 0.8rem;
    margin-top: 3px;
  }
  li a {
    color: var(--text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cnt {
    color: var(--accent);
    flex: none;
  }
  .acts {
    display: flex;
    gap: 6px;
    justify-content: flex-end;
    margin-top: 5px;
  }
  .credit {
    margin: 0;
    padding: 4px 16px 8px;
  }
  .small {
    font-size: 0.8rem;
  }
</style>
