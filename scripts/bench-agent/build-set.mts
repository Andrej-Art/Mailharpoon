// Builds the link set for the agent benchmark at run time, because phishing pages live for hours.
//   npx tsx scripts/bench-agent/build-set.mts --crux crux-de.csv --size 50 --out set.json
// Sets: fresh OpenPhish links (one per registrable domain, only pages that still answer), random
// legitimate home pages from the CrUX list (Germany, rank bucket 1,000,000, none on the bundled list), official login pages of often imitated
// brands, and legitimate pages on hosting platforms. Every link is probed once; "live" means it
// answered with a status below 400.
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "tldts";
import { popularRank } from "../../src/lib/analyzers/reputation";
import { cruxOrigins } from "../../src/lib/eval-sources";
import { safeFetch } from "../../src/lib/net/safe-fetch";

const args = process.argv.slice(2);
const opt = (name: string, dflt?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const SIZE = Number(opt("size", "50"));
const OUT = opt("out", "set.json")!;
const CRUX = opt("crux");
const seed = Number(opt("seed", new Date().toISOString().slice(0, 10).replace(/-/g, "")));

function shuffle<T>(xs: T[], s0: number): T[] {
  const a = [...xs];
  let s = s0;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const lines = (file: string) => readFileSync(file, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

async function probe(urls: string[], concurrency = 12): Promise<Map<string, boolean>> {
  const live = new Map<string, boolean>();
  let i = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (i < urls.length) {
        const url = urls[i++];
        const r = await safeFetch(url, { timeoutMs: 10_000 });
        live.set(url, r.ok && (r.status ?? 999) < 400);
      }
    }),
  );
  return live;
}

interface Item {
  set: string;
  label: 0 | 1;
  url: string;
  live: boolean;
}

const items: Item[] = [];

// Fresh phishing: oversample, keep the first SIZE that still answer.
// OpenPhish may not be used for detection, product development or measurements (legal review,
// December 2026); the weekly evaluation uses phishunt.io instead (scripts/eval-weekly.mts).
function ruledOut(): void {
  console.error("::error::this tool drew its phishing links from the OpenPhish feed, which is ruled out; switch it to phishunt.io like scripts/eval-weekly.mts before running it");
  process.exit(1);
}
ruledOut();
const feed: string = "";
const seen = new Set<string>();
const candidates = shuffle(feed.split("\n").map((l) => l.trim()).filter((l) => /^https?:\/\//.test(l)), seed).filter((u) => {
  const d = parse(u, { allowPrivateDomains: true }).domain;
  if (!d || seen.has(d)) return false;
  seen.add(d);
  return true;
});
// At most ten candidates per wanted link, so a feed full of dead pages cannot stall the build.
for (let i = 0; i < Math.min(candidates.length, SIZE * 10) && items.length < SIZE; i += SIZE) {
  const batch = candidates.slice(i, i + SIZE);
  const live = await probe(batch);
  for (const url of batch) if (live.get(url) && items.length < SIZE) items.push({ set: "phish_openphish_fresh", label: 1, url, live: true });
}
console.error(`phishing: ${items.length} live of ${candidates.length} candidates`);

const legit: Omit<Item, "live">[] = [];
if (CRUX) {
  const tail = cruxOrigins(readFileSync(CRUX, "utf8"), "1000000", (d) => popularRank(d) !== null);
  legit.push(...shuffle(tail, seed + 1).slice(0, SIZE).map((url) => ({ set: "legit_crux_tail_home", label: 0 as const, url })));
} else console.error("no --crux file: skipping random legitimate home pages");
const half = Math.max(1, Math.ceil(SIZE / 2));
legit.push(...shuffle(lines("scripts/data/legit-brand-logins.txt"), seed + 2).slice(0, half).map((url) => ({ set: "legit_brand_logins", label: 0 as const, url })));
legit.push(...shuffle(lines("scripts/data/legit-platform-pages.txt"), seed + 3).slice(0, half).map((url) => ({ set: "legit_platform_pages", label: 0 as const, url })));
const live = await probe(legit.map((l) => l.url));
items.push(...legit.map((l) => ({ ...l, live: live.get(l.url) ?? false })));

writeFileSync(OUT, JSON.stringify({ built: new Date().toISOString(), seed, items: shuffle(items, seed + 4) }, null, 1));
const count = (f: (x: Item) => boolean) => items.filter(f).length;
console.error(`wrote ${OUT}: ${items.length} links, ${count((x) => x.label === 1)} phishing, ${count((x) => x.label === 0)} legitimate (${count((x) => x.label === 0 && x.live)} live)`);
