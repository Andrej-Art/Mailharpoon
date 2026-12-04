// Reads the text of a screenshot on the user's device with Tesseract.js (Apache-2.0, WebAssembly).
// The image never leaves the browser; engine and German/English models are served from our own
// origin (public/tesseract/, copied by scripts/copy-tesseract.mjs) and cached by the browser.
import type { Worker } from "tesseract.js";
import { cleanOcr, type OcrLine, type OcrText } from "./text/ocr-clean";

const BASE = "/tesseract";
// Long edge for OCR: phone screenshots keep their full size (text about 30–40 px high); small images are
// enlarged, because Tesseract reads text below about 20 px height poorly.
const MAX_SIDE = 2600;
const MIN_SIDE = 1400;

let worker: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  worker ??= (async () => {
    const { createWorker, OEM } = await import("tesseract.js");
    return createWorker(["deu", "eng"], OEM.LSTM_ONLY, {
      workerPath: `${BASE}/worker.min.js`,
      corePath: BASE,
      langPath: `${BASE}/lang`,
      // A same-origin worker file instead of a blob: URL keeps the CSP strict.
      workerBlobURL: false,
      gzip: true,
    });
  })().catch((e) => {
    worker = null;
    throw e;
  });
  return worker;
}

/** Start loading engine and models early, for example when the image tab opens. */
export function preloadOcr(): void {
  getWorker().catch(() => {});
}

/** Greyscale, dark mode turned into dark text on light ground, and a size Tesseract reads well. */
export async function prepareImage(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const long = Math.max(bitmap.width, bitmap.height);
  const scale = long > MAX_SIDE ? MAX_SIDE / long : long < MIN_SIDE ? Math.min(3, MIN_SIDE / long) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  greyscale(ctx, canvas.width, canvas.height);
  return canvas;
}

// Coloured text (blue links, red warnings) must stay dark against a neutral background: on a light
// image each pixel takes its darkest channel, on a dark image its brightest channel, then inverted,
// because Tesseract is trained on dark text on light ground. Plain luminance turns a blue link on
// black into mid-grey, which the binarisation then drops.
function greyscale(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const dark = sum / (d.length / 4) < 110;
  for (let i = 0; i < d.length; i += 4) {
    const y = dark ? 255 - Math.max(d[i], d[i + 1], d[i + 2]) : Math.min(d[i], d[i + 1], d[i + 2]);
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  ctx.putImageData(img, 0, 0);
}

/** The message text in the screenshot, cleaned for the scanner. */
export async function readScreenshot(canvas: HTMLCanvasElement): Promise<OcrText> {
  const w = await getWorker();
  const { data } = await w.recognize(canvas, {}, { text: true, blocks: true });
  const lines: OcrLine[] = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => [...p.lines.map((l) => ({ text: l.text, confidence: l.confidence })), { text: "", confidence: 100 }]));
  return cleanOcr(lines);
}
