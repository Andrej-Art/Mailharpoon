// Builds the worker that reads pages (src/lib/page-worker/entry.ts) into one file, dist-worker/page-worker.cjs. Runs
// after npm install and before a build, the dev server and the tests; the output is not committed.
// The file holds no network code: the build fails when a module outside ALLOWED is imported.
import { mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ALLOWED = new Set(["worker_threads", "url", "path"]);

export async function buildPageWorker(outfile = join(root, "dist-worker", "page-worker.cjs")) {
  const { build } = await import("esbuild");
  mkdirSync(dirname(outfile), { recursive: true });
  const cheerio = join(dirname(createRequire(import.meta.url).resolve("cheerio/package.json")), "dist", "browser", "index.js");
  const result = await build({
    entryPoints: [join(root, "src", "lib", "page-worker", "entry.ts")],
    outfile, bundle: true, platform: "node", format: "cjs", target: "node20", minify: true, metafile: true, logLevel: "warning",
    tsconfig: join(root, "tsconfig.json"),
    // cheerio's entry for browsers: the same parser without the parts that fetch from the network.
    alias: { cheerio },
  });
  const imports = Object.values(result.metafile.outputs).flatMap((o) => o.imports.map((i) => i.path.replace(/^node:/, "")));
  const other = [...new Set(imports)].filter((i) => !ALLOWED.has(i));
  if (other.length) throw new Error(`the page worker may not import ${other.join(", ")}`);
  return { outfile, bytes: statSync(outfile).size, imports: [...new Set(imports)], inputs: Object.keys(result.metafile.inputs) };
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
