<script lang="ts">
  import { app, type Faction } from '../lib/stores/app.svelte';
  import { href } from '../lib/stores/router.svelte';
  import ConfirmButton from '../lib/components/ConfirmButton.svelte';


  // Pictures are crops of Tomas's own in-game raid screens (public/maps).
  const TILES = [
    { id: 'quests', label: 'Quests', note: 'Objectives, rewards, guides and needed items', img: '/maps/streets-of-tarkov.jpg' },
    { id: 'maps', label: 'Maps', note: 'Extracts, spawns, BTR stops and quest spots', img: '/maps/shoreline.jpg' },
    { id: 'planner', label: 'Raid Planner', note: 'Route through tracked quests, spawn to exfil', img: '/maps/woods.jpg' },
    { id: 'loot', label: 'Loot', note: 'Item categories and spawns', img: '/maps/interchange.jpg', soon: true },
    { id: 'hideout', label: 'Hideout', note: 'Station upgrade trees', img: '/maps/factory.jpg', soon: true },
    { id: 'enemies', label: 'Enemies', note: 'Bosses and spawn chances', img: '/maps/reserve.jpg', soon: true },
  ];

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
          <img src={t.img} alt="" />
          <div class="shade"></div>
          <div class="text">
            <h2>{t.label}{#if t.soon}<span class="badge">Planned</span>{/if}</h2>
            <p>{t.note}</p>
          </div>
        </a>
      {/each}
    </div>

    <p class="muted small foot">
      Data from tarkov.dev, updated {app.savedAt ? new Date(app.savedAt).toLocaleString() : 'never'}.
      <button class="link" onclick={() => app.load(true)} disabled={app.loading}>{app.loading ? 'Refreshing…' : 'Refresh now'}</button>
      · Quest guides from the Escape from Tarkov Wiki (CC BY-SA).
    </p>
  </div>
</div>

<style>
  .home {
    padding: 0;
    /* A dim, blurred raid screen behind everything keeps the game's mood without getting in the way. */
    background:
      linear-gradient(180deg, rgba(14, 15, 16, 0.55) 0%, rgba(14, 15, 16, 0.92) 340px, var(--bg) 520px),
      url('/maps/lighthouse.jpg') center top / cover no-repeat;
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
  .tile p {
    margin: 2px 0 0;
    color: #cfc9b8;
    font-size: 0.9rem;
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
  .tile:hover img {
    transform: scale(1.04);
  }
  .tile.soon img {
    filter: grayscale(0.6) brightness(0.75);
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
