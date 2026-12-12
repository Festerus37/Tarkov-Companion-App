<script lang="ts">
  import { app, type Faction } from '../lib/stores/app.svelte';
  import { href } from '../lib/stores/router.svelte';
  import ConfirmButton from '../lib/components/ConfirmButton.svelte';


  import RegionArt from '../lib/components/RegionArt.svelte';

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
  const BOSSES = [
    `${W}/a/ac/Killa_Portrait.png`,
    `${W}/b/b4/Tagilla_Portrait.png`,
    `${W}/e/e3/Kaban_Portrait.png`,
    `${W}/d/d3/Kollontay_Portrait.png`,
    `${W}/3/3f/Shturman_Portrait.png`,
    `${W}/2/23/Sanitar_Portrait.png`,
  ];
  const A = 'https://assets.tarkov.dev';
  const ITEMS = [
    '5c0530ee86f774697952d952', // LEDX
    '57347ca924597744596b4e71', // graphics card
    '59faff1d86f7746c51718c9c', // bitcoin
    '5c12620d86f7743f8b198b72', // Tetriz
    '5bc9bc53d4351e00367fbcee', // golden rooster
    '59faf7ca86f7740dbe19f6c2', // Roler
    '5c05308086f7746b2101e90b', // Virtex
    '5d0378d486f77420421a5ff4', // military power filter
    '544fb45d4bdc2dee738b4568', // Salewa
    '5c12613b86f7743bbe2c3f76', // intelligence folder
  ].map((id) => `${A}/${id}-512.webp`);

  type Tile = { id: string; label: string; note: string; fallback: string; soon?: boolean } & (
    | { kind: 'img'; img: string; pos?: string }
    | { kind: 'grid'; pics: string[]; cls: string }
    | { kind: 'art' }
    | { kind: 'board' }
  );
  const TILES: Tile[] = [
    { id: 'quests', label: 'Quests', note: 'Objectives, rewards, guides and needed items', kind: 'board', fallback: '/maps/streets-of-tarkov.jpg' },
    { id: 'maps', label: 'Maps', note: 'Extracts, spawns, bosses and quest spots', kind: 'img', img: `${W}/5/54/Map_of_Tarkov.png/revision/latest/scale-to-width-down/640`, pos: '50% 45%', fallback: '/maps/shoreline.jpg' },
    { id: 'planner', label: 'Raid Planner', note: 'Route through tracked quests, spawn to exfil', kind: 'art', fallback: '/maps/woods.jpg' },
    { id: 'loot', label: 'Loot', note: 'Item categories and spawns', kind: 'grid', pics: ITEMS, cls: 'items', fallback: '/maps/interchange.jpg', soon: true },
    { id: 'hideout', label: 'Hideout', note: 'Station upgrade trees', kind: 'img', img: `${W}/d/d5/Hideout_Showcase_12.png/revision/latest/scale-to-width-down/640`, fallback: '/maps/factory.jpg', soon: true },
    { id: 'enemies', label: 'Enemies', note: 'Bosses and spawn chances', kind: 'grid', pics: BOSSES, cls: 'bosses', fallback: '/maps/reserve.jpg', soon: true },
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
  let broken = $state<Record<string, boolean>>({});
  const fail = (id: string) => () => (broken = { ...broken, [id]: true });
</script>

<div class="scroll-page home">
  <div class="wrap">
    <section class="hero">
      <div class="kicker">Escape from Tarkov</div>
      <h1>Tarkov <span>Companion</span></h1>

      <div class="profile">
        <span class="who">{app.mode === 'pve' ? 'PVE' : 'PVP'}</span>
        <label class="name">
          Name
          <input
            type="text"
            placeholder="Character name"
            maxlength="32"
            value={app.progress.name ?? ''}
            onchange={(e) => app.setName(e.currentTarget.value)}
          />
        </label>
        <label>Level <input type="number" min="1" max="79" value={app.progress.level} onchange={(e) => app.setLevel(+e.currentTarget.value)} /></label>
        <label>
          Faction
          <select value={app.progress.faction} onchange={(e) => app.setFaction(e.currentTarget.value as Faction)}>
            <option value="Any">Not set</option>
            <option value="USEC">USEC</option>
            <option value="BEAR">BEAR</option>
          </select>
        </label>
        <span class="prestige">Prestige <b>{app.progress.prestige}</b></span>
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
            <img src={t.img} alt="" referrerpolicy="no-referrer" style:object-position={t.pos} onerror={fail(t.id)} />
          {:else if t.kind === 'grid'}
            <div class="pics {t.cls}">
              {#each t.pics as p (p)}<img src={p} alt="" referrerpolicy="no-referrer" loading="lazy" onerror={fail(t.id)} />{/each}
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
                  <img src={pol.src} alt="" referrerpolicy="no-referrer" onerror={fail(t.id)} />
                </div>
              {/each}
            </div>
          {:else}
            <svg class="art" viewBox="200 120 900 560" preserveAspectRatio="xMidYMid slice"><RegionArt id="home" /></svg>
          {/if}
          <div class="shade"></div>
          <div class="text">
            <h2>{t.label}{#if t.soon}<span class="badge">Planned</span>{/if}</h2>
          </div>
        </a>
      {/each}
    </div>

    <p class="muted small foot">
      Data from tarkov.dev, updated {app.savedAt ? new Date(app.savedAt).toLocaleString() : 'never'}.
      <button class="link" onclick={() => app.load(true)} disabled={app.loading}>{app.loading ? 'Refreshing…' : 'Refresh now'}</button>
      · Quest guides and tile pictures from the Escape from Tarkov Wiki (CC BY-SA), item pictures from tarkov.dev.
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
  .pics {
    position: absolute;
    inset: 0;
    display: grid;
    background: #101213;
  }
  .pics img {
    position: static;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .pics.traders {
    grid-template-columns: repeat(4, 1fr);
    grid-template-rows: repeat(2, 1fr);
  }
  .pics.bosses {
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(2, 1fr);
  }
  .pics.bosses img {
    object-position: 50% 25%;
  }
  /* Loot: items laid out on a stash grid. */
  .pics.items {
    grid-template-columns: repeat(5, 1fr);
    grid-template-rows: repeat(2, 1fr);
    gap: 1px;
    padding: 10px 10px 40px;
    background:
      linear-gradient(#1c1f20, #121415);
  }
  .pics.items img {
    object-fit: contain;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.08);
    padding: 6%;
    box-sizing: border-box;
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
