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

  const TILES = [
    { id: 'quests', label: 'Quests', note: 'Active quests, objectives, needed items and keys' },
    { id: 'maps', label: 'Maps', note: 'Interactive maps: extracts, spawns, quest objectives' },
    { id: 'planner', label: 'Raid Planner', note: 'Rough route through tracked quests, spawn to exfil' },
    { id: 'loot', label: 'Loot', note: 'Item categories and spawns (planned)' },
    { id: 'hideout', label: 'Hideout', note: 'Station upgrade trees (planned)' },
    { id: 'enemies', label: 'Enemies', note: 'Bosses and spawn chances (planned)' },
  ];

</script>

<div class="scroll-page">
  <div class="tiles">
    {#each TILES as t (t.id)}
      <a class="tile" href={href(t.id)}>
        <h2>{t.label}</h2>
        <p class="muted">{t.note}</p>
      </a>
    {/each}
  </div>

  <section class="profile">
    <h2>Your {app.mode === 'pve' ? 'PVE' : 'PVP'} character</h2>
    <div class="row">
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
    </div>
    <p class="muted">
      {counts.available} available · {counts.completed} completed · {counts.locked} locked
    </p>
    <div class="row">
      <ConfirmButton label="Reset progress (wipe)" confirmLabel="Click again: wipes all quest progress" onconfirm={() => app.resetProgress()} />
      <ConfirmButton label="Prestige +1" confirmLabel="Click again: prestige and reset quests" onconfirm={() => app.prestigeUp()} />
    </div>
    <p class="muted small">
      Data from tarkov.dev, updated {app.savedAt ? new Date(app.savedAt).toLocaleString() : 'never'}.
      <button class="link" onclick={() => app.load(true)} disabled={app.loading}>{app.loading ? 'Refreshing…' : 'Refresh now'}</button>
    </p>
  </section>
</div>

<style>
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 12px;
  }
  .tile {
    display: block;
    padding: 18px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 6px;
    text-decoration: none;
    color: var(--text);
  }
  .tile:hover {
    border-color: var(--accent);
  }
  .tile p {
    margin: 0;
  }
  .profile {
    margin-top: 24px;
    max-width: 640px;
    padding: 18px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  .row {
    display: flex;
    gap: 16px;
    align-items: center;
    flex-wrap: wrap;
  }
  input[type='number'] {
    width: 70px;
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
