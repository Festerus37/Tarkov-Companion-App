// Downloads a tarkov.dev data snapshot (PVE + PVP + map config) into
// public/snapshot/, which gets bundled into the installer. The app falls back
// to it when tarkov.dev is unreachable and there is no local cache yet.
//
// Run: node --experimental-strip-types scripts/fetch-snapshot.ts
// Exits 1 if nothing could be fetched; CI treats that as "keep the old snapshot".

import { mkdir, writeFile } from 'node:fs/promises';
import { fetchMaps, fetchTasks, MAP_CONFIG_URL, type HttpText } from '../src/lib/api/fetchers.ts';
import type { GameMode } from '../src/lib/api/types.ts';

const OUT = new URL('../public/snapshot/', import.meta.url);

const http: HttpText = async (url, body) => {
  const res = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.timeout(90_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${new URL(url).host} returned HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text;
};

await mkdir(OUT, { recursive: true });
let ok = 0;

for (const mode of ['pve', 'regular'] as GameMode[]) {
  try {
    const maps = await fetchMaps(http, mode);
    const tasks = await fetchTasks(http, mode);
    if (!maps.length || !tasks.length) throw new Error('empty response');
    await writeFile(new URL(`${mode}.json`, OUT), JSON.stringify({ generatedAt: Date.now(), mode, maps, tasks }));
    console.log(`${mode}: ${maps.length} maps, ${tasks.length} tasks`);
    ok++;
  } catch (e) {
    console.error(`${mode}: FAILED, ${e instanceof Error ? e.message : e}`);
  }
}

try {
  await writeFile(new URL('mapconfig.json', OUT), await http(MAP_CONFIG_URL));
  console.log('mapconfig: ok');
} catch (e) {
  console.error(`mapconfig: FAILED, ${e instanceof Error ? e.message : e}`);
}

if (ok === 0) process.exit(1);
