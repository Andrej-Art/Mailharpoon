// Builds src/lib/data/crux-popular.json, the popularity list of the live service, from the Chrome UX
// Report (CrUX, by Google, CC BY 4.0, see NOTICE.md), obtained from github.com/zakird/crux-top-lists.
// It replaces the bundled Tranco top 100k (legal review before the beta).
//
// Usage: npx tsx scripts/build-popular.mts <commit of zakird/crux-top-lists> <YYYYMM> [new-top10k.txt]
//   git ls-remote https://github.com/zakird/crux-top-lists refs/heads/main   (the commit to pin)
//
// Supply chain (security review of #77): both lists are fetched from that commit, never from main,
// and the file records the commit and the SHA-256 of each .csv.gz. The optional third argument gets
// the domains newly in the buckets up to 10,000 compared with the current file; they receive the
// strongest trust, so a reviewer looks at them. Keep that file private (data repository), not here.
//
// Origins become registrable domains (public suffix list with private suffixes, as everywhere in the
// service); a domain listed in several buckets, globally or for Germany, keeps its best bucket. Only
// buckets up to 100,000 are kept, as the Tranco top 100k before. The file states its source, month,
// size and the SHA-256 of its list; src/lib/data/crux-popular.sha256 holds the same digest, and a test
// checks both, so the list is never fetched at build time and a changed list shows in review.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parse } from "tldts";

export const BUCKETS = [1000, 5000, 10000, 50000, 100000] as const;
const OUT = "src/lib/data/crux-popular.json";

const [commit, month, newTop10kFile] = process.argv.slice(2);
if (!/^[0-9a-f]{40}$/.test(commit ?? "") || !/^\d{6}$/.test(month ?? "")) {
  console.error("Usage: build-popular.mts <40-hex commit> <YYYYMM> [new-top10k.txt]");
  process.exit(1);
}
const base = `https://raw.githubusercontent.com/zakird/crux-top-lists/${commit}/data`;
const files = { global: `${base}/global/${month}.csv.gz`, de: `${base}/country/de/${month}.csv.gz` };
const fileSha: Record<string, string> = {};
const texts: string[] = [];
for (const [name, url] of Object.entries(files)) {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const raw = Buffer.from(await res.arrayBuffer());
  if (raw.length > 100_000_000) throw new Error(`${url}: larger than 100 MB`);
  fileSha[name] = createHash("sha256").update(raw).digest("hex");
  texts.push(gunzipSync(raw, { maxOutputLength: 300_000_000 }).toString("utf8"));
}

const best = new Map<string, number>();
for (const [i, text] of texts.entries()) {
  const file = Object.keys(files)[i];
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
const previous = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, "utf8")) as { buckets: Record<string, string> }) : null;
if (newTop10kFile) {
  const before = new Set(["1000", "5000", "10000"].flatMap((b) => previous?.buckets[b]?.split("\n") ?? []));
  const added = [...best].filter(([d, v]) => v <= 10_000 && !before.has(d)).map(([d, v]) => `${v}\t${d}`).sort();
  writeFileSync(newTop10kFile, added.join("\n") + "\n");
  console.log(`${added.length} domains newly in the buckets up to 10,000 -> ${newTop10kFile} (keep private, review them)`);
}
const out = {
  source: "Chrome UX Report (CrUX) by Google, top origins worldwide and visited from Germany",
  source_url: "https://developer.chrome.com/docs/crux",
  license: "CC BY 4.0",
  license_url: "https://creativecommons.org/licenses/by/4.0/",
  changes: "origins reduced to registrable domains, global and German lists merged with the best rank bucket per domain, only buckets up to 100,000 kept (scripts/build-popular.mts)",
  obtained_from: { repository: "https://github.com/zakird/crux-top-lists", commit, files: Object.fromEntries(Object.entries(files).map(([k, u]) => [k, { url: u, sha256: fileSha[k] }])) },
  month,
  size: best.size,
  counts: Object.fromEntries(BUCKETS.map((b) => [b, buckets[b] ? buckets[b].split("\n").length : 0])),
  sha256,
  buckets,
};
writeFileSync(OUT, JSON.stringify(out) + "\n");
writeFileSync("src/lib/data/crux-popular.sha256", `${sha256}  crux-popular list ${month}\n`);
console.log(`${best.size} domains, ${JSON.stringify(out.counts)}, sha256 ${sha256}`);
