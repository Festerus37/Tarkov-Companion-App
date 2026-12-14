// Which loot containers can hold an item, from the item's EFT wiki page
// (CC BY-SA). The wiki lists them as links in a "Location" style section; we
// keep only links that match a container name tarkov.dev knows.
import { cached } from './cache';
import { httpText } from './http';
import { WIKI_HOST } from './wiki';

const WEEK = 7 * 24 * 3600_000;
const LOCATION = /location|spawn|where to find|found in|loot/i;

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[_\s]+/g, ' ')
    .replace(/[^a-z0-9 ]/g, '')
    .trim();
const singular = (s: string) => s.replace(/(es|s)$/, '');

export interface WikiItemSpawns {
  /** Container names as tarkov.dev spells them. */
  containers: string[];
  url: string;
}

export async function loadItemSpawns(title: string, containerNames: string[]): Promise<WikiItemSpawns> {
  const res = await cached<{ links: string[]; url: string }>(`wikiitem1:${title}`, WEEK, () => fetchLinks(title));
  const known = new Map<string, string>();
  for (const n of containerNames) {
    known.set(norm(n), n);
    known.set(singular(norm(n)), n);
  }
  const out = new Set<string>();
  for (const l of res.value.links) {
    const n = norm(l);
    const hit = known.get(n) ?? known.get(singular(n));
    if (hit) out.add(hit);
  }
  return { containers: [...out].sort(), url: res.value.url };
}

async function fetchLinks(title: string): Promise<{ links: string[]; url: string }> {
  const url =
    `${WIKI_HOST}/api.php?action=parse&prop=wikitext&format=json&formatversion=2&redirects=1&origin=*` +
    `&page=${encodeURIComponent(title)}`;
  const json = JSON.parse(await httpText(url));
  if (json.error) throw new Error(json.error.info ?? 'wiki page not found');
  const page: string = json.parse?.title ?? title;
  return { links: locationLinks(json.parse?.wikitext ?? ''), url: `${WIKI_HOST}/wiki/${encodeURIComponent(page.replace(/ /g, '_'))}` };
}

/** Link targets and texts inside location-like sections. */
export function locationLinks(text: string): string[] {
  // [pre, '==', title, body, '==', title, body, ...]
  const parts = text.split(/^(=+)\s*(.*?)\s*\1\s*$/m);
  const out: string[] = [];
  let inside = 0; // heading level of the location section we're in, 0 = none
  for (let i = 1; i + 2 <= parts.length; i += 3) {
    const level = parts[i].length;
    const title = parts[i + 1] ?? '';
    const body = parts[i + 2] ?? '';
    if (inside && level <= inside) inside = 0;
    if (!inside && LOCATION.test(title)) inside = level;
    if (!inside) continue;
    for (const m of body.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g)) {
      out.push(m[1]);
      if (m[2]) out.push(m[2]);
    }
  }
  return out;
}
