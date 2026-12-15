// Map marker icons, drawn by us (no game or third-party art). Each glyph sits
// on a disc in its layer's colour: parts are filled dark, `h` parts are cut
// back out in the disc colour. Coordinates are in a 20×20 box. The same data
// draws the canvas markers (GameMapView) and the filter legends (LayerIcon).
import type { LayerId } from './markers';

export interface GlyphPart {
  d: string;
  /** Cut out (drawn in the disc colour). */
  h?: boolean;
}

const c = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

export const GLYPHS: Partial<Record<LayerId, GlyphPart[]>> = {
  quest: [{ d: 'M8.8 4.5h2.4l-.4 7h-1.6ZM8.8 13h2.4v2.4H8.8Z' }],
  lock: [{ d: c(7, 10, 3.4) }, { d: c(7, 10, 1.4), h: true }, { d: 'M10 9h6v2h-1v2.2h-1.6V11h-1.2v1.8h-1.6V11H10Z' }],
  'loot-loose': [{ d: 'M5.8 7.8 8 5h4l2.2 2.8L10 15.2Z' }, { d: 'M6.9 8.2h6.2v.7H6.9Z', h: true }],
  'loot-weapon': [{ d: 'M3.8 6.6h12.4v2.9h-6l-.7 1.1H8.7l-1.1 4.4H4.9l1.3-4.4H3.8Z' }],
  'cont-stash': [{ d: 'M6.6 4.8h6.8c.9 1.6 1.3 3.3 1.3 5.2s-.4 3.6-1.3 5.2H6.6c-.9-1.6-1.3-3.3-1.3-5.2s.4-3.6 1.3-5.2Z' }, { d: 'M5 7.6h10v.9H5ZM5 11.5h10v.9H5Z', h: true }],
  'cont-safe': [{ d: 'M4.8 4.8h10.4v10.4H4.8Z' }, { d: c(10, 10, 2.9), h: true }, { d: c(10, 10, 1.1) }],
  'cont-weapon': [{ d: 'M5.4 9.2c0-2.2.8-3.8 1.7-4.4.9.6 1.7 2.2 1.7 4.4v6H5.4ZM11.2 9.2c0-2.2.8-3.8 1.7-4.4.9.6 1.7 2.2 1.7 4.4v6h-3.4Z' }],
  'cont-pc': [{ d: 'M4.3 4.8h11.4v8H4.3Z' }, { d: 'M5.6 6.1h8.8v5.4H5.6Z', h: true }, { d: 'M8.6 12.8h2.8v1.4h2.1v1.4h-7v-1.4h2.1Z' }],
  'cont-tech': [{ d: 'M4.3 7h11.4v8.2H4.3ZM7.9 4.6h4.2V7h-1.3V5.9H9.2V7H7.9Z' }, { d: 'M4.3 10.2h11.4v1H4.3Z', h: true }],
  'cont-med': [{ d: 'M8.4 4.8h3.2v3.6h3.6v3.2h-3.6v3.6H8.4v-3.6H4.8V8.4h3.6Z' }],
  'cont-food': [{ d: 'M6.3 5.8c0-.9 1.7-1.3 3.7-1.3s3.7.4 3.7 1.3v8.4c0 .9-1.7 1.3-3.7 1.3s-3.7-.4-3.7-1.3Z' }, { d: 'M6.3 8.3h7.4v3.4H6.3Z', h: true }],
  'cont-bag': [{ d: 'M4.8 7.6h10.4l-1.1 7.6H5.9ZM7.7 7.6V6.2a2.3 2.3 0 0 1 4.6 0v1.4H11V6.2a1 1 0 0 0-2 0v1.4Z' }],
  'cont-furniture': [{ d: 'M4.8 4.3h10.4v11.4H4.8Z' }, { d: 'M6 5.5h8v4H6ZM6 10.5h8v4H6Z', h: true }, { d: 'M8.7 7h2.6v1H8.7ZM8.7 12h2.6v1H8.7Z' }],
  'cont-crate': [{ d: 'M4.8 4.8h10.4v10.4H4.8Z' }, { d: 'M6.1 6.1h7.8v7.8H6.1Z', h: true }, { d: 'M6.1 7.2l1.1-1.1 6.7 6.7-1.1 1.1ZM12.8 6.1l1.1 1.1-6.7 6.7-1.1-1.1Z' }],
  'cont-body': [{ d: 'M9 4.2h2v3.2h3.2v2H11v6.4H9V9.4H5.8v-2H9Z' }],
  container: [{ d: 'M4.6 7.2 10 4.7l5.4 2.5v5.6L10 15.3l-5.4-2.5Z' }, { d: 'M5.5 7.6 10 9.7l4.5-2.1v.9L10 10.6 5.5 8.5Z', h: true }],
  switch: [{ d: 'M4.8 13.2h10.4v2.2H4.8ZM9 13.2l3.1-7.6 1.3.6-2.6 7Z' }, { d: c(13, 5.4, 1.7) }],
  stationary: [{ d: c(10, 10, 4.6) }, { d: c(10, 10, 3.3), h: true }, { d: 'M9.4 3.6h1.2v12.8H9.4ZM3.6 9.4h12.8v1.2H3.6Z' }],
  hazard: [{ d: 'M10 3.8 16.7 15.4H3.3Z' }, { d: 'M9.3 7.6h1.4v4.2H9.3ZM9.3 12.6h1.4V14H9.3Z', h: true }],
  btr: [{ d: 'M3.3 9.6 5.8 7h8.8l2.1 2.6V13H3.3Z' }, { d: `${c(6.4, 13, 1.4)}${c(10, 13, 1.4)}${c(13.6, 13, 1.4)}` }],
  cart: [{ d: 'M3.8 4.8h2.3l.6 1.6h9.5l-1.6 5.3H7.9l.4 1.1h6v1.3H7.4L5.2 6.1H3.8Z' }, { d: `${c(8.2, 15.3, 1.1)}${c(13.4, 15.3, 1.1)}` }],
};

/** Disc + glyph as an SVG string (legends). */
export function glyphSvg(parts: GlyphPart[], color: string): string {
  return `<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="9" fill="${color}" stroke="#111" stroke-width="1.2"/>${parts.map((p) => `<path d="${p.d}" fill="${p.h ? color : '#111'}"/>`).join('')}</svg>`;
}

export type Shape = 'spawn' | 'extract' | 'transit' | 'boss' | 'knife';

export function shapeFor(layer: LayerId): Shape | null {
  if (layer === 'spawn-boss') return 'boss';
  if (layer === 'spawn-cultist') return 'knife';
  if (layer.startsWith('spawn-')) return 'spawn';
  if (layer.startsWith('extract-')) return 'extract';
  if (layer === 'transit') return 'transit';
  return null;
}

/** Symbols drawn in the layer colour (DOM markers, labelled). */
export const SHAPES: Record<Shape, (c: string) => string> = {
  // Downward arrow: "you drop in here".
  spawn: (c) =>
    `<svg viewBox="0 0 20 20"><path d="M10 19 1.5 8.5H6.5V1h7v7.5h5Z" fill="${c}" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/></svg>`,
  // Open door with a frame.
  extract: (c) =>
    `<svg viewBox="0 0 20 20"><rect x="2.5" y="1" width="15" height="18" rx="1.5" fill="#111"/><path d="M5 3.2h10V18H5Z" fill="#26282b"/><path d="M5 3.2 12.5 5v14.2L5 18Z" fill="${c}"/><circle cx="10.6" cy="11.4" r="1.1" fill="#111"/></svg>`,
  // Our own skull: rounded cranium, two eye holes, nose notch, teeth.
  boss: (c) =>
    `<svg viewBox="0 0 20 20"><path d="M10 1.2c-4.6 0-7.6 3.1-7.6 7.2 0 2.3 1 3.9 2.6 4.9v2.4c0 .7.5 1.2 1.2 1.2h7.6c.7 0 1.2-.5 1.2-1.2v-2.4c1.6-1 2.6-2.6 2.6-4.9 0-4.1-3-7.2-7.6-7.2Z" fill="${c}" stroke="#111" stroke-width="1.2"/><ellipse cx="6.9" cy="8.9" rx="1.9" ry="2.1" fill="#111"/><ellipse cx="13.1" cy="8.9" rx="1.9" ry="2.1" fill="#111"/><path d="M10 11.2 8.9 13.2h2.2Z" fill="#111"/><path d="M7.6 14.6v2.3M10 14.6v2.3M12.4 14.6v2.3" stroke="#111" stroke-width="1"/></svg>`,
  // Double chevron, like the in-game transit sign.
  transit: (c) =>
    `<svg viewBox="0 0 20 20"><rect x="1" y="1" width="18" height="18" rx="4" fill="${c}" stroke="#111" stroke-width="1.3"/><path d="m5 5.5 4.5 4.5L5 14.5M10.5 5.5 15 10l-4.5 4.5" fill="none" stroke="#111" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  // Ritual knife (cultists): blade, guard, handle.
  knife: (c) =>
    `<svg viewBox="0 0 20 20"><path d="M17.6 1.6c-3.4.9-7.1 3.9-9.7 7l2.9 2.9c3.1-2.6 6-6.3 6.8-9.9Z" fill="${c}" stroke="#111" stroke-width="1.2" stroke-linejoin="round"/><path d="M5.6 9.2 10.6 14.2 11.9 12.9 6.9 7.9Z" fill="${c}" stroke="#111" stroke-width="1.1" stroke-linejoin="round"/><path d="M8.7 12.6 2.6 18.7 1.3 17.4 7.4 11.3Z" fill="#111" stroke="${c}" stroke-width=".8"/></svg>`,
};

/** Legend icon for a layer: its symbol, or its glyph on a disc, or a plain dot. */
export function layerIconSvg(layer: LayerId, color: string): string {
  const s = shapeFor(layer);
  if (s) return SHAPES[s](color);
  const g = GLYPHS[layer];
  if (g) return glyphSvg(g, color);
  return `<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6" fill="${color}" stroke="#111" stroke-width="1.2"/></svg>`;
}
