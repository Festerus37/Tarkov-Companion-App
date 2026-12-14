// Offline OCR of a saved screenshot (tesseract.js, bundled in /ocr). Reads a
// file on disk only; nothing looks at the game or the live screen.
import { createWorker, type Worker } from 'tesseract.js';
import { findCells, statsFromCells, type PlayerStats, type StatKey, type Word } from './parse';

/** Grey, inverted (Tarkov's text is light on dark), upscaled small images. */
async function prepare(bytes: ArrayBuffer): Promise<{ blob: Blob; width: number }> {
  const bmp = await createImageBitmap(new Blob([bytes]));
  const scale = bmp.width < 2200 ? 2 : 1;
  const c = new OffscreenCanvas(bmp.width * scale, bmp.height * scale);
  const g = c.getContext('2d')!;
  g.filter = 'grayscale(1) invert(1) contrast(1.4)';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return { blob: await c.convertToBlob({ type: 'image/png' }), width: c.width };
}

/** Two passes: find the labels and their numbers, then re-read each number
 *  alone with digits only (the game's slashed zero and thin font fool OCR). */
export async function readStatsImage(worker: Worker, image: Blob | string, width: number): Promise<PlayerStats> {
  await worker.setParameters({ tessedit_pageseg_mode: '11' as never, tessedit_char_whitelist: '' });
  const { data } = await worker.recognize(image, {}, { text: false, blocks: true });
  const words: Word[] = [];
  for (const b of data.blocks ?? [])
    for (const p of b.paragraphs)
      for (const l of p.lines) for (const w of l.words) words.push({ text: w.text, ...w.bbox });
  const cells = findCells(words, width);
  await worker.setParameters({ tessedit_pageseg_mode: '7' as never, tessedit_char_whitelist: '0123456789.,:%hmdOoØ@' });
  const values: Partial<Record<StatKey, string>> = {};
  const first: Partial<Record<StatKey, string>> = {};
  for (const c of cells) {
    const a = c.area;
    const pad = 0;
    let txt = '';
    try {
      const r = await worker.recognize(image, { rectangle: { left: Math.max(0, Math.round(a.x0)), top: Math.max(0, Math.round(a.y0 - pad)), width: Math.round(a.x1 - a.x0), height: Math.round(a.y1 - a.y0 + pad) } });
      txt = r.data.text.trim();
    } catch {
      /* first pass value below */
    }
    if (c.value) first[c.key] = c.value;
    values[c.key] = /\d/.test(txt) ? txt : c.value;
  }
  return statsFromCells(values, first);
}

export async function ocrStats(bytes: ArrayBuffer): Promise<PlayerStats> {
  const worker = await createWorker('eng', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr/lang',
    workerBlobURL: false,
    gzip: true,
    cacheMethod: 'none',
  });
  try {
    const { blob, width } = await prepare(bytes);
    return await readStatsImage(worker, blob, width);
  } finally {
    await worker.terminate();
  }
}
