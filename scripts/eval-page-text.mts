// Live check of the page text model, without AI and without threat lists, run by
// .github/workflows/page-text-eval.yml. Each link is scanned once; the same layers are then fused
// without the pagemodel layer, with the page model alone (as live today) and with the page text
// model mixed in at several shares, so every variant sees exactly the same pages.
// Groups: fresh OpenPhish phishing (one link per domain), random CrUX websites (Germany, bucket 1,000,000),
// the curated genuine platform pages and genuine login pages of brands.
// Prints aggregate figures only: no link, domain or page content leaves this script.
// Usage: npx tsx scripts/eval-page-text.mts <crux-country-list.csv> [N per group]
import { readFileSync } from "node:fs";
import { parse } from "tldts";
import { fuse } from "../src/lib/analyzers/fusion";
import { pageModelWeight, type PageModelData } from "../src/lib/analyzers/page-model";
import { pageTextModelReady } from "../src/lib/analyzers/page-text-model";
import type { LayerResult } from "../src/lib/analyzers/types";
import { popularRank } from "../src/lib/analyzers/reputation";
import { cruxOrigins } from "../src/lib/eval-sources";
import { runScan } from "../src/lib/scan";

let socketErrors = 0;
process.on("uncaughtException", () => void socketErrors++);
process.on("unhandledRejection", () => void socketErrors++);

// Score the page text model in every scan, whatever share the live scanner mixes in.
process.env.MH_PAGE_TEXT_SCORE = "1";
delete process.env.PAGE_TEXT_MIX;

const [cruxFile, nArg] = process.argv.slice(2);
const N = Number(nArg ?? 100);
const MIXES = [0.25, 0.5, 0.75, 1];
if (!pageTextModelReady()) {
  console.log("No page text model shipped (placeholder); nothing to measure.");
  process.exit(1);
}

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
const seed = Number(process.env.SEED || 0) || Number(new Date().toISOString().slice(0, 10).replace(/-/g, "")) + 41;
const reg = (u: string) => parse(u, { allowPrivateDomains: true }).domain ?? "";
const list = (f: string) => readFileSync(f, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

// OpenPhish may not be used for detection, product development or measurements (legal review,
// December 2026); the weekly evaluation uses phishunt.io instead (scripts/eval-weekly.mts).
function ruledOut(): void {
  console.error("::error::this tool drew its phishing links from the OpenPhish feed, which is ruled out; switch it to phishunt.io like scripts/eval-weekly.mts before running it");
  process.exit(1);
}
ruledOut();
const feed: string = "";
const seen = new Set<string>();
const phish = shuffle(feed.split("\n").map((l) => l.trim()).filter(Boolean), seed)
  .filter((u) => {
    const d = reg(u);
    if (!d || seen.has(d)) return false;
    seen.add(d);
    return true;
  })
  .slice(0, N);
const crux = cruxOrigins(readFileSync(cruxFile, "utf8"), "1000000", (d) => popularRank(d) !== null);
const legit = shuffle(crux, seed + 1).slice(0, N);
const groups: [string, string[]][] = [
  ["phish", phish],
  ["legit", legit],
  ["platform", list("scripts/data/legit-platform-pages.txt")],
  ["brand", list("scripts/data/legit-brand-logins.txt")],
];

const logit = (p: number) => Math.log(Math.min(Math.max(p, 1e-6), 1 - 1e-6) / (1 - Math.min(Math.max(p, 1e-6), 1 - 1e-6)));
type Row = { set: string; loaded: boolean; fp: number | null; tp: number | null; scores: Record<string, number> };
const rows: Row[] = [];
let failed = 0;

function variant(layers: LayerResult[], m: number | "none"): number {
  if (m === "none") return fuse(layers.filter((l) => l.layer !== "pagemodel")).score;
  return fuse(
    layers.map((l) => {
      if (l.layer !== "pagemodel" || l.status !== "ok") return l;
      const d = l.data as PageModelData;
      const z = d.textProbability === null ? logit(d.featureProbability) : (1 - m) * logit(d.featureProbability) + m * logit(d.textProbability);
      const w = Number(pageModelWeight(z).toFixed(2));
      return { ...l, signals: l.signals.map((s) => ({ ...s, id: w >= 0 ? "ml_page" : "ml_page_ordinary", weight: w })) };
    }),
  ).score;
}

for (const [set, urls] of groups) {
  for (let i = 0; i < urls.length; i += 4) {
    await Promise.all(
      urls.slice(i, i + 4).map(async (url) => {
        try {
          const r = await runScan(url, { locale: "en", ai: false, intel: false }, () => {});
          const pm = r.layers.find((l) => l.layer === "pagemodel");
          const d = pm?.status === "ok" ? (pm.data as PageModelData) : null;
          const scores: Record<string, number> = { none: variant(r.layers, "none"), page_model: variant(r.layers, 0) };
          for (const m of MIXES) scores[`mix_${m}`] = variant(r.layers, m);
          rows.push({ set, loaded: Boolean(d), fp: d?.featureProbability ?? null, tp: d?.textProbability ?? null, scores });
        } catch {
          failed++;
        }
      }),
    );
  }
}

// ---- aggregate report -----------------------------------------------------------------------
const auc = (pos: number[], neg: number[]) => {
  if (!pos.length || !neg.length) return NaN;
  let s = 0;
  for (const p of pos) for (const n of neg) s += p > n ? 1 : p === n ? 0.5 : 0;
  return s / (pos.length * neg.length);
};
const pct = (xs: Row[], f: (r: Row) => boolean) => (xs.length ? `${Math.round((100 * xs.filter(f).length) / xs.length)} %` : "-");
const variants = ["none", "page_model", ...MIXES.map((m) => `mix_${m}`)];
const sets = ["phish", "legit", "platform", "brand"];
const by = (s: string, xs = rows) => xs.filter((r) => r.set === s);

function table(title: string, xs: Row[]) {
  console.log(`\n### ${title}\n`);
  console.log(`Links: ${sets.map((s) => `${s} ${by(s, xs).length}`).join(", ")}\n`);
  console.log("| Variante | Phishing ≥ verdächtig | Phishing gefährlich | CrUX ≥ verdächtig | CrUX gefährlich | Plattform ≥ verdächtig | Plattform gefährlich | Marken-Login ≥ verdächtig | Marken-Login gefährlich | ROC-AUC Phishing gegen alle echten |");
  console.log("|---|---|---|---|---|---|---|---|---|---|");
  for (const v of variants) {
    const cells = sets.flatMap((s) => [pct(by(s, xs), (r) => r.scores[v] >= 35), pct(by(s, xs), (r) => r.scores[v] >= 70)]);
    const a = auc(by("phish", xs).map((r) => r.scores[v]), xs.filter((r) => r.set !== "phish").map((r) => r.scores[v]));
    console.log(`| ${v} | ${cells.join(" | ")} | ${a.toFixed(3)} |`);
  }
}

console.log(`## Page text model, live check ${new Date().toISOString().slice(0, 10)} (seed ${seed})`);
console.log(`\nScanned ${rows.length}, failed ${failed}, caught socket errors ${socketErrors}. Without AI, threat lists off. Thresholds: suspicious 35, dangerous 70.`);
console.log("Variants: none = without pagemodel layer; page_model = as live today; mix_m = share m of the page text model in the mixed log-odds.");
table("All links", rows);
table("Links whose page loaded", rows.filter((r) => r.loaded));
const read = rows.filter((r) => r.loaded && r.tp !== null && r.fp !== null);
console.log("\n### The two models alone, on pages they read\n");
console.log("| Modell | ROC-AUC Phishing gegen CrUX | gegen Plattform | gegen Marken-Login | gegen alle echten | Phishing ≥ 0,5 | CrUX ≥ 0,5 | Plattform ≥ 0,5 | Marken-Login ≥ 0,5 |");
console.log("|---|---|---|---|---|---|---|---|---|");
for (const [name, k] of [["Seitenmodell (Merkmale)", "fp"], ["Seitentext-Modell", "tp"]] as const) {
  const v = (s: string) => by(s, read).map((r) => r[k] as number);
  const real = read.filter((r) => r.set !== "phish").map((r) => r[k] as number);
  console.log(
    `| ${name} | ${auc(v("phish"), v("legit")).toFixed(3)} | ${auc(v("phish"), v("platform")).toFixed(3)} | ${auc(v("phish"), v("brand")).toFixed(3)} | ${auc(v("phish"), real).toFixed(3)} | ${sets.map((s) => pct(by(s, read), (r) => (r[k] as number) >= 0.5)).join(" | ")} |`,
  );
}
process.exit(0);
