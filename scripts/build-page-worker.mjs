// Builds the worker that reads pages (src/lib/page-worker/entry.ts) into one file, dist-worker/page-worker.cjs. Runs
// after npm install and before a build, the dev server and the tests; the output is not committed.
// The file holds no network code: the build fails when a module outside ALLOWED is imported. Next to it goes a file with
// the license texts of the packages it contains; the build fails when one has none.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ALLOWED = new Set(["worker_threads", "url", "path"]);

// For a package that names its license in package.json but brings no text.
const TEXTS = {
  ISC: `Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby
granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.`,
};

/** The license texts of the packages among the bundled files (paths relative to `base`). */
function licenseTexts(inputs, base) {
  const dirs = [...new Set(inputs.map((i) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(i)?.[1]).filter(Boolean))].sort();
  return dirs.map((d) => {
    const dir = resolve(base, d);
    const { name, version, license, author } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const files = readdirSync(dir).filter((f) => /^(licen[sc]e|notice|copying)/i.test(f)).sort();
    const who = typeof author === "string" ? author : author?.name;
    const text = files.length
      ? files.map((f) => readFileSync(join(dir, f), "utf8").trim()).join("\n\n")
      : who && TEXTS[license] && `Copyright (c) ${who}\n\n${TEXTS[license]}`;
    if (!text) throw new Error(`no license text for ${name} ${version}`);
    return `${name} ${version} (${license})\n\n${text}\n`;
  }).join(`\n${"-".repeat(80)}\n\n`);
}

export async function buildPageWorker(outfile = join(root, "dist-worker", "page-worker.cjs")) {
  const { build } = await import("esbuild");
  mkdirSync(dirname(outfile), { recursive: true });
  const cheerio = join(dirname(createRequire(import.meta.url).resolve("cheerio/package.json")), "dist", "browser", "index.js");
  const result = await build({
    entryPoints: [join(root, "src", "lib", "page-worker", "entry.ts")],
    absWorkingDir: root, outfile, bundle: true, platform: "node", format: "cjs", target: "node20", minify: true, metafile: true, logLevel: "warning",
    tsconfig: join(root, "tsconfig.json"),
    // cheerio's entry for browsers: the same parser without the parts that fetch from the network.
    alias: { cheerio },
  });
  const imports = Object.values(result.metafile.outputs).flatMap((o) => o.imports.map((i) => i.path.replace(/^node:/, "")));
  const other = [...new Set(imports)].filter((i) => !ALLOWED.has(i));
  if (other.length) throw new Error(`the page worker may not import ${other.join(", ")}`);
  const inputs = Object.keys(result.metafile.inputs);
  writeFileSync(outfile.replace(/\.cjs$/, ".licenses.txt"), licenseTexts(inputs, root));
  return { outfile, bytes: statSync(outfile).size, imports: [...new Set(imports)], inputs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { outfile, bytes } = await buildPageWorker();
    console.log(`page worker: ${outfile} (${Math.round(bytes / 1024)} kB)`);
  } catch (e) {
    console.error(`page worker: not built (${e instanceof Error ? e.message : e})`);
    // After an install without the development packages it cannot be built; a build or test needs it.
    if (!process.argv.includes("--optional")) process.exit(1);
  }
}
