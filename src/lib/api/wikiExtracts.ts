// Extract details (requirements, notes, pictures) from the "Extractions" table
// on each map's wiki page (CC BY-SA 3.0, credited in the panel). Loaded the
// first time an extract on that map is opened and cached for a week.
//
// Like wiki.ts we keep only plain text and image URLs, never the wiki's HTML.

import { cached } from './cache';
import { httpText } from './http';
import { imageUrls, WIKI_HOST, type WikiImage } from './wiki';

const WEEK = 7 * 24 * 3600 * 1000;

export interface WikiExtract {
  name: string;
  /** Extra lines from the name cell ("this extraction does currently not work"). */
  nameNotes: string[];
  faction?: string;
  /** true / false, or the wiki's own words when it is neither (e.g. "Random"). */
  alwaysAvailable?: boolean | string;
  singleUse?: boolean | string;
  requirements: string[];
  /** Items pictured in the requirements cell (not money). */
  reqItems: string[];
  notes: string[];
  announcement?: string;
  /** Where the extract is. */
  images: WikiImage[];
  /** Pictures from the requirements cell (levers, switches…). */
  reqImages: WikiImage[];
  /** Pictures from the notes cell. */
  noteImages: WikiImage[];
}

export interface WikiMapExtracts {
  page: string;
  url: string;
  extracts: WikiExtract[];
}

/** Wiki page title from a map's wiki URL. */
export function mapWikiPage(wiki: string | null | undefined): string | null {
  const m = /\/wiki\/([^?#]+)/.exec(wiki ?? '');
  return m ? decodeURIComponent(m[1]) : null;
}

export async function loadWikiExtracts(page: string, force = false): Promise<WikiMapExtracts> {
  const res = await cached<WikiMapExtracts>(`wikiex1:${page}`, WEEK, () => fetchWikiExtracts(page), force);
  return res.value;
}

const api = (q: string) => `${WIKI_HOST}/api.php?format=json&formatversion=2&redirects=1&origin=*&${q}`;

async function fetchWikiExtracts(page: string): Promise<WikiMapExtracts> {
  const secs = JSON.parse(await httpText(api(`action=parse&prop=sections&page=${encodeURIComponent(page)}`)));
  if (secs.error) throw new Error(secs.error.info ?? 'wiki page not found');
  const sec = (secs.parse?.sections ?? []).find((s: { line: string }) => /^Extraction/i.test(s.line));
  if (!sec) throw new Error('The wiki page has no Extractions section');
  const json = JSON.parse(await httpText(api(`action=parse&prop=text&page=${encodeURIComponent(page)}&section=${sec.index}`)));
  if (json.error) throw new Error(json.error.info ?? 'wiki section not found');
  const title: string = json.parse?.title ?? page;
  return {
    page: title,
    url: `${WIKI_HOST}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}#Extractions`,
    extracts: parseExtractTable(json.parse?.text ?? ''),
  };
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Text lines and pictures of one table cell. Small icons (roubles, items) become their alt text. */
function cellContent(cell: Element): { lines: string[]; images: WikiImage[]; icons: string[] } {
  const c = cell.cloneNode(true) as Element;
  c.querySelectorAll('audio, video, style, script, sup.reference').forEach((n) => n.remove());
  const images: WikiImage[] = [];
  const icons: string[] = [];
  const plainText = clean(c.textContent).toLowerCase();
  for (const img of [...c.querySelectorAll('img')]) {
    const w = parseInt(img.getAttribute('width') ?? '0', 10);
    const u = imageUrls(img);
    if (u && w >= 120) {
      if (!images.some((i) => i.full === u.full)) images.push({ ...u, caption: clean(img.getAttribute('alt')) });
      (img.closest('span[typeof^="mw:File"]') ?? img.closest('a') ?? img).replaceWith(c.ownerDocument.createTextNode(' '));
    } else {
      // Item icons: keep the alt text ("5000 Roubles") unless the item's name is written next to it anyway.
      const alt = clean(img.getAttribute('alt')).replace(/[\s_-]+icon$/i, '').replace(/-key$/i, ' key');
      if (alt) icons.push(alt);
      const keep = alt && !plainText.includes(alt.toLowerCase());
      img.replaceWith(c.ownerDocument.createTextNode(keep ? ` ${alt} ` : ' '));
    }
  }
  c.querySelectorAll('br').forEach((n) => n.replaceWith(c.ownerDocument.createTextNode('\n')));
  c.querySelectorAll('p, li, div, dd, dt').forEach((n) => {
    n.prepend(c.ownerDocument.createTextNode('\n'));
    n.append(c.ownerDocument.createTextNode('\n'));
  });
  const raw = (c.textContent ?? '')
    .split('\n')
    .map(clean)
    .filter((l) => l && !/^[-—+]$/.test(l));
  // The wiki sometimes breaks a sentence with <br>: glue lines that continue in lower case.
  const lines: string[] = [];
  for (const l of raw) {
    if (lines.length && /^[a-z(]/.test(l) && !/[.:!?]$/.test(lines[lines.length - 1])) lines[lines.length - 1] += ` ${l}`;
    else lines.push(l);
  }
  return { lines, images, icons };
}

function yesNo(lines: string[]): boolean | string | undefined {
  const t = lines.join(' ');
  if (!t) return undefined;
  if (/^(✔|✓|yes)$/i.test(t)) return true;
  if (/^(✘|✗|no)$/i.test(t)) return false;
  return t.replace(/^[✔✓]\s*/, '').replace(/^[✘✗]\s*/, '');
}

/** Rows of the first table that has Name and Requirements columns, with col/rowspans expanded. */
export function parseExtractTable(html: string): WikiExtract[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const table = [...doc.querySelectorAll('table')].find((t) => {
    const h = [...(t.rows[0]?.cells ?? [])].map((c) => clean(c.textContent).toLowerCase());
    return h.includes('name') && h.some((x) => x.startsWith('requirement'));
  });
  if (!table) return [];
  const heads = [...table.rows[0].cells].map((c) => clean(c.textContent).toLowerCase());
  const col = (re: RegExp) => heads.findIndex((h) => re.test(h));
  const iImg = col(/^extraction/);
  const iName = col(/^name/);
  const iFaction = col(/^faction/);
  const iAlways = col(/always/);
  const iSingle = col(/single/);
  const iReq = col(/^requirement/);
  const iNotes = col(/^notes?/);
  const iAnn = col(/^announcement/);

  // Expand rowspan/colspan into a plain grid.
  const grid: (Element | undefined)[][] = [];
  [...table.rows].slice(1).forEach((tr, r) => {
    grid[r] ??= [];
    let ci = 0;
    for (const cell of tr.cells) {
      while (grid[r][ci]) ci++;
      const cs = Math.max(1, +(cell.getAttribute('colspan') ?? 1));
      const rs = Math.max(1, +(cell.getAttribute('rowspan') ?? 1));
      for (let dr = 0; dr < rs; dr++) for (let dc = 0; dc < cs; dc++) ((grid[r + dr] ??= [])[ci + dc] = cell);
      ci += cs;
    }
  });

  const out: WikiExtract[] = [];
  for (const row of grid) {
    const get = (i: number) => (i >= 0 && row[i] ? cellContent(row[i]!) : { lines: [] as string[], images: [] as WikiImage[], icons: [] as string[] });
    const name = get(iName);
    if (!name.lines[0]) continue;
    const req = get(iReq);
    const notes = get(iNotes);
    const ann = get(iAnn);
    out.push({
      name: name.lines[0],
      nameNotes: name.lines.slice(1),
      faction: get(iFaction).lines.join(' ') || undefined,
      alwaysAvailable: yesNo(get(iAlways).lines),
      singleUse: yesNo(get(iSingle).lines),
      requirements: req.lines,
      reqItems: req.icons.filter((i) => !/roubles|dollars|euros/i.test(i)),
      notes: notes.lines,
      announcement: ann.lines.join(' ') || undefined,
      images: get(iImg).images,
      reqImages: req.images,
      noteImages: notes.images,
    });
  }
  return out;
}

export const normExtractName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function findWikiExtract(list: WikiExtract[], name: string | null | undefined): WikiExtract | undefined {
  const n = normExtractName(name ?? '');
  if (!n) return undefined;
  return (
    list.find((e) => normExtractName(e.name) === n) ??
    // "Smugglers' Bunker (ZB-1012)" vs "Smugglers' Bunker", "Saferoom Exfil" vs "Saferoom"…
    list.find((e) => {
      const w = normExtractName(e.name.replace(/\(.*?\)/g, ''));
      const d = normExtractName((name ?? '').replace(/\(.*?\)/g, ''));
      return w.length > 3 && d.length > 3 && (w === d || w.startsWith(d) || d.startsWith(w));
    })
  );
}
