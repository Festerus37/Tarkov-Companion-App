// Quest text and pictures from the Escape from Tarkov Wiki (fandom), which is
// CC BY-SA 3.0: the quest page credits it. Loaded per quest when its page is
// opened and cached for a week, so nothing is bundled into the app.
//
// We only keep plain text and image URLs from the wiki's HTML, never the HTML
// itself, so nothing from the page can run in the app.

import { cached } from './cache';
import { httpText } from './http';

export const WIKI_HOST = 'https://escapefromtarkov.fandom.com';
const IMG_HOST = 'https://static.wikia.nocookie.net/';
const WEEK = 7 * 24 * 3600 * 1000;

export interface WikiImage {
  thumb: string;
  full: string;
  caption: string;
  /** Shown after this many of the section's lines (keeps pictures under their sub-heading). */
  at?: number;
}

export interface WikiSection {
  title: string;
  /** Paragraphs and list items; list items start with "• " (nested: "  ◦ "). */
  lines: string[];
  images: WikiImage[];
}

export interface WikiQuest {
  title: string;
  url: string;
  banner?: WikiImage;
  startQuote?: string;
  /** Said when you hand the quest in. */
  finishQuote?: string;
  /** Other lines from the Dialogue section (failure etc). */
  otherQuotes: string[];
  /** Loyalty level from the wiki's infobox. */
  loyalty?: number;
  /** Objectives as the wiki lists them (for spotting differences). */
  objectives: string[];
  /** Guide, Notes, Trivia… everything after Rewards. */
  sections: WikiSection[];
}

/** Wiki page title from tarkov.dev's wikiLink. */
export function wikiTitle(wikiLink: string | null | undefined): string | null {
  const m = /\/wiki\/([^?#]+)/.exec(wikiLink ?? '');
  return m ? decodeURIComponent(m[1]).replace(/_/g, ' ') : null;
}

export async function loadWikiQuest(title: string, force = false): Promise<WikiQuest> {
  const res = await cached<WikiQuest>(`wiki2:${title}`, WEEK, () => fetchWikiQuest(title), force);
  return res.value;
}

async function fetchWikiQuest(title: string): Promise<WikiQuest> {
  const url =
    `${WIKI_HOST}/api.php?action=parse&prop=text&format=json&formatversion=2&redirects=1&origin=*` +
    `&page=${encodeURIComponent(title)}`;
  const json = JSON.parse(await httpText(url));
  if (json.error) throw new Error(json.error.info ?? 'wiki page not found');
  return parseQuestHtml(json.parse?.title ?? title, json.parse?.text ?? '');
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** A wiki image URL, or undefined if it isn't from the wiki's image host. */
export function imageUrls(img: HTMLImageElement): { thumb: string; full: string } | undefined {
  const link = img.closest('a')?.getAttribute('href') ?? '';
  const src = img.getAttribute('data-src') || img.getAttribute('src') || '';
  const full = link.startsWith(IMG_HOST) ? link : src.startsWith(IMG_HOST) ? src : '';
  if (!full) return undefined;
  // .../revision/latest?cb=1  ->  .../revision/latest/scale-to-width-down/480?cb=1
  const base = full.replace(/\/scale-to-width-down\/\d+/, '');
  const thumb = base.replace(/\/revision\/latest(?=[?/]|$)/, '/revision/latest/scale-to-width-down/480');
  return { thumb, full: base };
}

function images(el: Element): WikiImage[] {
  const out: WikiImage[] = [];
  for (const img of el.querySelectorAll('img')) {
    const u = imageUrls(img);
    // Item icons (keys, markers…) are already shown with the objectives.
    if (!u || /_icon\.(png|jpe?g|webp|gif)/i.test(u.full)) continue;
    const box = img.closest('.gallerybox') ?? img.closest('figure, .thumb');
    const caption = clean(
      box?.querySelector('.gallerytext, figcaption, .thumbcaption')?.textContent ?? img.getAttribute('alt'),
    );
    if (!out.some((o) => o.full === u.full)) out.push({ ...u, caption });
  }
  return out;
}

function listLines(list: Element, depth = 0): string[] {
  const out: string[] = [];
  for (const li of list.children) {
    if (li.tagName !== 'LI') continue;
    const copy = li.cloneNode(true) as Element;
    copy.querySelectorAll('ul, ol, .gallery').forEach((n) => n.remove());
    const text = clean(copy.textContent);
    if (text) out.push(`${depth ? '  ◦ ' : '• '}${text}`);
    for (const sub of li.querySelectorAll(':scope > ul, :scope > ol')) out.push(...listLines(sub, depth + 1));
  }
  return out;
}

export function parseQuestHtml(title: string, html: string): WikiQuest {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.querySelector('.mw-parser-output') ?? doc.body;
  root.querySelectorAll('.mw-editsection, style, script, .toc, .navbox, sup.reference').forEach((n) => n.remove());

  const q: WikiQuest = {
    title,
    url: `${WIKI_HOST}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    otherQuotes: [],
    objectives: [],
    sections: [],
  };

  const infobox = root.querySelector('.va-infobox');
  if (infobox) {
    q.banner = images(infobox)[0];
    for (const label of infobox.querySelectorAll('.va-infobox-label')) {
      if (/loyalty/i.test(label.textContent ?? '')) {
        const v = parseInt(clean(label.parentElement?.querySelector('.va-infobox-content')?.textContent), 10);
        if (!Number.isNaN(v)) q.loyalty = v;
      }
    }
    infobox.remove();
  }

  let current = '';
  let section: WikiSection | null = null;
  for (const el of [...root.children]) {
    if (el.tagName === 'H2') {
      current = clean(el.textContent).toLowerCase();
      section = null;
      if (!['dialogue', 'objectives', 'rewards'].includes(current)) {
        section = { title: clean(el.textContent), lines: [], images: [] };
        q.sections.push(section);
      }
      continue;
    }
    if (!current) continue; // intro line before the first heading
    const quotes = [...el.querySelectorAll('.custom-quote__text')].map((n) => clean(n.textContent)).filter(Boolean);
    if (el.matches('.custom-quote-wrapper') || quotes.length) {
      if (current === 'dialogue') {
        if (!q.startQuote) q.startQuote = quotes.shift();
        q.otherQuotes.push(...quotes);
      } else if (current === 'rewards') {
        q.finishQuote ??= quotes[0];
      } else if (section) {
        section.lines.push(...quotes.map((t) => `“${t}”`));
      }
      continue;
    }
    if (current === 'objectives') {
      if (el.tagName === 'UL' || el.tagName === 'OL') q.objectives.push(...listLines(el).filter((l) => l.startsWith('•')).map((l) => l.slice(2)));
      continue;
    }
    if (!section) continue;
    const at = section.lines.length;
    section.images.push(...images(el).filter((i) => !section!.images.some((s) => s.full === i.full)).map((i) => ({ ...i, at })));
    if (/^H[3-6]$/.test(el.tagName)) {
      const t = clean(el.textContent);
      if (t) section.lines.push(`### ${t}`);
    } else if (el.tagName === 'UL' || el.tagName === 'OL') section.lines.push(...listLines(el));
    else if (el.tagName === 'P' || el.tagName === 'DL' || el.tagName === 'BLOCKQUOTE') {
      const t = clean(el.textContent);
      if (t) section.lines.push(t);
    } else if (el.tagName === 'TABLE' && !el.querySelector('img')) {
      for (const tr of el.querySelectorAll('tr')) {
        const t = [...tr.children].map((c) => clean(c.textContent)).filter(Boolean).join(' · ');
        if (t) section.lines.push(t);
      }
    }
  }
  q.sections = q.sections.filter((s) => s.lines.length || s.images.length);
  return q;
}
