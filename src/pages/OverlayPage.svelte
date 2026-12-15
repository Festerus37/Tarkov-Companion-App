<script lang="ts">
  // Raid overlay window: a thin drag bar plus the Raid Planner of the raid in
  // progress. Follows the map the log reader (main window) sees.
  import { t as _ } from '../lib/i18n/index.svelte';
  import PlannerPage from './PlannerPage.svelte';
  import { overlayRoute } from '../lib/overlay';
  import { app } from '../lib/stores/app.svelte';
  import { readJson, writeJson } from '../lib/stores/persist';

  document.documentElement.style.setProperty('--header-h', '24px');
  document.documentElement.classList.add('overlay-win');
  // Map first: the side panel can be folded away entirely.
  let panel = $state(readJson('overlay:panel', true));
  $effect(() => {
    writeJson('overlay:panel', panel);
    document.documentElement.classList.toggle('overlay-nopanel', !panel);
  });
  if (!location.hash.startsWith('#/planner')) location.hash = overlayRoute();
  addEventListener('storage', (e) => {
    if (e.key === 'eft:currentMap') location.hash = overlayRoute();
  });

  async function hide() {
    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    await getCurrentWebviewWindow().hide();
  }
</script>

<div class="bar" data-tauri-drag-region>
  <span data-tauri-drag-region>{_('Raid overlay')}</span>
  <span class="btns">
    <button onclick={() => (panel = !panel)} title={panel ? _('Hide panel') : _('Show panel')}>{panel ? '▸' : '◂'}</button>
    <button onclick={hide} title={_('Hide')}>✕</button>
  </span>
</div>
<div class="body">
  {#if app.data}<PlannerPage />{:else}<p class="muted">{_('Loading…')}</p>{/if}
</div>

<style>
  .bar {
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 4px 0 10px;
    background: #121314;
    border-bottom: 1px solid var(--line);
    font-size: 0.7rem;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: var(--muted);
    user-select: none;
  }
  .bar button {
    border: none;
    background: none;
    padding: 0 6px;
    color: var(--muted);
  }
  .body {
    height: calc(100vh - 24px);
  }
</style>
