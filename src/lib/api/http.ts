// Network access. Inside the desktop app requests go through Rust
// (src-tauri/src/lib.rs, `http_request`), which avoids the webview's CORS/CSP
// limits. In a plain browser (npm run dev) we fall back to fetch().

import { invoke } from '@tauri-apps/api/core';

const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** GET when body is undefined, POST JSON otherwise. Resolves to the response text. */
export async function httpText(url: string, body?: string): Promise<string> {
  if (inTauri) {
    try {
      return await invoke<string>('http_request', { url, body: body ?? null });
    } catch (e) {
      throw new Error(typeof e === 'string' ? e : e instanceof Error ? e.message : String(e));
    }
  }
  const res = await fetch(url, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body,
  });
  if (!res.ok) throw new Error(`${new URL(url).host} returned HTTP ${res.status}`);
  return await res.text();
}
