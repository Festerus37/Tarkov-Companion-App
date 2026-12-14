// Parses Escape from Tarkov's own log files (application*.log, notifications*.log).
// Each entry starts with "YYYY-MM-DD HH:MM:SS.mmm[ +hh:mm]|version|level|type|message",
// sometimes followed by a JSON block from a line "{" to a line "}".

export type LogEvent =
  | { ts: string; kind: 'mode'; mode: 'pve' | 'regular' | 'other' }
  | { ts: string; kind: 'task'; taskId: string; status: 'started' | 'failed' | 'finished' }
  | { ts: string; kind: 'raid'; mapNameId: string }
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

/** "2026-12-13[14-05]_123.45, 6.78, -90.12_0.0, 0.70711, 0.0, 0.70711 (0).png" */
export function parseScreenshotName(name: string): ShotPos | null {
  const m = /^\d{4}-\d{2}-\d{2}\[\d{2}-\d{2}\]_?(.+) \(\d+\)\.png$/i.exec(name);
  if (!m) return null;
  const n = m[1].match(/-?\d+(?:\.\d+)?/g);
  if (!n || n.length < 7) return null;
  const [x, y, z, qx, qy, qz, qw] = n.slice(0, 7).map(Number);
  if ([x, y, z, qx, qy, qz, qw].some((v) => !Number.isFinite(v))) return null;
  const yaw = (Math.atan2(2 * (qw * qy + qx * qz), 1 - 2 * (qx * qx + qy * qy)) * 180) / Math.PI;
  return { x, y, z, yaw };
}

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
  sandbox_high: 'ground-zero-21',
  labyrinth: 'the-labyrinth',
  terminal: 'terminal',
  icebreaker: 'icebreaker',
};
