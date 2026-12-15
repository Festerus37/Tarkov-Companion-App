<script lang="ts">
  import { t as _ } from '../lib/i18n/index.svelte';
  // Enemies: an intel board in a hideout ops room. Every boss gets a dossier
  // pinned to the wall (photo, threat, maps with spawn chance); clicking one
  // opens the full file with the wiki's write-up. Photos and numbers come
  // from tarkov.dev, the write-up from the Escape from Tarkov Wiki (CC BY-SA).
  import { fly } from 'svelte/transition';
  import { loadWikiBoss, type WikiBoss } from '../lib/api/wikiBoss';
  import { enemyIntel, type EnemyIntel } from '../lib/enemies';
  import { app } from '../lib/stores/app.svelte';
  import { href, router } from '../lib/stores/router.svelte';

  const intel = $derived(enemyIntel(app.data));
  const mapFilter = $derived(router.route.query.map ?? '');
  const mapsWithBosses = $derived.by(() => {
    const seen = new Map<string, string>();
    for (const e of intel) for (const m of e.maps) seen.set(m.map, m.mapName);
    return [...seen].sort((a, b) => a[1].localeCompare(b[1]));
  });
  const shown = $derived(mapFilter ? intel.filter((e) => e.maps.some((m) => m.map === mapFilter)) : intel);

  const openName = $derived(router.route.parts[1] ?? null);
  const open = $derived(openName ? (intel.find((e) => e.name === openName) ?? null) : null);
  function setFilter(map: string) {
    router.setQuery(map ? { map } : {});
  }
  const cardHref = (e: EnemyIntel) => href('enemies', e.name) + (mapFilter ? `?map=${mapFilter}` : '');
  const closeHref = $derived(href('enemies') + (mapFilter ? `?map=${mapFilter}` : ''));

  let wiki = $state<WikiBoss | null>(null);
  // Some bosses only have a portrait-shaped picture: show it whole on a blurred copy.
  let tallPoster = $state(false);
  let wikiErr = $state<string | null>(null);
  $effect(() => {
    const e = open;
    wiki = null;
    wikiErr = null;
    if (!e) return;
    let alive = true;
    loadWikiBoss(e.wiki)
      .then((w) => alive && (wiki = w))
      .catch((err) => alive && (wikiErr = String(err?.message ?? err)));
    return () => (alive = false);
  });

  // A slight, stable tilt per card so the wall doesn't look like a spreadsheet.
  const tilt = (i: number) => [-1.6, 1.1, -0.6, 1.8, -1.2, 0.5, 1.4, -1.9][i % 8];
  const pct = (c: number) => `${Math.round(c * 100)}%`;
  const stamp = (e: EnemyIntel) => (e.threat >= 5 ? 'EXTREME' : e.threat >= 4 ? 'ELIMINATE' : 'TARGET');

  function onKey(ev: KeyboardEvent) {
    if (ev.key === 'Escape' && open) router.go(closeHref);
  }
  // Wall pictures: the bigger poster, except where it's noisy when blown up (then the portrait).
  const PORTRAIT_ON_WALL = new Set(['Kaban', 'Kollontay', 'Partisan', 'Partizan']);
  const wallPic = (e: { name: string; poster?: string; portrait?: string }) =>
    PORTRAIT_ON_WALL.has(e.name) ? (e.portrait ?? e.poster) : (e.poster ?? e.portrait);
  // Posters where the boss isn't in the middle.
  const WALL_POS: Record<string, string> = { Killa: '78% 15%', Sanitar: '12% 15%' };
</script>

<svelte:window onkeydown={onKey} />

<div class="room">
  <header class="head">
    <div>
      <div class="kicker">{_('Ops room ·')} {app.mode === 'pve' ? 'PVE' : 'PVP'}</div>
      <h1>{_('High-value targets')}</h1>
    </div>
    <nav class="tags">
      <button class:on={!mapFilter} onclick={() => setFilter('')}>{_('All maps')}</button>
      {#each mapsWithBosses as [id, name] (id)}
        <button class:on={mapFilter === id} onclick={() => setFilter(id)}>{name}</button>
      {/each}
    </nav>
  </header>

  <div class="wall">
    {#each shown as e, i (e.name)}
      <a class="dossier" class:sel={open?.name === e.name} href={cardHref(e)} style="rotate:{tilt(i)}deg">
        <i class="tape l"></i><i class="tape r"></i>
        <div class="photo">
          {#if wallPic(e)}
            <!-- the poster is the sharper picture; the small portrait is the fallback -->
            <img
              src={wallPic(e)}
              style:object-position={WALL_POS[e.name]}
              alt=""
              loading="lazy"
              referrerpolicy="no-referrer"
              onerror={(ev) => {
                const img = ev.currentTarget as HTMLImageElement;
                if (e.portrait && img.src !== e.portrait) img.src = e.portrait;
              }}
            />
          {:else}<div class="nophoto">?</div>{/if}
          <span class="stamp" class:x={e.threat >= 5}>{stamp(e)}</span>
        </div>
        <div class="file">
          <div class="fname">{e.name}</div>
          <div class="role">{_(e.role)}</div>
          <div class="row">
            <span class="threat" title={_('Threat (our rating)')}>{#each Array(5) as _, k}<i class:on={k < e.threat}></i>{/each}</span>
            {#if e.health}<span class="hp">{e.health} {_('HP')}</span>{/if}
          </div>
          <div class="maps">
            {#each e.maps.slice(0, 4) as m (m.map)}<span class:hit={m.map === mapFilter}>{m.mapName} <b>{pct(m.chance)}</b></span>{/each}
            {#if e.maps.length > 4}<span>+{e.maps.length - 4}</span>{/if}
          </div>
        </div>
      </a>
    {/each}
  </div>

  <p class="credit">
    {_('Photos and numbers: tarkov.dev (')}{app.mode === 'pve' ? 'PVE' : 'PVP'} {_('spawn chances). Write-ups: Escape from Tarkov Wiki (CC BY-SA). Threat rating is ours.')}
  </p>
</div>

{#if open}
  <button class="scrim" aria-label={_('Close dossier')} onclick={() => router.go(closeHref)}></button>
  {#key open.name}
    <aside class="panel" transition:fly={{ x: 600, duration: 220 }} aria-label={_('Dossier')}>
      <header>
        <div>
          <div class="kicker">{_('Dossier')}</div>
          <h2>{open.name}</h2>
        </div>
        <a class="x" href={closeHref} title={_('Close (Esc)')}>✕</a>
      </header>
      {#if open.poster || open.portrait}
        {#key open.poster ?? open.portrait}
          <div class="poster-box" class:tall={tallPoster}>
            {#if tallPoster}<img class="poster-bg" src={open.poster ?? open.portrait} alt="" referrerpolicy="no-referrer" />{/if}
            <img
              class="poster"
              src={open.poster ?? open.portrait}
              alt=""
              referrerpolicy="no-referrer"
              onload={(e) => {
                const i = e.currentTarget as HTMLImageElement;
                tallPoster = i.naturalHeight > i.naturalWidth * 0.8;
              }}
            />
          </div>
        {/key}
      {/if}
      <div class="top">
      {#if wiki?.photo}
        <figure class="raidshot"><img src={wiki.photo} alt="{open.name} in raid" referrerpolicy="no-referrer" /><figcaption>{_('In raid · wiki')}</figcaption></figure>
      {/if}
      <div class="side">
      <div class="facts">
        <div><span>{_('Threat')}</span><b class="threat">{#each Array(5) as _, k}<i class:on={k < open.threat}></i>{/each}</b></div>
        {#if open.health}<div><span>{_('Health')}</span><b>{open.health} {_('HP')}</b></div>{/if}
        {#if open.guards.length}<div><span>{_('Guards')}</span><b>{open.guards.join(', ')}</b></div>{/if}
      </div>
      <h4>{_('Where')}</h4>
      <ul class="where">
        {#each open.maps as m (m.map)}
          <li><a href={href('maps', m.map) + '?show=spawn-boss'}>{m.mapName}</a><span class="bar"><i style="width:{pct(m.chance)}"></i></span><b>{pct(m.chance)}</b></li>
        {/each}
        {#if open.maps.length === 0}<li class="muted">{_('No spawn data for this mode.')}</li>{/if}
      </ul>
      </div>
      </div>
      {#if wiki}
        {#each wiki.intro as l, i (i)}<p>{l}</p>{/each}
        {#each wiki.sections as s (s.title)}
          <h4>{s.title}</h4>
          {#each s.lines as l, i (i)}<p class:li={l.startsWith('•') || l.startsWith('▸')}>{l}</p>{/each}
        {/each}
        <p class="src"><a href={wiki.url} target="_blank" rel="noreferrer">{_('Escape from Tarkov Wiki')}</a> {_('(CC BY-SA)')}</p>
      {:else if wikiErr}
        <p class="muted">{_('Couldn\'t load the wiki:')} {wikiErr}</p>
      {:else}
        <p class="muted">{_('Loading the file…')}</p>
      {/if}
    </aside>
  {/key}
{/if}

<style>
  .room {
    height: calc(100vh - var(--header-h));
    overflow-y: auto;
    padding: 22px 28px 30px;
    /* Dark concrete wall with faint panel seams and a lamp glow at the top. */
    background:
      radial-gradient(ellipse at 50% -10%, rgba(255, 214, 150, 0.12), transparent 55%),
      repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.25) 0 2px, transparent 2px 240px),
      repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.2) 0 2px, transparent 2px 180px),
      linear-gradient(#22231f, #171815);
  }
  .head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 20px;
    flex-wrap: wrap;
    margin-bottom: 22px;
  }
  .kicker {
    font-size: 0.72rem;
    letter-spacing: 0.4em;
    text-transform: uppercase;
    color: #c0463d;
  }
  h1 {
    margin: 2px 0 0;
    font-family: Bahnschrift, 'DIN Alternate', system-ui, sans-serif;
    font-size: 2.1rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .tags button {
    padding: 4px 10px;
    font-size: 0.8rem;
    background: rgba(0, 0, 0, 0.35);
    border: 1px solid #3c3d36;
    border-radius: 3px;
    color: #c9c3b2;
  }
  .tags button.on {
    border-color: #c0463d;
    color: #fff;
    background: rgba(192, 70, 61, 0.25);
  }
  .wall {
    display: grid;
    /* at most seven dossiers per row; they grow with the window instead */
    grid-template-columns: repeat(auto-fill, minmax(max(210px, calc((100% - 6 * 26px) / 7)), 1fr));
    gap: 34px 26px;
    padding: 10px 6px;
  }
  .dossier {
    position: relative;
    display: block;
    background: linear-gradient(#ddd5bf, #cdc3a8);
    color: #23201a;
    text-decoration: none;
    padding: 10px 10px 12px;
    box-shadow: 0 10px 22px rgba(0, 0, 0, 0.55), inset 0 0 40px rgba(120, 90, 40, 0.18);
    transition: transform 0.15s ease, box-shadow 0.15s ease;
  }
  .dossier:hover,
  .dossier.sel {
    transform: translateY(-4px) scale(1.03);
    box-shadow: 0 16px 30px rgba(0, 0, 0, 0.7), inset 0 0 40px rgba(120, 90, 40, 0.18);
    z-index: 2;
  }
  .dossier.sel {
    outline: 2px solid #c0463d;
  }
  .tape {
    position: absolute;
    top: -9px;
    width: 58px;
    height: 18px;
    background: rgba(214, 205, 170, 0.55);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  }
  .tape.l {
    left: -12px;
    rotate: -32deg;
  }
  .tape.r {
    right: -12px;
    rotate: 30deg;
  }
  .photo {
    position: relative;
    aspect-ratio: 4 / 5;
    background: #1b1c1a;
    overflow: hidden;
    border: 1px solid #8f866d;
  }
  .photo img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 15%;
    filter: grayscale(0.35) contrast(1.08) sepia(0.15);
  }
  .nophoto {
    display: grid;
    place-items: center;
    height: 100%;
    font-size: 3rem;
    color: #555;
  }
  .stamp {
    position: absolute;
    right: 6px;
    bottom: 12px;
    rotate: -12deg;
    padding: 2px 8px;
    border: 3px solid rgba(178, 38, 30, 0.9);
    color: rgba(178, 38, 30, 0.95);
    font: 900 1rem/1.1 Bahnschrift, 'Arial Black', system-ui, sans-serif;
    letter-spacing: 0.12em;
    background: rgba(221, 213, 191, 0.25);
    mix-blend-mode: multiply;
  }
  .stamp.x {
    color: #fff;
    background: rgba(178, 38, 30, 0.85);
    mix-blend-mode: normal;
  }
  .file {
    padding-top: 8px;
  }
  .fname {
    font: 800 1.25rem/1.1 Bahnschrift, 'DIN Alternate', system-ui, sans-serif;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .role {
    font-size: 0.78rem;
    color: #5a5446;
    margin: 2px 0 6px;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.75rem;
    font-weight: 700;
  }
  .threat {
    display: inline-flex;
    gap: 3px;
  }
  .threat i {
    width: 12px;
    height: 6px;
    background: rgba(0, 0, 0, 0.18);
  }
  .threat i.on {
    background: #b2261e;
  }
  .maps {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 7px;
  }
  .maps span {
    font-size: 0.7rem;
    padding: 1px 5px;
    border: 1px solid rgba(0, 0, 0, 0.3);
    border-radius: 2px;
  }
  .maps span.hit {
    background: #23201a;
    color: #e8dfc6;
  }
  .credit {
    margin-top: 26px;
    font-size: 0.75rem;
    color: #8a877c;
  }
  .panel {
    position: fixed;
    top: var(--header-h);
    right: 0;
    bottom: 0;
    width: max(460px, 50vw);
    overflow-y: auto;
    background: #141513;
    border-left: 1px solid #3a3a32;
    padding: 14px 16px 20px;
    z-index: 1200;
    box-shadow: -10px 0 30px rgba(0, 0, 0, 0.5);
  }
  .scrim {
    position: fixed;
    inset: var(--header-h) 0 0 0;
    z-index: 1199;
    border: 0;
    padding: 0;
    background: rgba(0, 0, 0, 0.35);
    cursor: default;
  }
  .top {
    display: flex;
    gap: 16px;
    align-items: flex-start;
  }
  .side {
    flex: 1;
    min-width: 0;
  }
  .raidshot {
    flex: 0 0 auto;
    width: min(40%, 280px);
    margin: 12px 0 0;
    padding: 6px 6px 4px;
    background: #e6e0cf;
    rotate: -1.5deg;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.5);
  }
  .raidshot img {
    display: block;
    width: 100%;
  }
  .raidshot figcaption {
    color: #333;
    font-size: 0.68rem;
    text-align: center;
    margin-top: 3px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .panel header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
  }
  .panel h2 {
    margin: 0;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .x {
    color: var(--text);
    text-decoration: none;
    font-size: 1.1rem;
    padding: 2px 6px;
  }
  .poster-box {
    position: relative;
    margin: 10px 0;
    border: 1px solid #3a3a32;
    overflow: hidden;
  }
  .poster {
    position: relative;
    display: block;
    width: 100%;
    max-height: 300px;
    object-fit: cover;
    object-position: 50% 20%;
  }
  .poster-box.tall {
    height: 300px;
  }
  .poster-box.tall .poster {
    height: 100%;
    max-height: none;
    object-fit: contain;
  }
  .poster-bg {
    position: absolute;
    inset: -20px;
    width: calc(100% + 40px);
    height: calc(100% + 40px);
    object-fit: cover;
    filter: blur(18px) brightness(0.45);
  }
  .facts div {
    display: flex;
    gap: 10px;
    padding: 4px 0;
    border-bottom: 1px solid #262722;
    font-size: 0.88rem;
  }
  .facts span {
    width: 70px;
    color: var(--muted);
    flex: none;
  }
  .panel h4 {
    margin: 16px 0 6px;
    color: var(--accent);
    font-size: 0.78rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .where {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .where li {
    display: grid;
    grid-template-columns: 120px 1fr 44px;
    align-items: center;
    gap: 8px;
    padding: 3px 0;
    font-size: 0.88rem;
  }
  .where a {
    color: var(--text);
  }
  .bar {
    height: 6px;
    background: #2a2b26;
  }
  .bar i {
    display: block;
    height: 100%;
    background: #b2261e;
  }
  .where b {
    text-align: right;
  }
  .panel p {
    font-size: 0.88rem;
    line-height: 1.45;
    color: #d6d0bf;
    margin: 6px 0;
  }
  .panel p.li {
    margin: 2px 0 2px 6px;
  }
  .src {
    margin-top: 16px !important;
    font-size: 0.75rem !important;
    color: var(--muted) !important;
  }
</style>
