// Builds src/lib/data/crux-popular.json, the popularity list of the live service, from the Chrome UX
// Report (CrUX, by Google, CC BY 4.0, see NOTICE.md), obtained from github.com/zakird/crux-top-lists.
// It replaces the bundled Tranco top 100k (legal review before the beta).
//
// Usage: npx tsx scripts/build-popular.mts <global YYYYMM.csv.gz> <de YYYYMM.csv.gz> <YYYYMM>
//   curl -fsSLO https://raw.githubusercontent.com/zakird/crux-top-lists/main/data/global/202611.csv.gz
//   curl -fsSL -o de.csv.gz https://raw.githubusercontent.com/zakird/crux-top-lists/main/data/country/de/202611.csv.gz
//
// Origins become registrable domains (public suffix list with private suffixes, as everywhere in the
// service); a domain listed in several buckets, globally or for Germany, keeps its best bucket. Only
// buckets up to 100,000 are kept, as the Tranco top 100k before. The file states its source, month,
// size and the SHA-256 of its list; src/lib/data/crux-popular.sha256 holds the same digest, and a test
// checks both, so the list is never fetched at build time and a changed list shows in review.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parse } from "tldts";

export const BUCKETS = [1000, 5000, 10000, 50000, 100000] as const;

const [globalFile, deFile, month] = process.argv.slice(2);
if (!globalFile || !deFile || !/^\d{6}$/.test(month ?? "")) {
  console.error("Usage: build-popular.mts <global.csv.gz> <de.csv.gz> <YYYYMM>");
  process.exit(1);
}

const best = new Map<string, number>();
for (const file of [globalFile, deFile]) {
  const raw = readFileSync(file);
  const text = (raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString("utf8");
  const [head, ...lines] = text.split("\n");
  const cols = head.split(",").map((c) => c.trim());
  const oi = cols.indexOf("origin");
  const ri = cols.indexOf("rank");
  if (oi < 0 || ri < 0) throw new Error(`${file}: no origin/rank columns`);
  for (const line of lines) {
    const f = line.split(",");
    const bucket = Number(f[ri]);
    if (!(BUCKETS as readonly number[]).includes(bucket)) continue;
    const d = parse(f[oi]?.trim() ?? "", { allowPrivateDomains: true }).domain;
    if (!d) continue;
    if (bucket < (best.get(d) ?? Infinity)) best.set(d, bucket);
  }
}

const buckets: Record<string, string> = {};
for (const b of BUCKETS) buckets[b] = [...best].filter(([, v]) => v === b).map(([d]) => d).sort().join("\n");
const listText = BUCKETS.map((b) => `${b}:${buckets[b]}`).join("\n");
const sha256 = createHash("sha256").update(listText).digest("hex");
const out = {
  source: "Chrome UX Report (CrUX) by Google, top origins global and Germany, via github.com/zakird/crux-top-lists",
  license: "CC BY 4.0",
  month,
  size: best.size,
  counts: Object.fromEntries(BUCKETS.map((b) => [b, buckets[b] ? buckets[b].split("\n").length : 0])),
  sha256,
  buckets,
};
writeFileSync("src/lib/data/crux-popular.json", JSON.stringify(out) + "\n");
writeFileSync("src/lib/data/crux-popular.sha256", `${sha256}  crux-popular list ${month}\n`);
console.log(`${best.size} domains, ${JSON.stringify(out.counts)}, sha256 ${sha256}`);
