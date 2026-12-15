// Raid overlay: the Raid Planner of the current raid in a small always-on-top
// window in the top-left corner, shown and hidden with a global hotkey set in
// Settings. Uses the standard OS hotkey API only (no key injection, nothing read
// from the game). It sits over the game in borderless/windowed mode; exclusive
// fullscreen draws over every other window.
import { inTauri } from './eft/native';
import { readJson } from './stores/persist';

export const OVERLAY = 'overlay';

export function isOverlayWindow(): boolean {
  if (!inTauri) return location.hash.startsWith('#/overlay');
  const meta = (window as unknown as { __TAURI_INTERNALS__?: { metadata?: { currentWindow?: { label?: string } } } }).__TAURI_INTERNALS__;
  return meta?.metadata?.currentWindow?.label === OVERLAY;
}

/** Planner route for the raid in progress (last map the log reader saw). */
export function overlayRoute(): string {
  const map = readJson<string | null>('eft:currentMap', null);
  return map ? `#/planner/${map}` : '#/planner';
}

export async function toggleOverlay() {
  if (!inTauri) return;
  const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
  const w = await WebviewWindow.getByLabel(OVERLAY);
  if (w) {
    if (await w.isVisible()) await w.hide();
    else {
      await w.show();
      await w.setAlwaysOnTop(true);
    }
    return;
  }
  // focus: false keeps the keyboard with the game.
  new WebviewWindow(OVERLAY, {
    url: `index.html${overlayRoute()}`,
    title: 'Tarkov Companion · overlay',
    x: 0,
    y: 0,
    width: 760,
    height: 540,
    minWidth: 420,
    minHeight: 300,
    alwaysOnTop: true,
    decorations: false,
    skipTaskbar: true,
    focus: false,
    resizable: true,
  });
}

let current = '';
/** (Re)register the hotkey; '' turns it off. Returns an error text if the OS refused. */
export async function setOverlayHotkey(accel: string): Promise<string | null> {
  if (!inTauri) return null;
  const gs = await import('@tauri-apps/plugin-global-shortcut');
  try {
    if (current) await gs.unregister(current);
  } catch {
    /* already gone */
  }
  current = '';
  if (!accel) return null;
  try {
    await gs.register(accel, (e) => {
      if (e.state === 'Pressed') void toggleOverlay();
    });
    current = accel;
    return null;
  } catch (err) {
    return String(err);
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
