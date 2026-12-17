// Parses Escape from Tarkov's own log files (application*.log, notifications*.log).
// Each entry starts with "YYYY-MM-DD HH:MM:SS.mmm[ +hh:mm]|version|level|type|message",
// sometimes followed by a JSON block from a line "{" to a line "}".

export type LogEvent =
  | { ts: string; kind: 'mode'; mode: 'pve' | 'regular' | 'other' }
  | { ts: string; kind: 'task'; taskId: string; status: 'started' | 'failed' | 'finished' }
  | { ts: string; kind: 'raid'; mapNameId: string; transit?: boolean }
  | { ts: string; kind: 'raid-end' };

const HEADER = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}\.\d{3})(?: [+-]\d{2}:\d{2})?\|(.*)$/;
const TASK_STATUS: Record<number, 'started' | 'failed' | 'finished'> = { 10: 'started', 11: 'failed', 12: 'finished' };

function modeOf(raw: string): 'pve' | 'regular' | 'other' {
  const r = raw.toLowerCase();
  if (r === 'pve') return 'pve';
  if (r === 'regular' || r === 'pvp') return 'regular';
  return 'other';
}

function eventFor(ts: string, message: string, json: string | null): LogEvent | null {
  const mode = /Session mode: ([^\s|]+)/.exec(message);
  if (mode) return { ts, kind: 'mode', mode: modeOf(mode[1]) };
  if (message.includes('Got notification | ChatMessageReceived') && json) {
    try {
      const m = JSON.parse(json)?.message;
      const status = TASK_STATUS[m?.type];
      const id = typeof m?.templateId === 'string' ? m.templateId.split(' ')[0] : '';
      if (status && /^[a-f0-9]{24}$/.test(id)) return { ts, kind: 'task', taskId: id, status };
    } catch {
      /* not JSON we understand */
    }
    return null;
  }
  if (message.includes('NetworkGameCreate') && message.includes('Location: ')) {
    const loc = /Location: ([^,\s]+)/.exec(message);
    if (loc) return { ts, kind: 'raid', mapNameId: loc[1] };
  }
  // Every raid (PMC or Scav) first loads its scene: "scene preset path:maps/factory_night_preset.bundle".
  // That replaces whatever map the previous raid left; the transit line below refines it.
  const preset = /scene preset path:\s*maps\/([a-z0-9_]+?)_preset/i.exec(message);
  if (preset) return { ts, kind: 'raid', mapNameId: preset[1] };
  // PVE (local raids) has no NetworkGameCreate line. Its map shows up as
  // "[Transit] Flag:Common, RaidId:..., Count:0, Locations:Woods ->"; after a
  // transit the chain grows ("Woods -> Customs ->") and the last one is current.
  if (message.includes('[Transit]') && message.includes('Locations:')) {
    const chain = (/Locations:(.*)$/.exec(message)?.[1] ?? '').split('->').map((x) => x.trim()).filter(Boolean);
    if (chain.length) return { ts, kind: 'raid', mapNameId: chain[chain.length - 1], transit: chain.length > 1 };
  }
  if (message.includes('Got notification | UserMatchOver')) return { ts, kind: 'raid-end' };
  return null;
}

/**
 * Parses a chunk of log text. `rest` is text at the end that may still be
 * incomplete (an open JSON block, a notification whose JSON hasn't been
 * written yet, or a cut-off line): keep it and prepend it to the next chunk.
 */
export function parseLog(text: string): { events: LogEvent[]; rest: string } {
  const lines = text.split('\n');
  const events: LogEvent[] = [];
  // Starting char offset of each line.
  const starts: number[] = [];
  let o = 0;
  for (const l of lines) {
    starts.push(o);
    o += l.length + 1;
  }
  const endsClean = text.endsWith('\n');
  let i = 0;
  let restFrom = text.length;
  while (i < lines.length) {
    const line = lines[i].replace(/\r$/, '');
    const h = HEADER.exec(line);
    if (!h) {
      i++;
      continue;
    }
    const entryStart = starts[i];
    const ts = `${h[1]} ${h[2]}`;
    const message = h[3];
    let j = i + 1;
    let json: string | null = null;
    // Skip blank lines between header and JSON.
    while (j < lines.length && lines[j].trim() === '' && j < lines.length - 1) j++;
    if (j < lines.length && lines[j].replace(/\r$/, '') === '{') {
      let k = j + 1;
      while (k < lines.length && lines[k].replace(/\r$/, '') !== '}') k++;
      if (k >= lines.length) {
        restFrom = entryStart; // JSON block not finished yet
        break;
      }
      json = lines.slice(j, k + 1).join('\n');
      i = k + 1;
    } else {
      const last = j >= lines.length - 1 && (!endsClean || lines.length - 1 <= i + 1);
      if (last && (message.includes('Got notification') || !endsClean)) {
        restFrom = entryStart; // its JSON may follow in the next write
        break;
      }
      i = i + 1;
    }
    const ev = eventFor(ts, message, json);
    if (ev) events.push(ev);
  }
  return { events, rest: text.slice(restFrom) };
}

// ---- screenshots ----

export interface ShotPos {
  x: number;
  y: number;
  z: number;
  /** Heading in degrees, Unity convention (0 = +z, 90 = +x). */
  yaw: number;
}

/** "2026-12-13[14-05]_123.45, 6.78, -90.12_0.0, 0.70711, 0.0, 0.70711_12.34 (0).png".
 *  The game prints numbers in the PC's locale, so on Slovak/German/... Windows
 *  the decimals are commas: "123,45, 6,78, -90,12_0, 0,70711, ...". Values are
 *  always separated by ", " (comma + space) and groups by "_". */
export function parseScreenshotName(name: string): ShotPos | null {
  const m = /^(.+?)(?: \(\d+\))?\.(png|jpe?g)$/i.exec(name);
  if (!m || !/^\d{4}-\d{2}-\d{2}\[\d{2}-\d{2}\]/.test(m[1])) return null;
  const groups = m[1].split('_').map((g) => g.split(/,\s+/).map((v) => v.trim().replace(',', '.')));
  const num = (v: string) => (/^-?\d+(\.\d+)?$/.test(v) ? Number(v) : NaN);
  const pos = groups.find((g) => g.length === 3 && g.every((v) => !Number.isNaN(num(v))));
  const rot = groups.find((g) => g.length === 4 && g.every((v) => !Number.isNaN(num(v))));
  if (!pos || !rot) return null;
  const [x, y, z] = pos.map(num);
  const [qx, qy, qz, qw] = rot.map(num);
  const yaw = (Math.atan2(2 * (qw * qy + qx * qz), 1 - 2 * (qx * qx + qy * qy)) * 180) / Math.PI;
  return { x, y, z, yaw };
}

/** Map names as PVE transit lines may print them (squashed lower case). */
export const MAP_ALIASES: Record<string, string> = {
  customs: 'customs',
  factoryday: 'factory',
  factorynight: 'night-factory',
  factory4day: 'factory',
  factory4night: 'night-factory',
  factory: 'factory',
  nightfactory: 'night-factory',
  streets: 'streets-of-tarkov',
  streetsoftarkov: 'streets-of-tarkov',
  lab: 'the-lab',
  thelab: 'the-lab',
  reserve: 'reserve',
  groundzero: 'ground-zero',
  groundzero21: 'ground-zero',
  groundzerotutorial: 'ground-zero',
  labyrinth: 'the-labyrinth',
  thelabyrinth: 'the-labyrinth',
};

/** In-game location ids ("bigmap") to tarkov.dev normalizedName, for when the data has no nameId. */
export const NAME_ID: Record<string, string> = {
  bigmap: 'customs',
  factory4_day: 'factory',
  factory4_night: 'night-factory',
  woods: 'woods',
  lighthouse: 'lighthouse',
  shoreline: 'shoreline',
  rezervbase: 'reserve',
  interchange: 'interchange',
  tarkovstreets: 'streets-of-tarkov',
  laboratory: 'the-lab',
  sandbox: 'ground-zero',
  sandbox_high: 'ground-zero',
  labyrinth: 'the-labyrinth',
  terminal: 'terminal',
  icebreaker: 'icebreaker',
};
