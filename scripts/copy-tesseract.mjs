// Copies the in-browser OCR engine (Tesseract.js, Apache-2.0) and its German and English models
// into public/tesseract/, so screenshots are read on the user's device from our own origin:
// no CDN, no image upload. Runs after npm install; the output is not committed.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const out = join(process.cwd(), "public", "tesseract");
const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));

try {
  mkdirSync(join(out, "lang"), { recursive: true });
  copyFileSync(join(pkgDir("tesseract.js"), "dist", "worker.min.js"), join(out, "worker.min.js"));
  // Only the LSTM builds with the WebAssembly inlined (the files the worker loads); it picks the variant the browser supports.
  const core = pkgDir("tesseract.js-core");
  for (const f of readdirSync(core).filter((f) => /^tesseract-core.*lstm\.wasm\.js$/.test(f))) copyFileSync(join(core, f), join(out, f));
  // Integer-quantised "best" LSTM models: about 1.3 MB (German) and 3 MB (English), cached by the browser.
  for (const lang of ["deu", "eng"]) {
    const src = join(pkgDir(`@tesseract.js-data/${lang}`), "4.0.0_best_int", `${lang}.traineddata.gz`);
    copyFileSync(src, join(out, "lang", `${lang}.traineddata.gz`));
  }
  console.log(`tesseract: OCR files copied to ${out}`);
} catch (e) {
  // Never break an install: without these files the image tab asks for the message text instead.
  console.warn(`tesseract: files not copied (${e instanceof Error ? e.message : e})`);
}
