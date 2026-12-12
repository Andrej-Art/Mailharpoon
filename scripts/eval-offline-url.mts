// URL-only scoring without any network access: the address, brand and popularity checks that
// Mailharpoon runs before it fetches anything. Used to compare Mailharpoon with other URL checkers
// on equal terms (most phishing-check MCP servers judge the URL string alone).
// Usage: npx tsx scripts/eval-offline-url.mts <benchmark.json> <out.jsonl>
//   benchmark.json: [{ "set": "...", "label": 0|1, "url": "..." }]
//   out.jsonl: one line per URL with the score, verdict and top signals.
import { readFileSync, writeFileSync } from "node:fs";
import { analyzeBrand } from "../src/lib/analyzers/brand";
import { fuse } from "../src/lib/analyzers/fusion";
import { analyzeLexical } from "../src/lib/analyzers/lexical";
import { analyzeReputation } from "../src/lib/analyzers/reputation";
import type { LayerResult } from "../src/lib/analyzers/types";
import { unwrapUrl } from "../src/lib/analyzers/unwrap";
import { parseTarget } from "../src/lib/analyzers/url";

// The popularity rank is bundled; registration data and certificate history need the network.
// Every outgoing request fails at once, so only the local part of the reputation layer counts.
globalThis.fetch = (() => Promise.reject(new Error("offline"))) as typeof fetch;

const [input, output] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(input, "utf8")) as { set: string; label: number; url: string }[];
const out: string[] = [];
for (const row of rows) {
  const started = performance.now();
  try {
    const pasted = parseTarget(row.url);
    const unwrapped = unwrapUrl(pasted.href);
    const t = unwrapped.wrapper ? parseTarget(unwrapped.url) : pasted;
    const rep = await analyzeReputation(t);
    const layers: LayerResult[] = [analyzeLexical(t), analyzeBrand(t), { ...rep, signals: rep.signals }];
    const r = fuse(layers);
    out.push(JSON.stringify({ ...row, score: r.score, verdict: r.verdict, ms: Math.round(performance.now() - started), top: r.topSignals.slice(0, 4).map((s) => `${s.id}:${s.weight}`) }));
  } catch (e) {
    out.push(JSON.stringify({ ...row, score: null, error: String(e) }));
  }
}
writeFileSync(output, out.join("\n") + "\n");
console.log(`${out.length} rows -> ${output}`);
