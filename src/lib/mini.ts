// The always-on-top mini window (label "mini"): tracked objectives for the raid,
// for a second monitor. Opened from the Raid Planner.
import { inTauri } from './eft/native';

export function isMiniWindow(): boolean {
  if (location.hash.startsWith('#/mini')) return true;
  if (!inTauri) return false;
  const meta = (window as unknown as { __TAURI_INTERNALS__?: { metadata?: { currentWindow?: { label?: string } } } }).__TAURI_INTERNALS__;
  return meta?.metadata?.currentWindow?.label === 'mini';
}

export async function openMiniWindow() {
  if (!inTauri) {
    window.open('#/mini', 'mini', 'width=360,height=560');
    return;
  }
  const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
  const existing = await WebviewWindow.getByLabel('mini');
  if (existing) {
    await existing.setFocus();
    return;
  }
  new WebviewWindow('mini', {
    url: 'index.html',
    title: 'Tarkov Companion · raid',
    width: 360,
    height: 560,
    minWidth: 260,
    minHeight: 240,
    alwaysOnTop: true,
    decorations: false,
    resizable: true,
  });
}
