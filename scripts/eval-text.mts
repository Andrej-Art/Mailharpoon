// Evaluates the message scanner on ml/text-eval/*.jsonl and, if MH_TEXT_EVAL_EN points to the folder with
// the English sets (kept in the private data repository, text/eval-en), on those too.
// Links are not fetched (the English corpus is years old and its links are dead), so this
// measures the content, sender and (if a message provider is configured, see docs/ai-providers.md) AI layers.
// Usage: [MH_TEXT_EVAL_EN=<folder>] npx tsx scripts/eval-text.mts [--dev] [--verbose]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runMessageScan } from "../src/lib/scan-message";
import { providerFor } from "../src/lib/ai/providers";

const verbose = process.argv.includes("--verbose");
const provider = providerFor("message");
const ai = Boolean(provider);
// --dev evaluates the English tuning set (en_dev); the default is the held-out test sets.
const dev = process.argv.includes("--dev");
const english = process.env.MH_TEXT_EVAL_EN;
const files: string[] = [];
if (!dev) {
  const local = fileURLToPath(new URL("../ml/text-eval/", import.meta.url));
  files.push(...readdirSync(local).filter((f) => f.endsWith(".jsonl")).map((f) => join(local, f)));
}
if (english) {
  for (const f of dev ? ["en_dev.jsonl"] : ["en_sample.jsonl"]) {
    if (!existsSync(join(english, f))) throw new Error(`${f} not found in MH_TEXT_EVAL_EN (${english})`);
    files.push(join(english, f));
  }
} else console.log("English sets skipped: set MH_TEXT_EVAL_EN to the folder text/eval-en of the data repository.");
if (!files.length) throw new Error("No test set to evaluate.");
console.log(`AI layer: ${provider ? `${provider.kind} (${provider.model})` : "off"}\n`);

for (const path of files) {
  const file = basename(path);
  const rows = readFileSync(path, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { label: number; text: string });
  const scored: { label: number; score: number; text: string; ids: string[] }[] = [];
  for (let i = 0; i < rows.length; i += 8) {
    await Promise.all(
      rows.slice(i, i + 8).map(async (r) => {
        const rep = await runMessageScan(r.text, { locale: file.startsWith("de") ? "de" : "en", ai, links: false }, () => {});
        scored.push({ label: r.label, score: rep.result.score, text: r.text, ids: rep.result.topSignals.map((s) => s.id) });
      }),
    );
  }
  console.log(`== ${file} (${scored.filter((r) => r.label).length} phishing / ${scored.filter((r) => !r.label).length} benign)`);
  for (const thr of [35, 50, 70]) {
    const p = scored.filter((r) => r.label === 1);
    const n = scored.filter((r) => r.label === 0);
    const tp = p.filter((r) => r.score >= thr).length;
    const fp = n.filter((r) => r.score >= thr).length;
    console.log(`  threshold ${thr}: recall ${tp}/${p.length} (${Math.round((100 * tp) / p.length)}%), false positives ${fp}/${n.length} (${Math.round((100 * fp) / n.length)}%)`);
  }
  if (verbose) {
    for (const r of scored.filter((r) => (r.label === 1 && r.score < 35) || (r.label === 0 && r.score >= 35)))
      console.log(`  ${r.label ? "MISS" : "FP  "} ${String(r.score).padStart(3)} ${r.text.slice(0, 90).replace(/\s+/g, " ")}  [${r.ids.join(" ")}]`);
  }
  console.log();
}
