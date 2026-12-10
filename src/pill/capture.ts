// Browser-side helpers for "show me the pill": steadiness check, guide-box crop, and on-device OCR fallback.
// Raw video never leaves the device: only the cropped strip region of a steady frame is sent.

/** The on-screen guide box, as fractions of the video frame (a landscape strip held in the middle). */
export const GUIDE = { w: 0.84, h: 0.46 };
const MAX_W = 960;

/** Tiny grayscale thumbnail of the guide region, used to tell a steady strip from a moving hand. */
export function thumb(src: CanvasImageSource, sw: number, sh: number, scratch: HTMLCanvasElement): Uint8ClampedArray {
  const W = 64;
  const H = 36;
  scratch.width = W;
  scratch.height = H;
  const ctx = scratch.getContext('2d', { willReadFrequently: true })!;
  const cw = sw * GUIDE.w;
  const ch = sh * GUIDE.h;
  ctx.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const g = new Uint8ClampedArray(W * H);
  for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
  return g;
}

/** Mean absolute difference between two thumbnails (0–255). */
export function frameDiff(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}

/** Contrast inside the guide box: a blank wall or a covered lens has almost none. */
export function detail(g: Uint8ClampedArray): number {
  let s = 0;
  for (let i = 1; i < g.length; i++) s += Math.abs(g[i] - g[i - 1]);
  return s / g.length;
}

/** Crops the guide region at full resolution (max 960 px wide) to a canvas. */
export function cropGuide(src: CanvasImageSource, sw: number, sh: number): HTMLCanvasElement {
  const cw = sw * GUIDE.w;
  const ch = sh * GUIDE.h;
  const scale = Math.min(1, MAX_W / cw);
  const out = document.createElement('canvas');
  out.width = Math.round(cw * scale);
  out.height = Math.round(ch * scale);
  out.getContext('2d')!.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, out.width, out.height);
  return out;
}

/** Whole image (used for the recorded demo strips, which are already just the strip). */
export function imageToCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const scale = Math.min(1, MAX_W / img.naturalWidth);
  const out = document.createElement('canvas');
  out.width = Math.round(img.naturalWidth * scale);
  out.height = Math.round(img.naturalHeight * scale);
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(img, 0, 0, out.width, out.height);
  return out;
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`could not load ${url}`));
    img.src = url;
  });
}

// ---------- on-device OCR (used only when the server has no vision model) ----------

type OcrWorker = { recognize: (img: HTMLCanvasElement) => Promise<{ data: { text: string } }> };
let workerPromise: Promise<OcrWorker> | null = null;

/** Starts loading Tesseract (English) in the background; cheap to call repeatedly. */
export function warmOcr(): Promise<OcrWorker> {
  if (!workerPromise) {
    workerPromise = import('tesseract.js').then(async (T) => (await T.createWorker('eng')) as unknown as OcrWorker);
    workerPromise.catch(() => (workerPromise = null));
  }
  return workerPromise;
}

/** Reads printed text off the cropped strip. Returns '' if OCR is unavailable. */
export async function ocr(canvas: HTMLCanvasElement): Promise<string> {
  try {
    const w = await warmOcr();
    const { data } = await w.recognize(canvas);
    return data.text.replace(/\s+/g, ' ').trim();
  } catch (e) {
    console.warn('[pill] on-device OCR unavailable:', (e as Error).message);
    return '';
  }
}
