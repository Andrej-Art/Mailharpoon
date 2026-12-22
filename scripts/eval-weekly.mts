// Weekly zero-day evaluation. No workflow of this repository runs it; it moves to the data repository.
// Fresh phishing URLs from phishunt.io (CC0) vs. random legitimate websites from the Chrome UX Report
// (CrUX, top origins visited from Germany, CC BY 4.0, see NOTICE.md) outside the bundled popularity
// list, with every threat list switched off, so it measures what the detector itself can do.
// Only freely usable sources (legal review before the beta): no OpenPhish and no Tranco list; the
// script stops if anything still asks them.
// Every link is stored with its score and signals (query strings, addresses and tokens removed),
// so errors can be inspected, weeks pooled and new fusion rules replayed on the same links.
// Per-link rows go to data/ (a checkout of the private data repository), the public repository
// only receives the aggregate figures.
// Each run also scores a candidate rule next to the live one, a paired comparison on equal terms.
// The ordinary websites respect robots.txt (src/lib/net/robots.ts); the result names the population
// ("free-sources-v1") and counts what was drawn, excluded and opened, since that changes the sample.
// Usage: npx tsx scripts/eval-weekly.mts <crux-country-list.csv> [sampleSize]
//        npx tsx scripts/eval-weekly.mts --links <links.jsonl> <out dir>
// With --links the links come from a ready list (the data repository's selection, after its exclusion module): no feed
// and no CrUX list are read, the robots.txt rule still holds for the ordinary websites, and the result goes to
// <out dir>/result.json and <out dir>/rows.json only (with the host each scan ended on, for the read step after the
// run); nothing is written to ml/eval-history or data/, and the quality floor does not fail the run.
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parse } from "tldts";
import { countOutcomes, evalRow, renderOutcome, unknownShare, type EvalRow, type RenderOutcome } from "../src/lib/eval-record";
import { metricsOf, wilson } from "../src/lib/eval-stats";
import { robotsChecker, UNREACHABLE, type RobotsVerdict, type Unreachable } from "../src/lib/net/robots";
import { popularRank } from "../src/lib/analyzers/reputation";
import { cruxOrigins, landedHost, parseLinkList } from "../src/lib/eval-sources";
import { runScan } from "../src/lib/scan";

// Sources the legal review ruled out for this evaluation: any request to them ends the run.
const RULED_OUT = (u: URL) =>
  /(^|\.)openphish\.com$/i.test(u.hostname) ||
  /(^|\.)tranco-list\.eu$/i.test(u.hostname) ||
  (u.hostname === "raw.githubusercontent.com" && /^\/openphish\//i.test(u.pathname));
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let u: URL | null = null;
  try {
    u = new URL(href);
  } catch {
    u = null;
  }
  if (u && RULED_OUT(u)) {
    console.error(`::error::request to a source ruled out for this evaluation (${u.hostname}); stopping`);
    process.exit(1);
  }
  return realFetch(input, init);
}) as typeof fetch;

// Registration and certificate lookups stay off in this batch run, also when it is started by hand.
if (process.env.MH_RDAP !== "off" || process.env.MH_CT !== "off") {
  console.error("::error::set MH_RDAP=off and MH_CT=off for the weekly evaluation");
  process.exit(1);
}

const argv = process.argv.slice(2);
const LIST_MODE = argv[0] === "--links";
const [cruxFile, sizeArg] = LIST_MODE ? [] : argv;
const [linksFile, outDir] = LIST_MODE ? argv.slice(1) : [];
if (LIST_MODE ? !linksFile || !outDir : !cruxFile || /tranco|top-1m/i.test(cruxFile)) {
  console.error("Usage: eval-weekly.mts <crux-country-list.csv> [sampleSize] (the Tranco list is ruled out)\n       eval-weekly.mts --links <links.jsonl> <out dir>");
  process.exit(1);
}
let listed: ReturnType<typeof parseLinkList> = [];
if (LIST_MODE) {
  try {
    listed = parseLinkList(readFileSync(linksFile, "utf8"));
  } catch (e) {
    console.error(`::error::${(e as Error).message}`);
    process.exit(1);
  }
}
const SIZE = LIST_MODE ? listed.filter((l) => l.set === "legit").length : Number(sizeArg ?? 100);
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
const CRUX_BUCKET = "1000000";
// The links of the default run: fresh phishing from phishunt.io and legitimate origins from the CrUX list.
async function drawLinks(): Promise<{ phish: string[]; crux: string[] }> {
  // phishunt.io: Terms of Service section 7 releases the data under CC0 1.0 (license list, 17.12.2026).
  const feedRes = await fetch("https://phishunt.io/feed.txt", { signal: AbortSignal.timeout(30_000), cache: "no-store" });
  if (!feedRes.ok) {
    console.error(`::error::phishunt.io feed answered ${feedRes.status}`);
    process.exit(1);
  }
  // At most 20 MB of feed text, so a broken or hostile answer cannot exhaust the runner.
  const FEED_MAX_BYTES = 20_000_000;
  if (Number(feedRes.headers.get("content-length") ?? 0) > FEED_MAX_BYTES) {
    console.error("::error::phishunt.io feed larger than 20 MB");
    process.exit(1);
  }
  const feedChunks: Uint8Array[] = [];
  let feedBytes = 0;
  for await (const chunk of feedRes.body as unknown as AsyncIterable<Uint8Array>) {
    feedBytes += chunk.byteLength;
    if (feedBytes > FEED_MAX_BYTES) {
      console.error("::error::phishunt.io feed larger than 20 MB");
      process.exit(1);
    }
    feedChunks.push(chunk);
  }
  const feed = Buffer.concat(feedChunks).toString("utf8");
  const seen = new Set<string>();
  const phish = shuffle(feed.split("\n").map((l) => l.trim()).filter((l) => /^https?:\/\//i.test(l)), seed).filter((u) => {
    const d = parse(u, { allowPrivateDomains: true }).domain;
    if (!d || seen.has(d)) return false;
    seen.add(d);
    return true;
  }).slice(0, SIZE);

  // CrUX lists origins in rank buckets (1000, 5000, 10000, 50000, 100000, 500000, 1000000). As before
  // with Tranco ranks 300,001 and lower, only the far end is drawn: the bucket 1,000,000 (ranks 500,001
  // to 1,000,000), one origin per registrable domain, none on the bundled popularity list.
  const crux = cruxOrigins(readFileSync(cruxFile, "utf8"), CRUX_BUCKET, (d) => popularRank(d) !== null);
  if (crux.length < SIZE * 3) {
    console.error(`::error::only ${crux.length} CrUX origins in bucket ${CRUX_BUCKET}; is ${cruxFile} a CrUX list?`);
    process.exit(1);
  }

  return { phish, crux };
}
const drawn = LIST_MODE
  ? { phish: listed.filter((l) => l.set === "phish").map((l) => l.url), crux: listed.filter((l) => l.set === "legit").map((l) => l.url) }
  : await drawLinks();
const { phish, crux } = drawn;

// Legitimate pages on hosting platforms, a set the CrUX sample cannot contain (see the file header).
const platform = LIST_MODE
  ? listed.filter((l) => l.set === "platform").map((l) => l.url)
  : readFileSync("scripts/data/legit-platform-pages.txt", "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

// The ordinary websites (legit, platform) respect robots.txt (src/lib/net/robots.ts): a page whose
// path is disallowed for "mailharpoon" or "*", or whose robots.txt does not answer (RFC 9309: complete
// disallow), is not opened. Legitimate websites are drawn from the CrUX list until SIZE are allowed;
// the platform pages are a fixed list and are only counted. Phishing links from the feed are not
// checked. "free-sources-v1": phishunt.io and CrUX instead of OpenPhish and Tranco, robots.txt as in
// "robots-allowed-v1"; not comparable with earlier runs, so every result names it and counts what
// was drawn, excluded and opened.
const POPULATION = LIST_MODE ? "data-repository-list-v1" : "free-sources-v1";
const SOURCES = LIST_MODE
  ? { phishing: "ready list of the data repository", legitimate: "ready list of the data repository" }
  : { phishing: "phishunt.io (CC0 1.0)", legitimate: `Chrome UX Report, Germany, rank bucket ${CRUX_BUCKET} (CC BY 4.0)` };
// Bounds for the robots.txt phase, so the job stays within its time limit: at most 300 domains drawn
// and 10 minutes for the whole phase; whatever is allowed by then is measured, and the report warns.
const MAX_DRAWN = LIST_MODE ? SIZE : SIZE * 3;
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
// A ready list is measured as listed (its order is the data repository's); the default run draws at random.
const legitPool = LIST_MODE ? crux : shuffle(crux, seed + 1);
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
const outcomes: Record<EvalRow["set"], RenderOutcome[]> = { phish: [], legit: [], platform: [] };
// With a ready list: the host each scan ended on, per row, for the data repository's read step after the run.
const landed: (string | null)[] = [];
for (const [set, urls] of [["phish", phish], ["legit", legitAllowed], ["platform", platformAllowed]] as const) {
  for (let i = 0; i < urls.length; i += 6) {
    await Promise.all(urls.slice(i, i + 6).map(async (url) => {
      try {
        const r = await runScan(url, { locale: "en", ai: false, intel: false }, () => {});
        rows.push(evalRow(set, url, r.layers, r.result));
        landed.push(landedHost(r.layers));
        outcomes[set].push(renderOutcome(r.layers));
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
// For the site (methodology review of #75): n, date and the 95% Wilson interval per threshold, and
// what the figures do not show yet.
const round3 = (x: number) => Math.round(x * 1000) / 1000;
const intervals = metrics.map((m) => {
  const r = wilson(Math.round(m.recall * p.length), p.length);
  const f = wilson(Math.round(m.fpr * n.length), n.length);
  return { threshold: m.threshold, recall: { low: round3(r.low), high: round3(r.high) }, fpr: { low: round3(f.low), high: round3(f.high) } };
});
const notes = [
  `single run, new population (${POPULATION}), not comparable with earlier runs`,
  "Phishing domains may overlap with training data; not checked.",
  "Break in the series from Mailharpoon#104 and #105 on: the browser check waits for the page a visitor ends on and otherwise ends as not_loaded; when it runs out of time, the page counts as not read either. Detection and false alarms are not comparable with runs before it, and no run before it counted not_loaded.",
];
// How the browser checks ended: read, read only at the second try, with frames that did not answer, or not at all.
const browser = { phish: countOutcomes(outcomes.phish), legit: countOutcomes(outcomes.legit), platform: countOutcomes(outcomes.platform) };
// Links without a verdict: they count as not flagged in the rates above, so their share stands next to them.
const unknown = { phish: unknownShare(p), legit: unknownShare(n), platform: unknownShare(pf) };
// The state of this repository that was measured, not the one of a repository that calls the script.
const commit = (() => {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: import.meta.dirname, encoding: "utf8" }).trim();
  } catch {
    return null;
  }
})();
const result = { date, commit, population: POPULATION, sources: SOURCES, sample: { phishing: p.length, legitimate: n.length }, metrics, intervals, notes, candidate, platform: platformResult, robots: robotsCounts, browser, unknown };
if (LIST_MODE) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}/result.json`, JSON.stringify(result, null, 2) + "\n");
  writeFileSync(`${outDir}/rows.json`, JSON.stringify({ date, rows: rows.map((r, i) => ({ ...r, final_host: landed[i] })) }, null, 1) + "\n");
} else {
  mkdirSync("ml/eval-history", { recursive: true });
  mkdirSync("data/eval-rows", { recursive: true });
  writeFileSync(`ml/eval-history/${date}.json`, JSON.stringify(result, null, 2) + "\n");
  // The site reads this copy, so every weekly commit updates the published figures.
  writeFileSync("ml/eval-history/latest.json", JSON.stringify(result, null, 2) + "\n");
  writeFileSync(`data/eval-rows/${date}.json`, JSON.stringify({ date, rows }, null, 1) + "\n");
}

const ci = (rate: number, total: number) => {
  const w = wilson(Math.round(rate * total), total);
  return `${Math.round(rate * 100)}% (${Math.round(w.low * 100)}–${Math.round(w.high * 100)})`;
};
const table = [
  `### Mailharpoon weekly evaluation (${date})`,
  `${p.length} fresh phishing URLs (${SOURCES.phishing}), ${n.length} legitimate websites (${SOURCES.legitimate}), threat lists off. 95% Wilson intervals in brackets.`,
  "",
  "| Threshold | Phishing detected | False alarms | Candidate: detected | Candidate: false alarms |",
  "|---|---|---|---|---|",
  ...metrics.map((m, i) => `| ${m.threshold} | ${ci(m.recall, p.length)} | ${ci(m.fpr, n.length)} | ${ci(candidate[i].recall, p.length)} | ${ci(candidate[i].fpr, n.length)} |`),
  "",
  `Legitimate pages on hosting platforms (${pf.length}): ${Math.round(platformResult.suspicious * 100)}% at least suspicious, ${Math.round(platformResult.dangerous * 100)}% dangerous.`,
  "",
  `Without a verdict: ${(["phish", "legit", "platform"] as const).map((k) => `${k} ${unknown[k].unknown} of ${unknown[k].n}, ${ci(unknown[k].rate, unknown[k].n)}`).join("; ")}.`,
  "",
  ...(robotsWarning ? [`**Warning:** ${robotsWarning}`, ""] : []),
  LIST_MODE
    ? `Population: ${POPULATION} (ready list of the data repository, websites whose robots.txt lets us in).`
    : `Population: ${POPULATION} (phishunt.io and CrUX, websites whose robots.txt lets us in); not comparable with earlier runs, which used OpenPhish and the Tranco list.`,
  ...notes.slice(1),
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
if (!LIST_MODE && (at50.recall < MIN_RECALL_AT_50 || at70.fpr > MAX_FPR_AT_70)) {
  console.error(`Quality floor breached: recall@50=${at50.recall}, fpr@70=${at70.fpr}`);
  process.exit(1);
}
