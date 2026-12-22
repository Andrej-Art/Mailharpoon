// Turns pages into the token text of the page text model (src/lib/analyzers/page-text.ts), for
// training in ml/train_page_text.py. Reads JSON lines {id, url, html, ...} and writes
// {id, tokens, domain} plus every other field except html and url; domain is a hash of the
// registrable domain (as in the crawl rows), to keep sites apart. Runs without network.
// Usage: npx tsx scripts/page-text-dump.mts <in.jsonl> <out.jsonl>
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { parse } from "tldts";
import { createInterface } from "node:readline";
import { pageTextTokens } from "../src/lib/analyzers/page-text";

const [input, output] = process.argv.slice(2);
const out = createWriteStream(output);
let n = 0;
for await (const line of createInterface({ input: createReadStream(input), crlfDelay: Infinity })) {
  if (!line.trim()) continue;
  const { html, url, ...rest } = JSON.parse(line) as { html?: string; url?: string; [k: string]: unknown };
  const base = url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? `https://${url}` : url;
  let tokens = "";
  try {
    tokens = pageTextTokens((html ?? "").slice(0, 2_000_000), base ?? "https://invalid.invalid/");
  } catch {}
  let site = "";
  try {
    const h = new URL(base ?? "").hostname;
    site = parse(h, { allowPrivateDomains: true }).domain ?? h;
  } catch {}
  const domain = site ? createHash("sha256").update(site).digest("hex").slice(0, 16) : "";
  if (!out.write(JSON.stringify({ ...rest, domain, tokens }) + "\n")) await new Promise<void>((r) => out.once("drain", () => r()));
  if (++n % 2000 === 0) console.error(n);
}
out.end();
console.error(`done ${n}`);
