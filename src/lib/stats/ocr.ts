// Offline OCR of a saved screenshot (tesseract.js, bundled in /ocr). Reads a
// file on disk only; nothing looks at the game or the live screen.
import { createWorker } from 'tesseract.js';

/** Grey, inverted (Tarkov's text is light on dark), upscaled small images. */
async function prepare(bytes: ArrayBuffer): Promise<Blob> {
  const bmp = await createImageBitmap(new Blob([bytes]));
  const scale = bmp.width < 2200 ? 2 : 1;
  const c = new OffscreenCanvas(bmp.width * scale, bmp.height * scale);
  const g = c.getContext('2d')!;
  g.filter = 'grayscale(1) invert(1) contrast(1.4)';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return c.convertToBlob({ type: 'image/png' });
}

export async function ocrImage(bytes: ArrayBuffer): Promise<string> {
  const worker = await createWorker('eng', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr/lang',
    workerBlobURL: false,
    gzip: true,
    cacheMethod: 'none',
  });
  try {
    const { data } = await worker.recognize(await prepare(bytes));
    return data.text;
  } finally {
    await worker.terminate();
  }
}
