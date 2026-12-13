<script lang="ts">
  // Hideout: one column per station, every level with its requirements.
  // Built levels are ticked by hand (per game mode); unbuilt requirements feed
  // the Cart and the Loot page's "needed for hideout" marks.
  import type { HideoutLevel, HideoutStation } from '../lib/api/types';
  import SquadLegend from '../lib/components/SquadLegend.svelte';
  import { app } from '../lib/stores/app.svelte';
  import { cart } from '../lib/stores/bookmarks.svelte';
  import { hideout, hideoutNeeds } from '../lib/stores/hideout.svelte';
  import { href, router } from '../lib/stores/router.svelte';
  import { squad } from '../lib/stores/squad.svelte';

  const CURRENCY = new Set(['5449016a4bdc2d6f028b456f', '5696686a4bdc2da3298b456a', '569668774bdc2da2298b4568']);
  const stations = $derived(app.data?.hideout ?? []);
  const byId = $derived(new Map(stations.map((s) => [s.id, s])));
  const q = $derived(router.route.query);
  const showBuilt = $derived(q.built === '1');
  const focusId = $derived(q.st ?? '');

  const built = (id: string) => hideout.level(id);
  const met = (l: HideoutLevel) => l.stations.every((r) => built(r.id) >= r.level);
  const isNext = (st: HideoutStation, l: HideoutLevel) => l.level === built(st.id) + 1;

  function setQuery(patch: Record<string, string | null>) {
    const next: Record<string, string> = { ...router.route.query };
    for (const [k, v] of Object.entries(patch)) {
      if (!v) delete next[k];
      else next[k] = v;
    }
    router.setQuery(next);
  }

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

<div class="hideout">
  <div class="bar">
    <label><input type="checkbox" checked={showBuilt} onchange={() => setQuery({ built: showBuilt ? null : '1' })} /> Show built levels</label>
    <button disabled={!ready.length} onclick={allReadyToCart} title="Adds the items of every upgrade you can start now">+ Cart: all {ready.length} ready upgrades</button>
    <span class="muted small">{totalNeeded} different items still needed</span>
    <span class="grow"></span>
    <SquadLegend />
  </div>
  {#if !stations.length}
    <p class="muted pad">No hideout data for {app.mode === 'pve' ? 'PVE' : 'PVP'} yet. Refresh the data from the header if this stays empty.</p>
  {/if}
  <div class="cols" bind:this={cols}>
    {#each stations as st (st.id)}
      {@const lvl = built(st.id)}
      {@const max = st.levels.at(-1)?.level ?? 0}
      <section class="col" class:focus={focusId === st.id} data-st={st.id}>
        <header>
          <h3>{st.name}</h3>
          <div class="lv">
            <button class="mini" disabled={lvl <= 0} onclick={() => hideout.setLevel(st.id, lvl - 1)} aria-label="Lower built level">−</button>
            <b class:done={lvl >= max}>{lvl}<small>/{max}</small></b>
            <button class="mini" disabled={lvl >= max} onclick={() => hideout.setLevel(st.id, lvl + 1)} aria-label="Raise built level">+</button>
          </div>
        </header>
        {#each st.levels as l (l.level)}
          {#if showBuilt || l.level > lvl}
            {@const next = isNext(st, l)}
            <article class="level" class:built={l.level <= lvl} class:next class:blocked={next && !met(l)}>
              <div class="lh">
                <span class="num">Level {l.level}</span>
                {#each mates(st.id, l.level) as m (m.id)}<i class="md" style="background:{m.color}" title="{m.name} built this"></i>{/each}
                {#if l.time}<span class="muted small">{time(l.time)}</span>{/if}
              </div>
              {#if l.stations.length || l.traders.length || l.skills.length}
                <div class="reqs">
                  {#each l.stations as r (r.id)}
                    <a href={href('hideout') + `?st=${r.id}`} class:bad={built(r.id) < r.level}>{byId.get(r.id)?.name ?? '?'} {r.level}</a>
                  {/each}
                  {#each l.traders as r (r.name)}<span>{r.name} LL{r.level}</span>{/each}
                  {#each l.skills as r (r.name)}<span>{r.name} {r.level}</span>{/each}
                </div>
              {/if}
              <ul>
                {#each l.items as r (r.item.id)}
                  <li>
                    {#if r.item.iconLink}<img src={r.item.iconLink} alt="" width="28" height="28" loading="lazy" />{/if}
                    <span class="cnt">{CURRENCY.has(r.item.id) ? rub(r.count) : `${r.count}×`}</span>
                    {#if CURRENCY.has(r.item.id)}<span>{r.item.shortName ?? r.item.name}</span>{:else}<a href={href('loot', r.item.id)}>{r.item.name}</a>{/if}
                    {#if r.fir}<span class="tag warn">FIR</span>{/if}
                  </li>
                {/each}
              </ul>
              {#if l.level > lvl}
                <div class="acts">
                  <button class="mini" onclick={() => toCart(st, l)}>+ Cart</button>
                  {#if next}<button class="mini" onclick={() => hideout.setLevel(st.id, l.level)}>Built</button>{/if}
                </div>
              {/if}
            </article>
          {/if}
        {/each}
        {#if !showBuilt && lvl >= max}<p class="muted small maxed">Fully built</p>{/if}
      </section>
    {/each}
  </div>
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
  .bar label {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 0.85rem;
  }
  .grow {
    flex: 1;
  }
  .pad {
    padding: 16px;
  }
  .cols {
    flex: 1;
    display: flex;
    gap: 10px;
    overflow: auto;
    padding: 12px 16px;
    align-items: flex-start;
  }
  .col {
    flex: 0 0 250px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 5px;
    padding: 8px;
  }
  .col.focus {
    border-color: var(--accent);
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;
  }
  h3 {
    margin: 0;
    font-size: 0.92rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--accent);
  }
  .lv {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .lv b {
    min-width: 34px;
    text-align: center;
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
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 6px 7px;
    margin-top: 6px;
    background: var(--panel-2);
  }
  .level.built {
    opacity: 0.45;
  }
  .level.next {
    border-color: var(--good);
  }
  .level.blocked {
    border-color: var(--warn);
  }
  .lh {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .num {
    font-weight: 700;
    font-size: 0.85rem;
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
  .maxed {
    text-align: center;
    margin: 8px 0 2px;
  }
  .small {
    font-size: 0.8rem;
  }
</style>
