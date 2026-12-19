<script lang="ts">
  import { t as _ } from './lib/i18n/index.svelte';
  import Header from './lib/components/Header.svelte';
  import { app } from './lib/stores/app.svelte';
  import { router } from './lib/stores/router.svelte';
  import Home from './pages/Home.svelte';
  import MapsPage from './pages/MapsPage.svelte';
  import QuestsPage from './pages/QuestsPage.svelte';
  import PlannerPage from './pages/PlannerPage.svelte';
  import EnemiesPage from './pages/EnemiesPage.svelte';
  import StoryPage from './pages/StoryPage.svelte';
  import SquadPage from './pages/SquadPage.svelte';
  import SettingsPage from './pages/SettingsPage.svelte';
  import LootPage from './pages/LootPage.svelte';
  import HideoutPage from './pages/HideoutPage.svelte';
  import CirclePage from './pages/CirclePage.svelte';
  import { squad } from './lib/stores/squad.svelte';
  import { eft } from './lib/stores/eft.svelte';
  import MiniPage from './pages/MiniPage.svelte';
  import { isMiniWindow } from './lib/mini';
  import { isCartWindow, isOverlayWindow, rememberGeometry, setOverlayHotkey } from './lib/overlay';
  import CartWindow from './pages/CartWindow.svelte';
  import OverlayPage from './pages/OverlayPage.svelte';
  import { settings } from './lib/stores/settings.svelte';
  import Onboarding from './lib/components/Onboarding.svelte';
  import Tour from './lib/tour/Tour.svelte';
  import { readJson, writeJson } from './lib/stores/persist';
  import ShotKeyPrompt from './lib/components/ShotKeyPrompt.svelte';
  import { updater } from './lib/stores/updater.svelte';
  import { i18n } from './lib/i18n/index.svelte';
  import StatsCapture from './lib/stats/StatsCapture.svelte';
  import { stats } from './lib/stats/stats.svelte';
  import { tour } from './lib/tour/tourState.svelte';
  import { inTauri } from './lib/eft/native';

  // The always-on-top mini window only shows objectives; syncing and log
  // reading run once, in the main window.
  // The raid overlay (hotkey, top-left planner) is a second window too: it only
  // pulls the squad for pins and follows the raid map the main window writes.
  const overlay = isOverlayWindow();
  const cartWin = isCartWindow();
  const mini = isMiniWindow() || overlay || cartWin;
  void app.load();
  if (!mini) {
    squad.start();
    void eft.start();
    void updater.start();
    if (settings.s.overlayKey) void setOverlayHotkey(settings.s.overlayKey);
    // the raid cart window asks us to open an item page
    if (inTauri) void import('@tauri-apps/api/event').then(({ listen }) => listen<string>('open-route', (e) => (location.hash = e.payload)));
  } else {
    // raid windows (hotkey): planner + cart need squad pins/carts; all remember where they were put
    if (overlay || cartWin) squad.start();
    void rememberGeometry();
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
  let onboarded = $state(mini || readJson('onboarded', false));
  document.documentElement.lang = i18n.lang;
  // After the tutorial (also if the app was closed halfway: it starts again,
  // there is no skipping): screenshot-key prompt, then the weekly stats one.
  let tourResumed = false;
  $effect(() => {
    if (mini || tourResumed || !onboarded || !app.data || tour.active || readJson('tourDone', false)) return;
    tourResumed = true;
    setTimeout(() => tour.start(), 800);
  });
  let shotKey = $state<'ask' | 'later' | 'ok'>(readJson('shotKeyOk', false) ? 'ok' : 'ask');
  const tourOver = $derived(onboarded && !tour.active && !!app.data && readJson('tourDone', false));
  const shotKeyOpen = $derived(!mini && shotKey === 'ask' && tourOver);
  function shotKeyDone() {
    writeJson('shotKeyOk', true);
    shotKey = 'ok';
  }
  // Weekly stats reminder: checked on start and again on every PVE/PVP switch (stats are per mode),
  // never on top of the intro, tour or key prompt.
  let statsChecked = '';
  $effect(() => {
    const mode = app.mode;
    if (mini || statsChecked === mode || !inTauri || shotKey !== 'ok' || !tourOver) return;
    statsChecked = mode;
    if (stats.due) setTimeout(() => !tour.active && app.mode === mode && (stats.open = true), 600);
  });
</script>

{#if overlay}
  <OverlayPage />
{:else if cartWin}
  <CartWindow />
{:else if mini}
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
          <p>{_('tarkov.dev\'s data server is down right now. This is on their side, not yours.')}</p>
          <p class="muted small">{_('The app retries automatically every 2 minutes. Details:')} {app.error}</p>
        {:else}
          <p>{_('Couldn\'t load game data from tarkov.dev:')} {app.error}</p>
        {/if}
        <button onclick={() => app.load(true)}>{_('Retry now')}</button>
      {:else}
        <p class="muted">{_('Loading')} {app.mode === 'pve' ? 'PVE' : 'PVP'} {app.progressMsg || 'data'} {_('from tarkov.dev…')}</p>
        <p class="muted small">{_('The first load can take up to a minute. After that it\'s cached on this PC.')}</p>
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
    <LootPage />
  {:else if section === 'hideout' && router.route.parts[1] === 'circle'}
    <CirclePage />
  {:else if section === 'hideout'}
    <HideoutPage />
  {:else if section === 'enemies'}
    <EnemiesPage />
  {:else if section === 'story'}
    <StoryPage />
  {:else}
    <Home />
  {/if}
  {#snippet failed(error, reset)}
    <div class="loading">
      <p>{_('Something broke on this page:')} {error instanceof Error ? error.message : String(error)}</p>
      <button onclick={() => { reset(); location.hash = '#/'; }}>{_('Back to home')}</button>
    </div>
  {/snippet}
  </svelte:boundary>
</main>
{/if}

{#if !onboarded}
  <Onboarding ondone={() => (onboarded = true)} />
{/if}
<Tour />
{#if !mini && !updater.dismissed && (updater.phase === 'ready' || updater.phase === 'installing')}
  <div class="update">
    {#if updater.phase === 'installing'}
      <span>{_('Updating to')} {updater.version}…</span>
    {:else}
      <span>{_('New version')} <b>{updater.version}</b></span>
      <button class="primary" onclick={() => updater.install()}>{_('Update and restart')}</button>
      <button onclick={() => (updater.dismissed = true)}>{_('Later')}</button>
    {/if}
  </div>
{/if}
{#if shotKeyOpen}<ShotKeyPrompt ondone={shotKeyDone} onlater={() => (shotKey = 'later')} />{/if}
{#if stats.open && !mini}<StatsCapture />{/if}

{#if !mini && app.data && app.stale}
  <div class="toast">{_('tarkov.dev unreachable: showing saved data from')} {new Date(app.savedAt ?? 0).toLocaleString()}{_('. Retrying every 10 minutes.')}</div>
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
  .update {
    position: fixed;
    right: 16px;
    bottom: 16px;
    z-index: 3500;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    background: var(--panel);
    border: 1px solid var(--accent);
    border-radius: 8px;
    box-shadow: 0 8px 30px #000a;
  }
  .update b {
    color: var(--accent);
  }
</style>
