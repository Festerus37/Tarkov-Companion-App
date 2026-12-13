// Story chapter objectives from the Escape from Tarkov Wiki (CC BY-SA 3.0,
// credited on the Story page). We read the wikitext of each chapter's
// "Objectives" section and keep plain text only. Cached for a week.

import { cached } from './cache';
import { httpText } from './http';
import { WIKI_HOST } from './wiki';
import type { EndingId } from '../story';

const WEEK = 7 * 24 * 3600 * 1000;

export type StoryLine =
  /** A step; depth 0 = main step, 1+ = sub step. */
  | { kind: 'step'; depth: number; text: string; optional: boolean; key: string }
  /** "If you kept the armored case ..." */
  | { kind: 'cond'; text: string }
  /** A route of The Ticket, tagged with the endings it leads to. */
  | { kind: 'branch'; text: string; endings: EndingId[] }
  | { kind: 'note'; text: string }
  | { kind: 'sep' };

export interface WikiChapter {
  url: string;
  lines: StoryLine[];
  banner?: string;
}

const ENDING_ICON: Record<string, EndingId> = { savior: 'savior', debtor: 'debtor', survivor: 'survivor', fallen: 'fallen' };

/** [[a|b]] -> b, [[a]] -> a, drop files, tags and bold/italic quotes. */
function plain(s: string): string {
  return s
    .replace(/\[\[File:[^\]]*\]\]/gi, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/'''?/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseObjectives(chapterId: string, wikitext: string): StoryLine[] {
  const m = /^==\s*Objectives\s*==\s*$([\s\S]*?)(?=^==[^=])/m.exec(wikitext + '\n==End==');
  const body = m ? m[1] : '';
  const out: StoryLine[] = [];
  const seen = new Map<string, number>();
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (/^<hr\s*\/?>$/i.test(line)) {
      out.push({ kind: 'sep' });
      continue;
    }
    const head = /^(=+)(.*?)\1$/.exec(line);
    if (head) {
      const endings = [...head[2].matchAll(/File:(\w+) icon/gi)].map((x) => ENDING_ICON[x[1].toLowerCase()]).filter(Boolean);
      out.push({ kind: 'branch', text: plain(head[2]), endings });
      continue;
    }
    const step = /^(\*+)\s*(.*)$/.exec(line);
    if (step) {
      let text = plain(step[2]);
      const optional = /^\(Optional\)/i.test(text);
      text = text.replace(/^\(Optional\)\s*/i, '');
      if (!text) continue;
      const n = (seen.get(text) ?? 0) + 1;
      seen.set(text, n);
      out.push({ kind: 'step', depth: step[1].length - 1, text, optional, key: `${chapterId}|${text}|${n}` });
      continue;
    }
    if (/^:/.test(line)) {
      out.push({ kind: 'note', text: plain(line.replace(/^:+\s*(Note:)?/i, '')) });
      continue;
    }
    if (/^'''.*'''$/.test(line) || /^(If|Once|After|Only if)\b/i.test(plain(line))) {
      out.push({ kind: 'cond', text: plain(line) });
      continue;
    }
    const text = plain(line);
    if (text) out.push({ kind: 'note', text });
  }
  return out;
}

export async function loadWikiChapter(chapterId: string, title: string, force = false): Promise<WikiChapter> {
  const res = await cached<WikiChapter>(`wikistory1:${title}`, WEEK, () => fetchChapter(chapterId, title), force);
  return res.value;
}

async function fetchChapter(chapterId: string, title: string): Promise<WikiChapter> {
  const url =
    `${WIKI_HOST}/api.php?action=parse&prop=wikitext&format=json&formatversion=2&redirects=1&origin=*` +
    `&page=${encodeURIComponent(title)}`;
  const json = JSON.parse(await httpText(url));
  if (json.error) throw new Error(json.error.info ?? 'wiki page not found');
  const page: string = json.parse?.title ?? title;
  const text: string = json.parse?.wikitext ?? '';
  const banners = await loadBanners();
  return {
    url: `${WIKI_HOST}/wiki/${encodeURIComponent(page.replace(/ /g, '_'))}`,
    lines: parseObjectives(chapterId, text),
    banner: banners[title],
  };
}

/** Chapter banner pictures from the wiki's "Story chapters" table, by page title. */
export async function loadBanners(force = false): Promise<Record<string, string>> {
  const res = await cached<Record<string, string>>('wikistorybanners1', WEEK, fetchBanners, force);
  return res.value;
}

async function fetchBanners(): Promise<Record<string, string>> {
  const src = JSON.parse(
    await httpText(`${WIKI_HOST}/api.php?action=parse&prop=wikitext&format=json&formatversion=2&origin=*&page=Story_chapters`),
  );
  const wt: string = src.parse?.wikitext ?? '';
  // Rows: |[[File:X Icon.png|link=Page]] / |[[Page|Label]] / |[[File:X Banner.png|450px]]
  const pairs: [string, string][] = [];
  for (const m of wt.matchAll(/link=([^\]|]+)\]\][\s\S]*?\[\[File:([^|\]]+Banner\.png)/g)) pairs.push([m[1].trim(), m[2].trim()]);
  if (!pairs.length) return {};
  const titles = pairs.map(([, f]) => `File:${f}`).join('|');
  const info = JSON.parse(
    await httpText(
      `${WIKI_HOST}/api.php?action=query&prop=imageinfo&iiprop=url&iiurlwidth=900&format=json&formatversion=2&origin=*&titles=${encodeURIComponent(titles)}`,
    ),
  );
  const byFile = new Map<string, string>();
  const norm = (s: string) => s.replace(/^File:/, '').replace(/_/g, ' ').toLowerCase();
  for (const p of info.query?.pages ?? []) {
    const u = p.imageinfo?.[0]?.thumburl ?? p.imageinfo?.[0]?.url;
    if (u && /^https:\/\/static\.wikia\.nocookie\.net\//.test(u)) byFile.set(norm(p.title), u);
  }
  const out: Record<string, string> = {};
  for (const [page, file] of pairs) {
    const u = byFile.get(norm(file));
    if (u) out[page] = u;
  }
  return out;
}
