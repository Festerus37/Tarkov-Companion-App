<script lang="ts">
  import Header from './lib/components/Header.svelte';
  import { app } from './lib/stores/app.svelte';
  import { router } from './lib/stores/router.svelte';
  import Home from './pages/Home.svelte';
  import MapsPage from './pages/MapsPage.svelte';
  import QuestsPage from './pages/QuestsPage.svelte';
  import PlannerPage from './pages/PlannerPage.svelte';
  import Placeholder from './pages/Placeholder.svelte';
  import EnemiesPage from './pages/EnemiesPage.svelte';
  import StoryPage from './pages/StoryPage.svelte';
  import SquadPage from './pages/SquadPage.svelte';
  import SettingsPage from './pages/SettingsPage.svelte';
  import { squad } from './lib/stores/squad.svelte';
  import { eft } from './lib/stores/eft.svelte';
  import MiniPage from './pages/MiniPage.svelte';
  import { isMiniWindow } from './lib/mini';

  // The always-on-top mini window only shows objectives; syncing and log
  // reading run once, in the main window.
  const mini = isMiniWindow();
  void app.load();
  if (!mini) {
    squad.start();
    void eft.start();
  }

  // While we have no data at all (e.g. tarkov.dev outage), keep retrying quietly.
  $effect(() => {
    if (app.data || !app.error) return;
    const t = setTimeout(() => app.load(), 120_000);
    return () => clearTimeout(t);
  });
  // Running on old data (offline or bundled snapshot): try for fresh data now and then.
  $effect(() => {
    if (!app.data || !app.stale || app.loading) return;
    const t = setTimeout(() => app.load(true), 600_000);
    return () => clearTimeout(t);
  });

  const section = $derived(router.route.parts[0] ?? '');
</script>

{#if mini}
  <MiniPage />
{:else}
<Header />

<main>
  <!-- If a page crashes, show the error instead of silently doing nothing. -->
  <svelte:boundary>
  {#if !app.data}
    <div class="loading">
      {#if app.error}
        {#if /unavailable|HTTP (422|5\d\d)/i.test(app.error)}
          <p>tarkov.dev's data server is down right now. This is on their side, not yours.</p>
          <p class="muted small">The app retries automatically every 2 minutes. Details: {app.error}</p>
        {:else}
          <p>Couldn't load game data from tarkov.dev: {app.error}</p>
        {/if}
        <button onclick={() => app.load(true)}>Retry now</button>
      {:else}
        <p class="muted">Loading {app.mode === 'pve' ? 'PVE' : 'PVP'} {app.progressMsg || 'data'} from tarkov.dev…</p>
        <p class="muted small">The first load can take up to a minute. After that it's cached on this PC.</p>
      {/if}
    </div>
  {:else if section === 'settings'}
    <SettingsPage />
  {:else if section === 'squad'}
    <SquadPage />
  {:else if section === 'maps'}
    <MapsPage />
  {:else if section === 'quests'}
    <QuestsPage />
  {:else if section === 'planner'}
    <PlannerPage />
  {:else if section === 'loot'}
    <Placeholder title="Loot" note="In-game category tree with known spawn locations. Planned." />
  {:else if section === 'hideout'}
    <Placeholder title="Hideout" note="Per-station upgrade columns with item requirements. Planned." />
  {:else if section === 'enemies'}
    <EnemiesPage />
  {:else if section === 'story'}
    <StoryPage />
  {:else}
    <Home />
  {/if}
  {#snippet failed(error, reset)}
    <div class="loading">
      <p>Something broke on this page: {error instanceof Error ? error.message : String(error)}</p>
      <button onclick={() => { reset(); location.hash = '#/'; }}>Back to home</button>
    </div>
  {/snippet}
  </svelte:boundary>
</main>
{/if}

{#if !mini && app.data && app.stale}
  <div class="toast">tarkov.dev unreachable: showing saved data from {new Date(app.savedAt ?? 0).toLocaleString()}. Retrying every 10 minutes.</div>
{/if}

<style>
  main {
    height: calc(100vh - var(--header-h));
  }
  .loading {
    display: grid;
    place-content: center;
    justify-items: center;
    height: 100%;
  }
  .small {
    font-size: 0.8rem;
  }
  .toast {
    position: fixed;
    bottom: 12px;
    left: 50%;
    translate: -50% 0;
    background: var(--panel-2);
    border: 1px solid var(--warn);
    color: var(--warn);
    padding: 6px 12px;
    border-radius: 6px;
    z-index: 2000;
    font-size: 0.85rem;
  }
</style>
