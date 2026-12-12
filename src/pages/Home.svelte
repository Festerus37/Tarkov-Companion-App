<script lang="ts">
  import { app, type Faction } from '../lib/stores/app.svelte';
  import { href } from '../lib/stores/router.svelte';
  import ConfirmButton from '../lib/components/ConfirmButton.svelte';

  const counts = $derived.by(() => {
    const c = { available: 0, completed: 0, locked: 0 };
    for (const t of app.data?.tasks ?? []) {
      const s = app.questStatus(t);
      if (s in c) c[s as keyof typeof c]++;
    }
    return c;
  });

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
        <span class="who">{app.mode === 'pve' ? 'PVE' : 'PVP'} character</span>
        <label>Level <input type="number" min="1" max="79" value={app.progress.level} onchange={(e) => app.setLevel(+e.currentTarget.value)} /></label>
        <label>
          Faction
          <select value={app.progress.faction} onchange={(e) => app.setFaction(e.currentTarget.value as Faction)}>
            <option value="Any">Not set</option>
            <option value="USEC">USEC</option>
            <option value="BEAR">BEAR</option>
          </select>
        </label>
        <span>Prestige <b>{app.progress.prestige}</b></span>
        <span class="muted">{counts.available} available · {counts.completed} done · {counts.locked} locked</span>
        <span class="grow"></span>
        <ConfirmButton label="Reset (wipe)" confirmLabel="Click again: wipes all quest progress" onconfirm={() => app.resetProgress()} />
        <ConfirmButton label="Prestige +1" confirmLabel="Click again: prestige and reset quests" onconfirm={() => app.prestigeUp()} />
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
    gap: 6px 16px;
    padding: 8px 12px;
    background: rgba(22, 24, 26, 0.85);
    border: 1px solid var(--line);
    border-radius: 6px;
    font-size: 0.85rem;
  }
  .profile :global(button) {
    font-size: 0.8rem;
    padding: 3px 8px;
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
