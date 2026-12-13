// Turns the OCR text of the in-game stats screen (Character > Overall) into
// numbers. Labels are matched loosely: OCR mangles spacing and case.

export interface PlayerStats {
  raids?: number;
  survived?: number;
  kia?: number;
  mia?: number;
  survivalRate?: number;
  kills?: number;
  deaths?: number;
  kd?: number;
  /** When the screenshot was read (ms). */
  at: number;
}

export const STAT_FIELDS: { key: Exclude<keyof PlayerStats, 'at'>; label: string; re: RegExp; pct?: boolean; dec?: boolean }[] = [
  { key: 'raids', label: 'Raids', re: /^(total\s+)?(raids|sessions)\b/i },
  { key: 'survived', label: 'Survived', re: /^survived\b/i },
  { key: 'kia', label: 'Killed in action', re: /^killed\s+in\s+action|^k\.?i\.?a\b/i },
  { key: 'mia', label: 'Missing in action', re: /^missing\s+in\s+action|^m\.?i\.?a\b/i },
  { key: 'survivalRate', label: 'Survival rate', re: /^surviv\w*\s+rate/i, pct: true },
  { key: 'kd', label: 'K/D ratio', re: /^k\s*[/\\|]?\s*d\b|^kill\s*[/\\|]\s*death/i, dec: true },
  { key: 'kills', label: 'Kills', re: /^(total\s+)?kills\b(?!\s*[/\\|])/i },
  { key: 'deaths', label: 'Deaths', re: /^deaths\b/i },
];

/** Last number on a line: "1 234", "1,234", "45.3%", "3.21". */
function lastNumber(line: string, dec: boolean): number | undefined {
  const m = [...line.matchAll(/(\d{1,3}(?:[ ,]\d{3})+|\d+(?:[.,]\d+)?)\s*%?/g)];
  if (!m.length) return undefined;
  let raw = m[m.length - 1][1];
  if (/^\d{1,3}([ ,]\d{3})+$/.test(raw) && !(dec && /,\d{1,2}$/.test(raw))) raw = raw.replace(/[ ,]/g, '');
  else raw = raw.replace(',', '.');
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

export function parseStats(text: string, at = Date.now()): PlayerStats {
  const out: PlayerStats = { at };
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/[“”"'`]/g, '').replace(/\s+/g, ' ').trim();
    if (!line) continue;
    for (const f of STAT_FIELDS) {
      if (out[f.key] !== undefined || !f.re.test(line)) continue;
      const n = lastNumber(line.replace(f.re, ' '), !!(f.dec || f.pct));
      if (n !== undefined) out[f.key] = n;
      break;
    }
  }
  if (out.kd === undefined && out.kills !== undefined && out.deaths) out.kd = Math.round((out.kills / out.deaths) * 100) / 100;
  if (out.survivalRate === undefined && out.raids && out.survived !== undefined) out.survivalRate = Math.round((out.survived / out.raids) * 1000) / 10;
  return out;
}

export const hasStats = (s: PlayerStats | null | undefined) => !!s && STAT_FIELDS.some((f) => s[f.key] !== undefined);
