// Weekly zero-day evaluation, run by .github/workflows/weekly-eval.yml.
// Fresh OpenPhish URLs vs. random legitimate domains outside the bundled popularity list,
// with every threat list switched off, so it measures what the detector itself can do.
// Every link is stored with its score and signals (query strings, addresses and tokens removed),
// so errors can be inspected, weeks pooled and new fusion rules replayed on the same links.
// Per-link rows go to data/ (a checkout of the private data repository), the public repository
// only receives the aggregate figures.
// Each run also scores a candidate rule next to the live one, a paired comparison on equal terms.
// Usage: npx tsx scripts/eval-weekly.mts <tranco-top-1m.csv> [sampleSize] [--out <dir>]
//   --out <dir>  write only <dir>/summary.json (public aggregate) and <dir>/rows.json (per link,
//                private), as the weekly workflow does; without it, ml/eval-history/ and data/.
//   TRANCO_ID    the Tranco list ID of the downloaded file, stored with the result (optional).
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parse } from "tldts";
import { evalRow, type EvalRow } from "../src/lib/eval-record";
import { metricsOf, wilson } from "../src/lib/eval-stats";
import { runScan } from "../src/lib/scan";

const argv = process.argv.slice(2);
const outAt = argv.indexOf("--out");
const OUT = outAt === -1 ? null : argv[outAt + 1];
if (outAt !== -1 && !OUT) throw new Error("--out needs a directory");
const [trancoFile, sizeArg] = outAt === -1 ? argv : argv.filter((_, i) => i !== outAt && i !== outAt + 1);
const SIZE = Number(sizeArg ?? 100);
// Hard floor: the job fails only on a clear breakdown, because a weekly live set is noisy.
const MIN_RECALL_AT_50 = 0.3;
const MAX_FPR_AT_70 = 0.15;

function shuffle<T>(xs: T[], seed: number): T[] {
  const a = [...xs];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const today = new Date().toISOString().slice(0, 10);
const seed = Number(today.replace(/-/g, ""));

// Where the fresh phishing links come from. One place on purpose: another feed only needs a new
// name and address here, and the result names the source it was measured on.
const PHISHING_SOURCE = { name: "openphish", url: "https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt" };
const feedRes = await fetch(PHISHING_SOURCE.url);
if (!feedRes.ok) throw new Error(`${PHISHING_SOURCE.name}: HTTP ${feedRes.status}`);
// Only web addresses: anything else would fail the check of the stored rows (check-eval-rows.mjs).
const feedLines = (await feedRes.text()).split("\n").map((l) => l.trim()).filter((l) => /^https?:\/\//i.test(l));
if (!feedLines.length) throw new Error(`${PHISHING_SOURCE.name}: the feed is empty, no phishing links to measure`);
const seen = new Set<string>();
const phish = shuffle(feedLines, seed).filter((u) => {
  const d = parse(u, { allowPrivateDomains: true }).domain;
  if (!d || seen.has(d)) return false;
  seen.add(d);
  return true;
}).slice(0, SIZE);

const trancoText = readFileSync(trancoFile);
const trancoLines = trancoText.toString("utf8").split("\n").filter((l) => l.trim());
const tranco = trancoLines.slice(300_000).map((l) => l.split(",")[1]?.trim()).filter(Boolean) as string[];
const legit = shuffle(tranco, seed + 1).slice(0, SIZE).map((d) => `https://${d}`);

// Legitimate pages on hosting platforms, a set the Tranco sample cannot contain (see the file header).
const platform = readFileSync("scripts/data/legit-platform-pages.txt", "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

const rows: EvalRow[] = [];
for (const [set, urls] of [["phish", phish], ["legit", legit], ["platform", platform]] as const) {
  for (let i = 0; i < urls.length; i += 6) {
    await Promise.all(urls.slice(i, i + 6).map(async (url) => {
      try {
        const r = await runScan(url, { locale: "en", ai: false, intel: false }, () => {});
        rows.push(evalRow(set, url, r.layers, r.result));
      } catch {
        /* unparseable feed entry */
      }
    }));
  }
}

const p = rows.filter((r) => r.set === "phish");
const n = rows.filter((r) => r.set === "legit");
const metrics = metricsOf(p.map((r) => r.score), n.map((r) => r.score));
const candidate = metricsOf(p.map((r) => r.candidate), n.map((r) => r.candidate));

const date = today;
const pf = rows.filter((r) => r.set === "platform");
// Share of the platform pages rated suspicious (35+) or dangerous (70+); both should stay near zero.
const platformResult = {
  n: pf.length,
  suspicious: Number((pf.filter((r) => r.score >= 35).length / Math.max(pf.length, 1)).toFixed(3)),
  dangerous: Number((pf.filter((r) => r.score >= 70).length / Math.max(pf.length, 1)).toFixed(3)),
};
// What the run was measured on: the checksum of the Tranco file as loaded, and the size of the feed that day.
const trancoId = process.env.TRANCO_ID?.trim();
const sources = {
  legitimate: { name: "tranco", ...(trancoId && /^[A-Za-z0-9_-]{1,40}$/.test(trancoId) ? { id: trancoId } : {}), date, entries: trancoLines.length, sha256: createHash("sha256").update(trancoText).digest("hex") },
  phishing: { name: PHISHING_SOURCE.name, date, entries: feedLines.length },
};
const result = { date, sample: { phishing: p.length, legitimate: n.length }, metrics, candidate, platform: platformResult, sources };
if (OUT) {
  // The weekly workflow: the aggregate goes public through the branch eval-data, the rows only encrypted.
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/summary.json`, JSON.stringify(result, null, 2) + "\n");
  writeFileSync(`${OUT}/rows.json`, JSON.stringify({ date, rows }, null, 1) + "\n");
} else {
  mkdirSync("ml/eval-history", { recursive: true });
  mkdirSync("data/eval-rows", { recursive: true });
  writeFileSync(`ml/eval-history/${date}.json`, JSON.stringify(result, null, 2) + "\n");
  writeFileSync("ml/eval-history/latest.json", JSON.stringify(result, null, 2) + "\n");
  writeFileSync(`data/eval-rows/${date}.json`, JSON.stringify({ date, rows }, null, 1) + "\n");
}

const ci = (rate: number, total: number) => {
  const w = wilson(Math.round(rate * total), total);
  return `${Math.round(rate * 100)}% (${Math.round(w.low * 100)}–${Math.round(w.high * 100)})`;
};
const table = [
  `### Mailharpoon weekly evaluation (${date})`,
  `${p.length} fresh phishing URLs (${PHISHING_SOURCE.name}), ${n.length} legitimate domains, threat lists off. 95% Wilson intervals in brackets.`,
  "",
  "| Threshold | Phishing detected | False alarms | Candidate: detected | Candidate: false alarms |",
  "|---|---|---|---|---|",
  ...metrics.map((m, i) => `| ${m.threshold} | ${ci(m.recall, p.length)} | ${ci(m.fpr, n.length)} | ${ci(candidate[i].recall, p.length)} | ${ci(candidate[i].fpr, n.length)} |`),
  "",
  `Legitimate pages on hosting platforms (${pf.length}): ${Math.round(platformResult.suspicious * 100)}% at least suspicious, ${Math.round(platformResult.dangerous * 100)}% dangerous.`,
].join("\n");
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + "\n");

const at50 = metrics.find((m) => m.threshold === 50)!;
const at70 = metrics.find((m) => m.threshold === 70)!;
if (at50.recall < MIN_RECALL_AT_50 || at70.fpr > MAX_FPR_AT_70) {
  console.error(`Quality floor breached: recall@50=${at50.recall}, fpr@70=${at70.fpr}`);
  process.exit(1);
}
