// URL-only scoring without any network access: the "fast" check of the MCP server (address,
// brand and popularity checks that Mailharpoon runs before it fetches anything). Used to compare
// Mailharpoon with other URL checkers on equal terms (most phishing-check MCP servers judge the
// URL string alone).
// Usage: npx tsx scripts/eval-offline-url.mts <benchmark.json> <out.jsonl>
//   benchmark.json: [{ "set": "...", "label": 0|1, "url": "..." }]
//   out.jsonl: one line per URL with the score, verdict and top signals.
import { readFileSync, writeFileSync } from "node:fs";
import { fuse } from "../src/lib/analyzers/fusion";
import { fastLayers } from "../src/lib/analyzers/fast";
import { resolveTarget } from "../src/lib/mcp/check";

const [input, output] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(input, "utf8")) as { set: string; label: number; url: string }[];
const out: string[] = [];
for (const row of rows) {
  const started = performance.now();
  try {
    const r = fuse(fastLayers(resolveTarget(row.url).target));
    out.push(JSON.stringify({ ...row, score: r.score, verdict: r.verdict, ms: Math.round(performance.now() - started), top: r.topSignals.slice(0, 4).map((s) => `${s.id}:${s.weight}`) }));
  } catch (e) {
    out.push(JSON.stringify({ ...row, score: null, error: String(e) }));
  }
}
writeFileSync(output, out.join("\n") + "\n");
console.log(`${out.length} rows -> ${output}`);
