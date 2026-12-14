// Quest facts from the EFT wiki for every quest at once: loyalty level, maps
// and the objective list. Tomas checked these against tarkov.market and found
// the wiki more reliable than tarkov.dev for them, so where both exist the app
// shows the wiki's (XP and everything else stays tarkov.dev).
//
// One batched request per 50 quests (about 11 for all of them), cached for a
// week. If the wiki can't be reached the app just uses tarkov.dev's values.

import { cached } from './cache';
import { httpText } from './http';
import type { Task } from './types';
import { WIKI_HOST, wikiTitle } from './wiki';

const WEEK = 7 * 24 * 3600 * 1000;

export interface WikiFacts {
  /** Loyalty level of the quest giver needed to get the quest. */
  loyalty?: number;
  /** Map names as the wiki writes them ("Customs", "The Lab"…). */
  maps: string[];
  objectives: string[];
}

/** Wiki facts by wiki page title. */
export type WikiIndex = Record<string, WikiFacts>;

export async function loadWikiIndex(tasks: Task[], force = false): Promise<WikiIndex> {
  const titles = [...new Set(tasks.map((t) => wikiTitle(t.wikiLink)).filter((t): t is string => !!t))].sort();
  const res = await cached<WikiIndex>(`wikiidx1:${titles.length}`, WEEK, () => fetchIndex(titles), force);
  return res.value;
}

async function fetchIndex(titles: string[]): Promise<WikiIndex> {
  const out: WikiIndex = {};
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const url =
      `${WIKI_HOST}/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2&redirects=1&origin=*` +
      `&titles=${encodeURIComponent(batch.join('|'))}`;
    const q = JSON.parse(await httpText(url)).query ?? {};
    // Requested title -> final page title, through normalisation and redirects.
    const alias = new Map<string, string>();
    for (const n of q.normalized ?? []) alias.set(n.to, n.from);
    for (const r of q.redirects ?? []) alias.set(r.to, alias.get(r.from) ?? r.from);
    for (const p of q.pages ?? []) {
      const text: string | undefined = p.revisions?.[0]?.slots?.main?.content;
      if (!text) continue;
      const facts = parseWikitext(text);
      let key: string | undefined = p.title;
      const seen = new Set<string>();
      while (key && !seen.has(key)) {
        seen.add(key);
        out[key] = facts;
        key = alias.get(key);
      }
    }
  }
  if (!Object.keys(out).length) throw new Error('wiki returned no quest pages');
  return out;
}

const field = (wt: string, name: string) => new RegExp(`\\|\\s*${name}\\s*=([^\\n]*)`, 'i').exec(wt)?.[1]?.trim() ?? '';
const section = (wt: string, name: string) =>
  new RegExp(`==\\s*${name}\\s*==([\\s\\S]*?)(?=\\n==[^=]|$)`, 'i').exec(wt)?.[1] ?? '';

/** Wiki markup to plain text: [[a|b]] -> b, '''x''' -> x, drop templates and tags. */
export function plain(s: string): string {
  return s
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:\/\/\S+\s([^\]]*)\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseWikitext(wt: string): WikiFacts {
  const ll = parseInt(field(wt, 'LL requirement'), 10);
  const maps = [...field(wt, 'location').matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].trim());
  const objectives = section(wt, 'Objectives')
    .split('\n')
    .filter((l) => /^\*(?!\*)/.test(l))
    .map((l) => plain(l.replace(/^\*\s*/, '')))
    .filter(Boolean);
  return { loyalty: Number.isNaN(ll) ? undefined : ll, maps, objectives };
}

/** Loose map-name match: "The Lab" = "Labs", "Night Factory" = "Factory". */
export function normMapName(s: string): string {
  return s
    .toLowerCase()
    .replace(/ 21\+$| \(dark\)$| tutorial$/, '')
    .replace(/^night /, '')
    .replace(/^the /, '')
    .replace(/\b(the )?lab(s|oratory)?\b/, 'lab')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
