<script lang="ts">
  // Raid overlay window: a thin drag bar plus the Raid Planner of the raid in
  // progress. Follows the map the log reader (main window) sees.
  import { t as _ } from '../lib/i18n/index.svelte';
  import PlannerPage from './PlannerPage.svelte';
  import { overlayRoute } from '../lib/overlay';
  import { app } from '../lib/stores/app.svelte';
  import { eft, visibleMap } from '../lib/stores/eft.svelte';
  import { squad } from '../lib/stores/squad.svelte';
  import { readJson, writeJson } from '../lib/stores/persist';

  document.documentElement.style.setProperty('--header-h', '24px');
  document.documentElement.classList.add('overlay-win');
  // Map first: the side panel can be folded away entirely.
  let panel = $state(readJson('overlay:panel', true));
  $effect(() => {
    writeJson('overlay:panel', panel);
    document.documentElement.classList.toggle('overlay-nopanel', !panel);
  });
  // Which map the overlay shows (Tomas 2026-12-15):
  //  - outside a raid it mirrors the main planner (map and options);
  //  - in a raid it's free: browse other maps while the main planner tracks the raid;
  //  - my ping or a squadmate's ping jumps it to that map (the main planner only follows mine).
  const go = (h: string) => {
    if (h && location.hash !== h) location.hash = h;
  };
  const toMap = (map: string | null) => {
    map = visibleMap(map);
    if (!map || location.hash.startsWith(`#/planner/${map}`)) return;
    // keep a multi-map plan when the new map is one of its legs (e.g. after a transit)
    const qs = new URLSearchParams(location.hash.split('?')[1] ?? '');
    const keep = new URLSearchParams();
    const chain = (qs.get('chain') ?? '').split(',');
    if (chain.includes(map)) {
      for (const k of ['chain', 'skip', 'cart', 'alts', 'btr', 'sq']) if (qs.get(k)) keep.set(k, qs.get(k)!);
      // a chain can visit a map twice: take the next visit after the current leg
      const cur = Number(qs.get('leg')) || 0;
      const next = chain.findIndex((c, j) => c === map && j > cur);
      const j = next >= 0 ? next : chain.indexOf(map);
      if (j > 0) keep.set('leg', String(j));
    }
    const rest = keep.toString();
    location.hash = `#/planner/${map}${rest ? `?${rest}` : ''}`;
  };
  const mainHash = () => readJson<string>('planner:mainHash', '');
  if (!location.hash.startsWith('#/planner')) location.hash = eft.currentMap ? overlayRoute() : mainHash() || overlayRoute();

  let lastMain = mainHash();
  const started = Date.now();
  let lastMap = eft.currentMap;
  let lastPin = eft.myPin?.at ?? 0;
  let lastMate = started;

  // main planner changes, mirrored while not in a raid
  const t = setInterval(() => {
    const h = mainHash();
    if (h === lastMain) return;
    lastMain = h;
    if (!eft.currentMap) go(h);
  }, 1000);
  $effect(() => () => clearInterval(t));

  // raid start: open the raid's map; raid end: back to mirroring the main planner
  $effect(() => {
    const map = eft.currentMap;
    if (map === lastMap) return;
    lastMap = map;
    if (map) toMap(map);
    else go(mainHash());
  });
  // my ping
  $effect(() => {
    const pin = eft.myPin;
    if (!pin || pin.at === lastPin) return;
    lastPin = pin.at;
    toMap(pin.map);
  });
  // a squadmate's ping (newer than when this window opened)
  $effect(() => {
    let newest: { map: string; at: number } | null = null;
    for (const m of squad.others) {
      const p = m.data?.pin;
      if (p && p.at > lastMate && (!newest || p.at > newest.at)) newest = p;
    }
    if (!newest) return;
    lastMate = newest.at;
    toMap(newest.map);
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
