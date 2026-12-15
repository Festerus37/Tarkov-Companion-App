<script lang="ts">
  // Raid overlay window: a thin drag bar plus the Raid Planner of the raid in
  // progress. Follows the map the log reader (main window) sees.
  import { t as _ } from '../lib/i18n/index.svelte';
  import PlannerPage from './PlannerPage.svelte';
  import { overlayRoute } from '../lib/overlay';
  import { app } from '../lib/stores/app.svelte';
  import { eft } from '../lib/stores/eft.svelte';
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
  // Follow the raid: a new map (PMC or Scav) or a new ping of mine opens the planner there.
  let lastMap = eft.currentMap;
  let lastPin = eft.myPin?.at ?? 0;
  $effect(() => {
    const map = eft.currentMap;
    const pin = eft.myPin;
    const target = pin && pin.at !== lastPin ? pin.map : map !== lastMap ? map : undefined;
    lastMap = map;
    lastPin = pin?.at ?? 0;
    if (target === undefined) return;
    const want = target ? `#/planner/${target}` : '#/planner';
    if (!location.hash.startsWith(want)) location.hash = want;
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
