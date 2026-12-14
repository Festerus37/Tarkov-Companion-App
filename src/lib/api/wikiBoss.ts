// Boss write-ups from the Escape from Tarkov Wiki (CC BY-SA 3.0, credited on
// the Enemies page). Loaded when a dossier is opened, cached for a week. Like
// the other wiki loaders we keep plain text only, never the page's HTML.

import { cached } from './cache';
import { httpText } from './http';
import { WIKI_HOST } from './wiki';

const WEEK = 7 * 24 * 3600 * 1000;

export interface WikiBoss {
  url: string;
  /** In-raid photo from the page's infobox. */
  photo?: string;
  intro: string[];
  sections: { title: string; lines: string[] }[];
}

const KEEP = /biograph|behav|strateg|tactic|follower|guard|location|spawn|note|loot|equipment/i;
const clean = (s: string | null | undefined) => (s ?? '').replace(/\[\d*\]/g, '').replace(/\s+/g, ' ').trim();

export async function loadWikiBoss(title: string, force = false): Promise<WikiBoss> {
  const res = await cached<WikiBoss>(`wikiboss3:${title}`, WEEK, () => fetchBoss(title), force);
  return res.value;
}

async function fetchBoss(title: string): Promise<WikiBoss> {
  const url =
    `${WIKI_HOST}/api.php?action=parse&prop=text&format=json&formatversion=2&redirects=1&origin=*` +
    `&page=${encodeURIComponent(title)}`;
  const json = JSON.parse(await httpText(url));
  if (json.error) throw new Error(json.error.info ?? 'wiki page not found');
  const page = json.parse?.title ?? title;
  const doc = new DOMParser().parseFromString(json.parse?.text ?? '', 'text/html');
  const root = doc.querySelector('.mw-parser-output') ?? doc.body;
  const out: WikiBoss = { url: `${WIKI_HOST}/wiki/${encodeURIComponent(page.replace(/ /g, '_'))}`, intro: [], sections: [] };
  const img = root.querySelector('.va-infobox img, aside img');
  const raw = img?.getAttribute('data-src') || img?.getAttribute('src') || '';
  if (/^https:\/\/static\.wikia\.nocookie\.net\//.test(raw)) out.photo = raw.replace(/scale-to-width-down\/\d+/, 'scale-to-width-down/640');
  let cur: { title: string; lines: string[] } | null = null;
  for (const node of Array.from(root.children)) {
    if (node.matches('aside, table, .toc, figure, style, script')) continue;
    // Newer MediaWiki wraps headings in <div class="mw-heading">.
    const el = node.matches('.mw-heading') ? (node.querySelector('h2, h3, h4') ?? node) : node;
    if (/^H[234]$/.test(el.tagName)) {
      const t = clean(el.querySelector('.mw-headline')?.textContent ?? el.textContent);
      cur = el.tagName === 'H2' || !cur ? { title: t, lines: [] } : cur;
      if (el.tagName === 'H2') out.sections.push(cur);
      else cur.lines.push(`▸ ${t}`);
      continue;
    }
    const lines: string[] = [];
    if (el.tagName === 'P' || el.tagName === 'LI') lines.push(clean(el.textContent));
    else if (el.tagName === 'UL' || el.tagName === 'OL') for (const li of Array.from(el.children)) lines.push(`• ${clean(li.textContent)}`);
    const keep = lines.filter((l) => l.length > 1 && !/marked on (the )?map/i.test(l));
    if (!keep.length) continue;
    if (!cur) out.intro.push(...keep);
    else cur.lines.push(...keep);
  }
  out.sections = out.sections.filter((s) => KEEP.test(s.title) && s.lines.length).map((s) => ({ ...s, lines: s.lines.slice(0, 14) }));
  out.intro = out.intro.slice(0, 4);
  return out;
}
