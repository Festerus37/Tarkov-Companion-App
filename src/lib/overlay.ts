// Raid overlay: the Raid Planner of the current raid in a small always-on-top
// window in the top-left corner, shown and hidden with a global hotkey set in
// Settings. Uses the standard OS hotkey API only (no key injection, nothing read
// from the game). It sits over the game in borderless/windowed mode; exclusive
// fullscreen draws over every other window.
import { inTauri } from './eft/native';
import { readJson, writeJson } from './stores/persist';
import { squad } from './stores/squad.svelte';

export const OVERLAY = 'overlay';
export const CART_WIN = 'ocart';
const MINI = 'mini';

function windowLabel(): string | undefined {
  const meta = (window as unknown as { __TAURI_INTERNALS__?: { metadata?: { currentWindow?: { label?: string } } } }).__TAURI_INTERNALS__;
  return meta?.metadata?.currentWindow?.label;
}
export function isOverlayWindow(): boolean {
  if (!inTauri) return location.hash.startsWith('#/overlay');
  return windowLabel() === OVERLAY;
}
export function isCartWindow(): boolean {
  if (!inTauri) return location.hash.startsWith('#/ocart');
  return windowLabel() === CART_WIN;
}

/** Planner route for the raid in progress (last map the log reader saw). */
export function overlayRoute(): string {
  const map = readJson<string | null>('eft:currentMap', null)?.replace(/^ground-zero-(21|tutorial)$/, 'ground-zero');
  return map ? `#/planner/${map}` : '#/planner';
}

interface Geo {
  x: number;
  y: number;
  w: number;
  h: number;
}
const DEFAULT_GEO: Record<string, Geo> = {
  [OVERLAY]: { x: 0, y: 0, w: 760, h: 540 },
  [MINI]: { x: 0, y: 560, w: 320, h: 420 },
  [CART_WIN]: { x: 780, y: 0, w: 320, h: 420 },
};
const geoKey = (label: string) => `win:${label}`;

/** In a raid window: remember where the player puts it (logical px). */
export async function rememberGeometry() {
  if (!inTauri) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const w = getCurrentWindow();
  let t: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const f = await w.scaleFactor();
      const p = await w.outerPosition();
      const s = await w.innerSize();
      writeJson(geoKey(w.label), { x: Math.round(p.x / f), y: Math.round(p.y / f), w: Math.round(s.width / f), h: Math.round(s.height / f) });
    }, 400);
  };
  await w.onMoved(save);
  await w.onResized(save);
}

/** Raid windows the hotkey brings up: planner always, tracked quests and cart when they have something. */
function wanted(): string[] {
  const progress = readJson<{ tracked?: string[] }>(`progress:${readJson('mode', 'pve')}`, {});
  const mine = readJson<unknown[]>('cart', []).length > 0;
  const mates = squad.others.some((m) => m.data?.cart?.length);
  return [OVERLAY, ...(progress.tracked?.length ? [MINI] : []), ...(mine || mates ? [CART_WIN] : [])];
}

const TITLES: Record<string, string> = { [OVERLAY]: 'Tarkov Companion · planner', [MINI]: 'Tarkov Companion · quests', [CART_WIN]: 'Tarkov Companion · cart' };

/** Hotkey: hide every raid window if the planner is up, else bring them all up where they were left. */
export async function toggleOverlay() {
  if (!inTauri) return;
  const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
  const all = [OVERLAY, MINI, CART_WIN];
  const planner = await WebviewWindow.getByLabel(OVERLAY);
  if (planner && (await planner.isVisible())) {
    writeJson('overlay:open', false);
    for (const l of all) await (await WebviewWindow.getByLabel(l))?.hide();
    return;
  }
  writeJson('overlay:open', true);
  for (const label of wanted()) {
    const w = await WebviewWindow.getByLabel(label);
    if (w) {
      await w.show();
      await w.setAlwaysOnTop(true);
      continue;
    }
    const g = readJson<Geo>(geoKey(label), DEFAULT_GEO[label]);
    // focus: false keeps the keyboard with the game.
    new WebviewWindow(label, {
      url: label === OVERLAY ? `index.html${overlayRoute()}` : 'index.html',
      title: TITLES[label],
      x: g.x,
      y: g.y,
      width: g.w,
      height: g.h,
      minWidth: 240,
      minHeight: 200,
      alwaysOnTop: true,
      decorations: false,
      skipTaskbar: true,
      focus: false,
      resizable: true,
    });
  }
}

let current = '';
/** Why the saved hotkey couldn't be registered at start (shown in Settings). */
export const hotkeyState = { error: '' };
/** (Re)register the hotkey; '' turns it off. Returns an error text if the OS refused. */
export async function setOverlayHotkey(accel: string): Promise<string | null> {
  if (!inTauri) return null;
  const gs = await import('@tauri-apps/plugin-global-shortcut');
  try {
    // only one overlay key at a time: drop anything this app registered before
    await gs.unregisterAll();
  } catch {
    /* nothing registered */
  }
  current = '';
  hotkeyState.error = '';
  if (!accel) return null;
  try {
    await gs.register(accel, (e) => {
      if (e.state === 'Pressed') void toggleOverlay();
    });
    current = accel;
    return null;
  } catch (err) {
    hotkeyState.error = String(err);
    return hotkeyState.error;
  }
}

/** KeyboardEvent -> accelerator like "Ctrl+Shift+F8"; null for a lone modifier. */
export function accelFromEvent(e: KeyboardEvent): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
  return [...mods, e.code].join('+');
}

/** Human label: "KeyO" -> "O", "Digit5" -> "5", "Numpad5" -> "Num 5". */
export function accelLabel(a: string): string {
  return a
    .split('+')
    .map((p) => p.replace(/^Key([A-Z])$/, '$1').replace(/^Digit(\d)$/, '$1').replace(/^Numpad/, 'Num '))
    .join(' + ');
}
