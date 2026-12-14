<script lang="ts">
  import { t as _ } from '../lib/i18n/index.svelte';
  import { app, type Faction } from '../lib/stores/app.svelte';
  import { href } from '../lib/stores/router.svelte';
  import ConfirmButton from '../lib/components/ConfirmButton.svelte';


  import RegionArt from '../lib/components/RegionArt.svelte';
  import { loadBanners } from '../lib/api/wikiStory';
  import { story } from '../lib/stores/story.svelte';
  import { CHAPTERS, ENDINGS } from '../lib/story';

  // Tile pictures. Maps/Hideout/portraits: Escape from Tarkov Wiki (CC BY-SA),
  // item pictures: tarkov.dev. Loaded on demand; if offline, a tile falls back
  // to one of Tomas's own raid-screen crops (public/maps).
  const W = 'https://static.wikia.nocookie.net/escapefromtarkov_gamepedia/images';
  const TRADERS = [
    `${W}/6/6b/Prapor_Portrait.png`,
    `${W}/c/c7/Therapist_Portrait.png`,
    `${W}/0/0a/Skier_Portrait.png`,
    `${W}/0/08/Peacekeeper_Portrait.png`,
    `${W}/e/ef/Mechanic_Portrait.png`,
    `${W}/8/8b/Ragman_Portrait.png`,
    `${W}/d/d1/Jaeger_Portrait.png`,
    `${W}/e/ea/Ref_Portrait.png`,
  ];
  type Tile = { id: string; label: string; note: string; fallback: string; soon?: boolean } & (
    | { kind: 'img'; img: string; pos?: string }
    | { kind: 'wall' }
    | { kind: 'art' }
    | { kind: 'board' }
  );
  const TILES: Tile[] = [
    { id: 'quests', label: 'Quests', note: 'Objectives, rewards, guides and needed items', kind: 'board', fallback: '/maps/streets-of-tarkov.jpg' },
    { id: 'maps', label: 'Maps', note: 'Extracts, spawns, bosses and quest spots', kind: 'img', img: `${W}/5/54/Map_of_Tarkov.png/revision/latest/scale-to-width-down/640`, pos: '50% 45%', fallback: '/maps/shoreline.jpg' },
    { id: 'planner', label: 'Raid Planner', note: 'Route through tracked quests, spawn to exfil', kind: 'art', fallback: '/maps/woods.jpg' },
    { id: 'loot', label: 'Loot', note: 'Item categories and spawns', kind: 'img', img: `${W}/2/22/Hideout_Showcase_16.png/revision/latest/scale-to-width-down/640`, pos: '40% 50%', fallback: '/maps/interchange.jpg' },
    { id: 'hideout', label: 'Hideout', note: 'Station upgrades and what they need', kind: 'img', img: `${W}/d/d5/Hideout_Showcase_12.png/revision/latest/scale-to-width-down/640`, fallback: '/maps/factory.jpg' },
    { id: 'enemies', label: 'Enemies', note: 'Bosses and spawn chances', kind: 'wall', fallback: '/maps/reserve.jpg' },
  ];
  // Quests tile: a trader's task board. Polaroids of the traders pinned next
  // to task notes, joined with red string. Positions in % of the tile.
  const POLAROIDS = [
    { src: TRADERS[0], x: 4, y: 8, r: -6 },
    { src: TRADERS[1], x: 22, y: 40, r: 4 },
    { src: TRADERS[4], x: 41, y: 6, r: -3 },
    { src: TRADERS[2], x: 78, y: 10, r: 5 },
    { src: TRADERS[3], x: 66, y: 44, r: -5 },
  ];
  const NOTES = [
    { x: 56, y: 4, r: 3, title: 'DEBUT', lines: ['Kill 5 Scavs', 'Bring 2 shotguns'], done: [true, false] },
    { x: 2, y: 52, r: -4, title: 'GUNSMITH', lines: ['Modify MP-133'], done: [false] },
    { x: 40, y: 48, r: 2, title: 'SHORTAGE', lines: ['Find 5 Salewa'], done: [true] },
  ];
  // Pin points (% of tile) the string runs through.
  const STRING = '10,14 30,46 47,12 62,10 84,16 72,50 46,54 8,58';
  // Enemies tile: a slice of the Enemies page's intel wall. Photos come from
  // tarkov.dev at runtime, like on the page itself.
  const WALL = [
    { id: 'bossKilla', name: 'KILLA', x: 3, y: 10, r: -5, stamp: 'ELIMINATE' },
    { id: 'bossKnight', name: 'KNIGHT', x: 27, y: 30, r: 3, stamp: 'EXTREME' },
    { id: 'bossTagilla', name: 'TAGILLA', x: 51, y: 6, r: -2, stamp: 'ELIMINATE' },
    { id: 'bossBoar', name: 'KABAN', x: 75, y: 24, r: 5, stamp: 'EXTREME' },
  ];
  const wallPics = $derived(WALL.map((w) => app.data?.mobs?.[w.id]?.portrait));
  // A single picture that fails on the board shouldn't swap the whole tile
  // for the fallback (that's what showed the old Streets shot on first
  // launch). Try it once more, then leave that polaroid blank.
  function retry(e: Event) {
    const img = e.currentTarget as HTMLImageElement;
    if (img.dataset.retried) return void (img.style.visibility = 'hidden');
    img.dataset.retried = '1';
    const src = img.src;
    setTimeout(() => (img.src = src + (src.includes('?') ? '&' : '?') + 'r=1'), 1200);
  }
  let broken = $state<Record<string, boolean>>({});
  const fail = (id: string) => () => (broken = { ...broken, [id]: true });
  // Tile pictures can fail on the very first launch (the wiki's image server
  // is slow to answer a burst of requests). Retry twice before falling back.
  const failSoft = (id: string) => (e: Event) => {
    const img = e.currentTarget as HTMLImageElement;
    const n = Number(img.dataset.tries ?? 0);
    if (n >= 2) return fail(id)();
    img.dataset.tries = String(n + 1);
    const src = img.src.replace(/[?&]r=\d+$/, '');
    setTimeout(() => (img.src = src + (src.includes('?') ? '&' : '?') + `r=${n + 1}`), 1500 * (n + 1));
  };

  // Story banner under the grid.
  let storyBg = $state<string | undefined>();
  $effect(() => {
    loadBanners().then((b) => (storyBg = b['The Ticket'] ?? Object.values(b)[0])).catch(() => {});
  });
  const pip = (id: string) =>
    story.chapterDone(id) ? 'done' : Object.keys(story.p.steps).some((k) => k.startsWith(id + '|')) ? 'part' : '';
</script>

<div class="scroll-page home">
  <div class="wrap">
    <section class="hero">
      <div class="kicker">{_('Escape from Tarkov')}</div>
      <h1>{_('Tarkov')} <span>{_('Companion')}</span></h1>

      <div class="profile">
        <span class="who">{app.mode === 'pve' ? 'PVE' : 'PVP'}</span>
        <label class="name">
          {_('Name')}
          <input
            type="text"
            placeholder={_('Character name')}
            maxlength="32"
            value={app.progress.name ?? ''}
            onchange={(e) => app.setName(e.currentTarget.value)}
          />
        </label>
        <label>{_('Level')} <input type="number" min="1" max="79" value={app.progress.level} onchange={(e) => app.setLevel(+e.currentTarget.value)} /></label>
        <label>
          {_('Faction')}
          <select value={app.progress.faction} onchange={(e) => app.setFaction(e.currentTarget.value as Faction)}>
            <option value="Any">{_('Not set')}</option>
            <option value="USEC">{_('USEC')}</option>
            <option value="BEAR">{_('BEAR')}</option>
          </select>
        </label>
        <span class="prestige">{_('Prestige')} <b>{app.progress.prestige}</b></span>
        <span class="grow"></span>
        <ConfirmButton
          class="big wipe"
          label="Wipe"
          sub="Reset all quest progress"
          confirmLabel="Confirm wipe"
          onconfirm={() => app.resetProgress()}
        />
        <ConfirmButton
          class="big prestige-btn"
          label="Prestige {app.progress.prestige + 1}"
          sub="Reset quests, prestige up"
          confirmLabel="Confirm prestige"
          onconfirm={() => app.prestigeUp()}
        />
      </div>
    </section>

    <div class="tiles">
      {#each TILES as t (t.id)}
        <a class="tile" class:soon={t.soon} href={href(t.id)}>
          {#if broken[t.id]}
            <img src={t.fallback} alt="" />
          {:else if t.kind === 'img'}
            <img src={t.img} alt="" referrerpolicy="no-referrer" style:object-position={t.pos} onerror={failSoft(t.id)} />
          {:else if t.kind === 'wall'}
            <div class="wall">
              {#each WALL as w, i (w.id)}
                <div class="dossier" style="left:{w.x}%;top:{w.y}%;rotate:{w.r}deg">
                  <i class="tape"></i>
                  {#if wallPics[i]}<img src={wallPics[i]} alt="" referrerpolicy="no-referrer" />{:else}<div class="nophoto">?</div>{/if}
                  <b>{w.name}</b>
                  <span class="st" class:x={w.stamp === 'EXTREME'}>{w.stamp}</span>
                </div>
              {/each}
            </div>
          {:else if t.kind === 'board'}
            <div class="board">
              <svg class="string" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points={STRING} /></svg>
              {#each NOTES as n (n.title)}
                <div class="note" style="left:{n.x}%;top:{n.y}%;rotate:{n.r}deg">
                  <i class="pin"></i>
                  <b>{n.title}</b>
                  {#each n.lines as l, i (l)}<span class:done={n.done[i]}>{n.done[i] ? '☑' : '☐'} {l}</span>{/each}
                </div>
              {/each}
              {#each POLAROIDS as pol (pol.src)}
                <div class="polaroid" style="left:{pol.x}%;top:{pol.y}%;rotate:{pol.r}deg">
                  <i class="pin"></i>
                  <img src={pol.src} alt="" referrerpolicy="no-referrer" onerror={retry} />
                </div>
              {/each}
            </div>
          {:else}
            <svg class="art" viewBox="200 120 900 560" preserveAspectRatio="xMidYMid slice"><RegionArt id="home" /></svg>
          {/if}
          <div class="shade"></div>
          <div class="text">
            <h2>{_(t.label)}{#if t.soon}<span class="badge">{_('Planned')}</span>{/if}</h2>
          </div>
        </a>
      {/each}
    </div>

    <a class="story" href={href('story')}>
      {#if storyBg}<img src={storyBg} alt="" referrerpolicy="no-referrer" onerror={() => (storyBg = undefined)} />{/if}
      <div class="story-shade"></div>
      <h2>{_('Story')}</h2>
      <div class="pips" title={_('Story chapters')}>
        {#each CHAPTERS as c (c.id)}<i class={pip(c.id)} title={c.title}></i>{/each}
      </div>
      <div class="ends">
        {#each ENDINGS as e (e.id)}
          <span class:got={story.endingDone(e.id)} style="--c:{e.color}">{e.name}</span>
        {/each}
      </div>
    </a>

    <p class="muted small foot">
      {_('Data from tarkov.dev, updated')} {app.savedAt ? new Date(app.savedAt).toLocaleString() : 'never'}.
      <button class="link" onclick={() => app.load(true)} disabled={app.loading}>{app.loading ? _('Refreshing…') : _('Refresh now')}</button>
      {_('· Quest guides and tile pictures from the Escape from Tarkov Wiki (CC BY-SA), enemy photos from tarkov.dev.')}
    </p>
  </div>
</div>

<style>
  .home {
    padding: 0;
    position: relative;
  }
  /* A dim raid screen behind everything keeps the game's mood without getting
     in the way. Fixed to the window, so it fills it at any size. */
  .home::before {
    content: '';
    position: fixed;
    inset: var(--header-h) 0 0 0;
    background:
      radial-gradient(ellipse at 30% 20%, rgba(14, 15, 16, 0.35) 0%, rgba(14, 15, 16, 0.78) 70%, rgba(14, 15, 16, 0.9) 100%),
      url('/maps/lighthouse.jpg') center / cover no-repeat;
    pointer-events: none;
  }
  .wrap {
    position: relative;
  }
  .wrap {
    max-width: 1280px;
    margin: 0 auto;
    padding: 34px 28px 24px;
  }
  .kicker {
    font-size: 0.72rem;
    letter-spacing: 0.42em;
    text-transform: uppercase;
    color: var(--accent);
    opacity: 0.75;
  }
  h1 {
    margin: 4px 0 14px;
    font-size: 2.4rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  h1 span {
    color: var(--muted);
    font-weight: 400;
  }
  .profile {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px 18px;
    padding: 12px 14px;
    background: rgba(22, 24, 26, 0.85);
    border: 1px solid var(--line);
    border-radius: 6px;
    font-size: 0.85rem;
  }
  .profile :global(button.big) {
    min-width: 170px;
    padding: 9px 18px;
    font-size: 1rem;
    font-weight: 800;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    border-width: 2px;
    border-radius: 4px;
    line-height: 1.1;
  }
  .profile :global(button.wipe) {
    color: #ff8a80;
    border-color: #8e2b25;
    background: linear-gradient(180deg, #3a1514, #241010);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 2px 8px rgba(0, 0, 0, 0.5);
  }
  .profile :global(button.wipe:hover),
  .profile :global(button.wipe.armed) {
    color: #fff;
    background: linear-gradient(180deg, #8e2b25, #5a1a16);
    border-color: #e0524f;
  }
  .profile :global(button.prestige-btn) {
    color: var(--accent);
    border-color: #6d6243;
    background: linear-gradient(180deg, #2e2a1d, #1c1a13);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 2px 8px rgba(0, 0, 0, 0.5);
  }
  .profile :global(button.prestige-btn:hover),
  .profile :global(button.prestige-btn.armed) {
    color: #111;
    background: linear-gradient(180deg, #e0d19f, #b5a56f);
    border-color: var(--accent);
  }
  .name input {
    width: 170px;
  }
  .prestige b {
    color: var(--accent);
  }
  .who {
    color: var(--accent);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    font-size: 0.75rem;
  }
  .grow {
    flex: 1;
  }
  input[type='number'] {
    width: 56px;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 18px;
    margin-top: 26px;
  }
  @media (max-width: 1000px) {
    .tiles {
      grid-template-columns: repeat(2, 1fr);
    }
  }
  .tile {
    position: relative;
    aspect-ratio: 16 / 9;
    border: 1px solid var(--line);
    border-radius: 8px;
    overflow: hidden;
    text-decoration: none;
    color: var(--text);
    background: var(--panel);
  }
  .tile img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.25s ease;
  }
  .shade {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, rgba(0, 0, 0, 0) 35%, rgba(0, 0, 0, 0.88) 100%);
  }
  .text {
    position: absolute;
    left: 16px;
    right: 16px;
    bottom: 12px;
  }
  .tile h2 {
    margin: 0;
    font-size: 1.5rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .badge {
    font-size: 0.65rem;
    letter-spacing: 0.1em;
    padding: 2px 6px;
    border: 1px solid var(--muted);
    border-radius: 3px;
    color: var(--muted);
  }
  .tile:hover {
    border-color: var(--accent);
  }
  .tile:hover img,
  .tile:hover .art {
    transform: scale(1.04);
  }
  /* Story: a slim full-width banner under the 2x3 grid. */
  .story {
    position: relative;
    display: flex;
    align-items: center;
    gap: 28px;
    height: 92px;
    margin-top: 18px;
    padding: 0 22px;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: linear-gradient(90deg, #1b1d20, #24272b);
    color: var(--text);
    text-decoration: none;
  }
  .story:hover {
    border-color: var(--accent);
  }
  .story img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 40%;
    transition: transform 0.25s ease;
  }
  .story:hover img {
    transform: scale(1.03);
  }
  .story-shade {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, rgba(10, 11, 12, 0.92) 0%, rgba(10, 11, 12, 0.55) 45%, rgba(10, 11, 12, 0.85) 100%);
  }
  .story h2,
  .story .pips,
  .story .ends {
    position: relative;
  }
  .story h2 {
    margin: 0;
    font-size: 1.4rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .pips {
    display: flex;
    gap: 6px;
  }
  .pips i {
    width: 14px;
    height: 14px;
    border: 2px solid rgba(255, 255, 255, 0.45);
    border-radius: 50%;
  }
  .pips i.part {
    background: linear-gradient(90deg, var(--accent) 50%, transparent 50%);
    border-color: var(--accent);
  }
  .pips i.done {
    background: var(--accent);
    border-color: var(--accent);
  }
  .ends {
    margin-left: auto;
    display: flex;
    gap: 8px;
  }
  .ends span {
    padding: 3px 9px;
    border: 2px solid var(--c);
    border-radius: 3px;
    color: var(--c);
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    background: rgba(0, 0, 0, 0.45);
    opacity: 0.75;
  }
  .ends span.got {
    background: var(--c);
    color: #111;
    opacity: 1;
  }
  /* Enemies: a slice of the intel wall. */
  .wall {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background:
      radial-gradient(ellipse at 50% 20%, rgba(255, 255, 255, 0.06), transparent 70%),
      repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.16) 0 1px, transparent 1px 38px),
      linear-gradient(#3a3b38, #232422);
    transition: transform 0.25s ease;
  }
  .tile:hover .wall {
    transform: scale(1.04);
  }
  .dossier {
    position: absolute;
    width: 22%;
    padding: 4px 4px 6px;
    background: #e6e0cf;
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.55);
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .dossier img,
  .dossier .nophoto {
    position: static;
    width: 100%;
    aspect-ratio: 1;
    object-fit: cover;
    object-position: 50% 20%;
    background: #2b2b28;
    filter: grayscale(0.35) contrast(1.05);
    transform: none !important;
  }
  .dossier .nophoto {
    display: grid;
    place-items: center;
    color: #777;
    font-size: 1.4rem;
  }
  .dossier b {
    margin-top: 3px;
    color: #1d1c19;
    font-size: 0.66rem;
    letter-spacing: 0.12em;
  }
  .dossier .st {
    position: absolute;
    top: 38%;
    left: 50%;
    translate: -50% 0;
    rotate: -14deg;
    padding: 1px 4px;
    border: 2px solid #b8302a;
    color: #b8302a;
    font-size: 0.56rem;
    font-weight: 800;
    letter-spacing: 0.1em;
    background: rgba(230, 224, 207, 0.25);
  }
  .dossier .st.x {
    border-color: #d8492f;
    color: #d8492f;
  }
  .tape {
    position: absolute;
    top: -7px;
    left: 50%;
    translate: -50% 0;
    rotate: -3deg;
    width: 40%;
    height: 12px;
    background: rgba(220, 210, 170, 0.75);
  }
  .board {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background:
      radial-gradient(ellipse at 50% 30%, rgba(255, 255, 255, 0.05), transparent 70%),
      repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.18) 0 2px, transparent 2px 60px),
      linear-gradient(#2a2620, #1b1915);
    transition: transform 0.25s ease;
  }
  .tile:hover .board {
    transform: scale(1.04);
  }
  .string {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    z-index: 2;
    pointer-events: none;
  }
  .string polyline {
    fill: none;
    stroke: #b3302a;
    stroke-width: 0.5;
    opacity: 0.85;
    vector-effect: non-scaling-stroke;
    stroke-width: 1.6px;
  }
  .polaroid,
  .note {
    position: absolute;
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.55);
  }
  .polaroid {
    width: 17%;
    padding: 4px 4px 12px;
    background: #d9d4c7;
    z-index: 3;
  }
  .board .polaroid img {
    position: static;
    width: 100%;
    height: auto;
    aspect-ratio: 1;
    object-fit: cover;
    filter: sepia(0.25) contrast(1.05);
    transition: none;
  }
  .tile:hover .board .polaroid img {
    transform: none;
  }
  .note {
    width: 24%;
    padding: 6px 7px 7px;
    background: #cfc6a8;
    color: #2a2721;
    font: 600 10px/1.35 system-ui, sans-serif;
    display: flex;
    flex-direction: column;
    gap: 1px;
    z-index: 1;
  }
  .note b {
    font-size: 11px;
    letter-spacing: 0.08em;
    border-bottom: 1px solid rgba(0, 0, 0, 0.25);
    margin-bottom: 2px;
  }
  .note .done {
    text-decoration: line-through;
    opacity: 0.6;
  }
  .pin {
    position: absolute;
    top: -4px;
    left: 50%;
    width: 9px;
    height: 9px;
    margin-left: -4px;
    border-radius: 50%;
    background: radial-gradient(circle at 35% 35%, #ff7a6e, #a3221b);
    box-shadow: 0 2px 2px rgba(0, 0, 0, 0.5);
    z-index: 4;
  }
  .art {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transition: transform 0.25s ease;
  }
  .tile.soon img {
    filter: grayscale(0.5) brightness(0.75);
  }
  .foot {
    margin-top: 20px;
  }
  .small {
    font-size: 0.8rem;
  }
  .link {
    border: none;
    background: none;
    color: var(--accent);
    padding: 0 4px;
    text-decoration: underline;
  }
</style>
