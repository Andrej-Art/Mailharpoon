// Weekly zero-day evaluation, run by .github/workflows/weekly-eval.yml.
// Fresh OpenPhish URLs vs. random legitimate domains outside the bundled popularity list,
// with every threat list switched off, so it measures what the detector itself can do.
// Every link is stored with its score and signals (query strings, addresses and tokens removed),
// so errors can be inspected, weeks pooled and new fusion rules replayed on the same links.
// Per-link rows go to data/ (a checkout of the private data repository), the public repository
// only receives the aggregate figures.
// Each run also scores a candidate rule next to the live one, a paired comparison on equal terms.
// The ordinary websites respect robots.txt (src/lib/net/robots.ts); the result names the population
// ("robots-allowed-v1") and counts what was drawn, excluded and opened, since that changes the sample.
// Usage: npx tsx scripts/eval-weekly.mts <tranco-top-1m.csv> [sampleSize]
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parse } from "tldts";
import { evalRow, type EvalRow } from "../src/lib/eval-record";
import { metricsOf, wilson } from "../src/lib/eval-stats";
import { robotsChecker, UNREACHABLE, type RobotsVerdict, type Unreachable } from "../src/lib/net/robots";
import { runScan } from "../src/lib/scan";

const [trancoFile, sizeArg] = process.argv.slice(2);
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

const seed = Number(new Date().toISOString().slice(0, 10).replace(/-/g, ""));
const feed = await (await fetch("https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt")).text();
const seen = new Set<string>();
const phish = shuffle(feed.split("\n").map((l) => l.trim()).filter(Boolean), seed).filter((u) => {
  const d = parse(u, { allowPrivateDomains: true }).domain;
  if (!d || seen.has(d)) return false;
  seen.add(d);
  return true;
}).slice(0, SIZE);

const tranco = readFileSync(trancoFile, "utf8").split("\n").slice(300_000).map((l) => l.split(",")[1]?.trim()).filter(Boolean) as string[];

// Legitimate pages on hosting platforms, a set the Tranco sample cannot contain (see the file header).
const platform = readFileSync("scripts/data/legit-platform-pages.txt", "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

// The ordinary websites (legit, platform) respect robots.txt (src/lib/net/robots.ts): a page whose
// path is disallowed for "mailharpoon" or "*", or whose robots.txt does not answer (RFC 9309: complete
// disallow), is not opened. Legitimate domains are drawn from the Tranco list until SIZE are allowed;
// the platform pages are a fixed list and are only counted. Phishing links from the feed are not
// checked. Leaving pages out changes the legitimate population ("robots-allowed-v1"), so every
// result names it and counts what was drawn, excluded and opened.
const POPULATION = "robots-allowed-v1";
// Bounds for the robots.txt phase, so the job stays within its time limit: at most 300 domains drawn
// and 10 minutes for the whole phase; whatever is allowed by then is measured, and the report warns.
const MAX_DRAWN = SIZE * 3;
const ROBOTS_BUDGET_MS = 10 * 60_000;
const robotsDeadline = Date.now() + ROBOTS_BUDGET_MS;
const robots = robotsChecker("mailharpoon");
type Counts = { drawn: number; disallowed: number; opened: number } & Record<Unreachable, number>;
const counts = (): Counts => ({ drawn: 0, disallowed: 0, opened: 0, ...Object.fromEntries(UNREACHABLE.map((k) => [k, 0])) }) as Counts;
const robotsCounts = { legit: counts(), platform: counts() };
async function judge(set: "legit" | "platform", urls: string[]): Promise<string[]> {
  const verdicts = await Promise.all(urls.map((u) => robots(u).catch((): RobotsVerdict => "unreachable:connection")));
  const c = robotsCounts[set];
  c.drawn += urls.length;
  verdicts.forEach((v) => v !== "allowed" && c[v]++);
  return urls.filter((_, i) => verdicts[i] === "allowed");
}
// The fixed platform list first; the time budget then bounds how long legitimate domains are drawn.
const platformAllowed = await judge("platform", platform);
const legitPool = shuffle(tranco, seed + 1).map((d) => `https://${d}`);
const legitAllowed: string[] = [];
for (let at = 0; legitAllowed.length < SIZE && at < Math.min(legitPool.length, MAX_DRAWN) && Date.now() < robotsDeadline; ) {
  const batch = legitPool.slice(at, at + (SIZE - legitAllowed.length));
  at += batch.length;
  legitAllowed.push(...(await judge("legit", batch)));
}
robotsCounts.legit.opened = legitAllowed.length;
const robotsWarning =
  legitAllowed.length < SIZE
    ? `Only ${legitAllowed.length} of ${SIZE} legitimate domains allowed by robots.txt (${Date.now() >= robotsDeadline ? "time budget of the robots.txt phase used up" : `limit of ${MAX_DRAWN} drawn reached`}); the false alarm rate rests on fewer websites.`
    : null;
robotsCounts.platform.opened = platformAllowed.length;

const rows: EvalRow[] = [];
for (const [set, urls] of [["phish", phish], ["legit", legitAllowed], ["platform", platformAllowed]] as const) {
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

const date = new Date().toISOString().slice(0, 10);
const pf = rows.filter((r) => r.set === "platform");
// Share of the platform pages rated suspicious (35+) or dangerous (70+); both should stay near zero.
const platformResult = {
  n: pf.length,
  suspicious: Number((pf.filter((r) => r.score >= 35).length / Math.max(pf.length, 1)).toFixed(3)),
  dangerous: Number((pf.filter((r) => r.score >= 70).length / Math.max(pf.length, 1)).toFixed(3)),
};
// population: which legitimate websites the false alarm rate is measured on; robots: per set, how
// many were drawn, excluded by robots.txt (disallowed, or unreachable by reason) and opened.
const result = { date, population: POPULATION, sample: { phishing: p.length, legitimate: n.length }, metrics, candidate, platform: platformResult, robots: robotsCounts };
mkdirSync("ml/eval-history", { recursive: true });
mkdirSync("data/eval-rows", { recursive: true });
writeFileSync(`ml/eval-history/${date}.json`, JSON.stringify(result, null, 2) + "\n");
// The site reads this copy, so every weekly commit updates the published figures.
writeFileSync("ml/eval-history/latest.json", JSON.stringify(result, null, 2) + "\n");
writeFileSync(`data/eval-rows/${date}.json`, JSON.stringify({ date, rows }, null, 1) + "\n");

const ci = (rate: number, total: number) => {
  const w = wilson(Math.round(rate * total), total);
  return `${Math.round(rate * 100)}% (${Math.round(w.low * 100)}–${Math.round(w.high * 100)})`;
};
const table = [
  `### Mailharpoon weekly evaluation (${date})`,
  `${p.length} fresh phishing URLs, ${n.length} legitimate domains, threat lists off. 95% Wilson intervals in brackets.`,
  "",
  "| Threshold | Phishing detected | False alarms | Candidate: detected | Candidate: false alarms |",
  "|---|---|---|---|---|",
  ...metrics.map((m, i) => `| ${m.threshold} | ${ci(m.recall, p.length)} | ${ci(m.fpr, n.length)} | ${ci(candidate[i].recall, p.length)} | ${ci(candidate[i].fpr, n.length)} |`),
  "",
  `Legitimate pages on hosting platforms (${pf.length}): ${Math.round(platformResult.suspicious * 100)}% at least suspicious, ${Math.round(platformResult.dangerous * 100)}% dangerous.`,
  "",
  ...(robotsWarning ? [`**Warning:** ${robotsWarning}`, ""] : []),
  `Population of the legitimate set: ${POPULATION} (websites whose robots.txt lets us in); not directly comparable with earlier runs, which opened every drawn website.`,
  ...(["legit", "platform"] as const).map((k) => {
    const c = robotsCounts[k];
    return `robots.txt, ${k}: drawn ${c.drawn}, disallowed ${c.disallowed}, unreachable dns ${c["unreachable:dns"]} / connection ${c["unreachable:connection"]} / timeout ${c["unreachable:timeout"]} / 5xx ${c["unreachable:5xx"]} / not text ${c["unreachable:content"]}, opened ${c.opened}.`;
  }),
].join("\n");
console.log(table);
if (robotsWarning) console.log(`::warning::${robotsWarning}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + "\n");

const at50 = metrics.find((m) => m.threshold === 50)!;
const at70 = metrics.find((m) => m.threshold === 70)!;
if (at50.recall < MIN_RECALL_AT_50 || at70.fpr > MAX_FPR_AT_70) {
  console.error(`Quality floor breached: recall@50=${at50.recall}, fpr@70=${at70.fpr}`);
  process.exit(1);
}
