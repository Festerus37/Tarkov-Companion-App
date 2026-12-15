// Turns OCR output of the in-game stats screen (Character > Overall) into
// numbers. The top of that screen is a grid: each cell is a big number with
// its label underneath ("159" over "(R) Raids"). OCR gives us words with
// boxes, so we find each label and take the number sitting right above it.

export interface PlayerStats {
  raids?: number;
  survived?: number;
  kia?: number;
  mia?: number;
  awol?: number;
  kills?: number;
  kd?: number;
  survivalRate?: number;
  runThroughs?: number;
  /** Longest survival streak ("S in a row"). */
  streak?: number;
  /** Hours played. */
  online?: number;
  /** Old saves only (before 1.0 the field list was a guess). */
  deaths?: number;
  /** Character render cropped from the screenshot (small JPEG data URL). */
  avatar?: string;
  /** When the screenshot was read (ms). */
  at: number;
}

export type StatKey = Exclude<keyof PlayerStats, 'at' | 'deaths' | 'avatar'>;

export interface Word {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Label words as the game prints them, matched on the OCR'd, squashed label text. */
export const STAT_FIELDS: { key: StatKey; label: string; re: RegExp; dec?: boolean }[] = [
  { key: 'raids', label: 'Raids', re: /raids/ },
  { key: 'survived', label: 'Survived', re: /^(\(s\))?surviv\w*d$/ },
  { key: 'kia', label: 'KIA', re: /^kia$/ },
  { key: 'mia', label: 'MIA', re: /missing/ },
  { key: 'awol', label: 'AWOL', re: /aw[o0]l/ },
  { key: 'kills', label: 'Kills', re: /^(\(k\))?kills$/ },
  { key: 'online', label: 'Online (h)', re: /^online$/, dec: true },
  { key: 'runThroughs', label: 'Run-throughs', re: /throughs/ },
  { key: 'survivalRate', label: 'Survival rate', re: /survivalrate/, dec: true },
  { key: 'streak', label: 'Survived in a row', re: /inarow|ina[rn]ow/ },
  { key: 'kd', label: 'K/D', re: /^\(?k[/\\|1l]d\)?$/, dec: true },
];

const squash = (s: string) => s.toLowerCase().replace(/[\s'"`’]/g, '');

/** "276h52m" -> 276.87, "1 234" -> 1234, "49 %" -> 49, "3.35" -> 3.35; Ø/O/@ read as 0. */
export function toNumber(raw: string, dec = false): number | undefined {
  const s = raw.replace(/[ØøOo@Q]/g, '0').replace(/\s+/g, '');
  const hm = s.match(/(\d+)h(\d+)m?/i);
  if (hm) return Math.round((Number(hm[1]) + Number(hm[2]) / 60) * 100) / 100;
  const m = s.match(/\d+(?:[.,:]\d+)?/g);
  if (!m) return undefined;
  let n = m.join('');
  if (dec) n = m[0].replace(/[,:]/, '.');
  else n = n.replace(/[.,:]/g, '');
  const v = Number(n);
  return Number.isFinite(v) ? v : undefined;
}

/** Words on (about) the same text line, joined into label phrases. */
function phrases(words: Word[]): Word[] {
  const out: Word[] = [];
  for (const w of [...words].sort((a, b) => a.x0 - b.x0)) {
    const h = w.y1 - w.y0;
    const prev = out.find((p) => Math.abs(p.y0 - w.y0) < h * 0.6 && w.x0 - p.x1 > -h * 0.3 && w.x0 - p.x1 < h * 1.2);
    if (prev) {
      prev.text += ' ' + w.text;
      prev.x1 = w.x1;
      prev.y1 = Math.max(prev.y1, w.y1);
    } else out.push({ ...w });
  }
  return out;
}

export interface Cell {
  key: StatKey;
  /** The label phrase. */
  label: Word;
  /** Where the number should be (for a second, digits-only OCR pass). */
  area: Word;
  /** Number token found in the first pass, if any. */
  value?: string;
}

/** Finds the grid cells: each known label and the box above it where its number is. */
export function findCells(words: Word[], width: number): Cell[] {
  const ph = phrases(words.filter((w) => w.text.trim()));
  const raids = ph.find((p) => /raids/.test(squash(p.text)));
  // The grid sits right of the character portrait; the left panel repeats
  // some labels (K/D: 2.91 is PMC only), so ignore anything left of the grid.
  const minX = raids ? raids.x0 - width * 0.06 : width * 0.3;
  const cells: Cell[] = [];
  for (const f of STAT_FIELDS) {
    const cands = ph.filter((p) => p.x0 >= minX && f.re.test(squash(p.text)));
    for (const label of cands) {
      // A label sits on its own words; "Survival rate" must not count as "Survived".
      const h = label.y1 - label.y0;
      const cx = (label.x0 + label.x1) / 2;
      const half = width * 0.045;
      const area = { text: '', x0: cx - half, x1: cx + half, y0: label.y0 - h * 3.2, y1: label.y0 - 1 };
      const above = words
        .filter((w) => /[\dØ]/.test(w.text))
        .filter((w) => (w.x0 + w.x1) / 2 > area.x0 && (w.x0 + w.x1) / 2 < area.x1 && w.y1 <= label.y0 + 2 && w.y1 > area.y0)
        .sort((a, b) => b.y1 - a.y1);
      if (!above.length) {
        cells.push({ key: f.key, label, area });
        break;
      }
      // Every word on the number's line within the column ("49 %").
      const top = above[0];
      const th = top.y1 - top.y0;
      const line = above.filter((w) => Math.abs(w.y0 - top.y0) < th * 0.6).sort((a, b) => a.x0 - b.x0);
      const box = { text: '', x0: Math.min(...line.map((w) => w.x0)) - th * 0.6, x1: Math.max(...line.map((w) => w.x1)) + th * 0.6, y0: Math.min(...line.map((w) => w.y0)) - th * 0.3, y1: Math.max(...line.map((w) => w.y1)) + th * 0.3 };
      cells.push({ key: f.key, label, area: box, value: line.map((w) => w.text).join(' ') });
      break;
    }
  }
  return cells;
}

/** Final numbers from cell texts, with what can be checked worked out from the rest. */
const OUTCOMES = ['survived', 'kia', 'mia', 'awol', 'runThroughs'] as const;
const sumOk = (s: PlayerStats) => s.raids !== undefined && OUTCOMES.every((k) => s[k] !== undefined) && OUTCOMES.reduce((a, k) => a + s[k]!, 0) === s.raids;

/** Final numbers from cell texts (`alt`: a second reading of the same cells),
 *  with what can be checked worked out from the rest. */
export function statsFromCells(values: Partial<Record<StatKey, string>>, alt: Partial<Record<StatKey, string>> = {}, at = Date.now()): PlayerStats {
  const read = (v: Partial<Record<StatKey, string>>) => {
    const o: Partial<Record<StatKey, number>> = {};
    for (const f of STAT_FIELDS) {
      const n = v[f.key] === undefined ? undefined : toNumber(v[f.key]!, f.dec);
      if (n !== undefined) o[f.key] = n;
    }
    return o;
  };
  const out: PlayerStats = { at, ...read(alt), ...read(values) };
  // Every raid ends one way: raids = survived + KIA + MIA + AWOL + run-throughs.
  // If that doesn't add up, one reading is off (the game's slashed zero reads
  // as 7 or 1); try the other reading field by field.
  if (!sumOk(out)) {
    const other = read(alt);
    for (const k of ['raids', ...OUTCOMES] as const) {
      if (other[k] === undefined || other[k] === out[k]) continue;
      const tryIt = { ...out, [k]: other[k] };
      if (sumOk(tryIt)) {
        out[k] = other[k];
        break;
      }
    }
  }
  const missing = OUTCOMES.filter((k) => out[k] === undefined);
  if (out.raids !== undefined && missing.length === 1) {
    const rest = out.raids - OUTCOMES.reduce((a, k) => a + (out[k] ?? 0), 0);
    if (rest >= 0) out[missing[0]] = rest;
  }
  // The game shows K/D = kills / KIA and survival rate = survived / raids
  // (rounded down); the computed ones are exact, the OCR'd ones may not be.
  if (out.kills !== undefined && out.kia) out.kd = Math.round((out.kills / out.kia) * 100) / 100;
  if (out.raids && out.survived !== undefined) {
    const sr = Math.floor((out.survived / out.raids) * 100);
    if (out.survivalRate === undefined || Math.abs(out.survivalRate - sr) > 1) out.survivalRate = sr;
  }
  return out;
}

export const hasStats = (s: PlayerStats | null | undefined) => !!s && STAT_FIELDS.some((f) => s[f.key] !== undefined);
