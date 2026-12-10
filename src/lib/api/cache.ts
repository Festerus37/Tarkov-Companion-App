// Tiny IndexedDB key/value cache. Game data is a few MB, too big for localStorage.
// Works the same in the Tauri webview (WebView2) and in a normal browser during dev.

const DB_NAME = 'tarkov-companion';
const STORE = 'cache';

export interface CacheEntry<T> {
  savedAt: number;
  value: T;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

export async function cacheGet<T>(key: string): Promise<CacheEntry<T> | undefined> {
  try {
    const d = await db();
    return await new Promise((resolve, reject) => {
      const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as CacheEntry<T> | undefined);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined;
  }
}

export async function cacheSet<T>(key: string, value: T): Promise<void> {
  try {
    const d = await db();
    await new Promise<void>((resolve, reject) => {
      const tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ savedAt: Date.now(), value } satisfies CacheEntry<T>, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // A failed cache write only costs a re-download next start.
  }
}

/**
 * Cached fetch: return cached data if younger than maxAgeMs, otherwise fetch.
 * If the fetch fails (offline, API down) fall back to stale cache.
 */
export async function cached<T>(
  key: string,
  maxAgeMs: number,
  fetcher: () => Promise<T>,
  force = false,
): Promise<{ value: T; savedAt: number; stale: boolean }> {
  const hit = await cacheGet<T>(key);
  if (hit && !force && Date.now() - hit.savedAt < maxAgeMs) {
    return { value: hit.value, savedAt: hit.savedAt, stale: false };
  }
  try {
    const value = await fetcher();
    await cacheSet(key, value);
    return { value, savedAt: Date.now(), stale: false };
  } catch (err) {
    if (hit) return { value: hit.value, savedAt: hit.savedAt, stale: true };
    throw err;
  }
}
