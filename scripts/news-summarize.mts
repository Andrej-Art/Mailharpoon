// Summarises news items with a local open model (Ollama) and stores them for the news page.
// Run by .github/workflows/news.yml on a CPU runner; also works against Ollama on any machine.
// Usage: npx tsx scripts/news-summarize.mts <news-summaries.json> [--limit N] [--minutes M] [--redo] [--items items.json]
//        npx tsx scripts/news-summarize.mts --dump-items items.json
//   --minutes     start no new item after M minutes (a slow model on a CPU runner within the job limit)
//   --redo        also rewrite stored summaries made by another model (new items first)
//   --items       summarise these feed items instead of fetching the feeds (model comparisons)
//   --dump-items  write the current candidates to a file and stop
// Env: OLLAMA_HOST (default http://127.0.0.1:11434), NEWS_MODEL (default: DEFAULT_NEWS_MODEL).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fetchFeed, type FeedItem } from "../src/lib/news/feeds";
import { pickCandidates } from "../src/lib/news/news";
import { NEWS_SOURCES } from "../src/lib/news/sources";
import { DEFAULT_NEWS_MODEL, summarize, type SummaryStore } from "../src/lib/news/summarize";

const args = process.argv.slice(2);
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const LIMIT = Number(opt("--limit") ?? Infinity);
const deadline = Date.now() + Number(opt("--minutes") ?? Infinity) * 60_000;
// Older summaries are dropped; the page shows items of the last 14 days only.
const KEEP_DAYS = 30;
const model = process.env.NEWS_MODEL || DEFAULT_NEWS_MODEL;

const itemsFile = opt("--items");
const candidates: FeedItem[] = itemsFile ? JSON.parse(readFileSync(itemsFile, "utf8")) : pickCandidates((await Promise.all(NEWS_SOURCES.map(fetchFeed))).flat());

const dump = opt("--dump-items");
if (dump) {
  writeFileSync(dump, JSON.stringify(candidates, null, 1) + "\n");
  console.log(`${candidates.length} candidates written to ${dump}`);
  process.exit(0);
}

const file = args.find((a, i) => !a.startsWith("--") && !["--limit", "--minutes", "--items", "--dump-items"].includes(args[i - 1] ?? ""));
if (!file) throw new Error("usage: news-summarize.mts <news-summaries.json> [--limit N] [--redo] [--items items.json]");

const store: SummaryStore = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { model, updated: "", items: {} };
const fresh = candidates.filter((i) => !store.items[i.id]);
// Entries from before the per-item model field were written by the store's model of that time.
const older = args.includes("--redo") ? candidates.filter((i) => store.items[i.id] && (store.items[i.id].model ?? store.model) !== model) : [];
const todo = [...fresh, ...older].slice(0, LIMIT);
console.log(`${candidates.length} candidates, ${fresh.length} new, ${older.length} by another model, ${todo.length} to do, model ${model}`);

let ok = 0;
const times: number[] = [];
for (const item of todo) {
  if (Date.now() > deadline) {
    console.log(`  time budget used, ${todo.length - times.length} left for the next run`);
    break;
  }
  const source = NEWS_SOURCES.find((s) => s.id === item.source)!;
  const t0 = Date.now();
  const s = await summarize(item, source.name, model);
  const secs = Math.round((Date.now() - t0) / 1000);
  times.push(secs);
  if (!s) {
    console.log(`  ! ${secs}s [${item.source}] no usable answer: ${item.title.slice(0, 80)}`);
    continue;
  }
  ok++;
  store.items[item.id] = { ...s, at: new Date().toISOString(), model };
  console.log(`  ${s.relevant ? "+" : "-"} ${secs}s [${item.source}] ${s.topic}: ${s.headline_de}\n      ${s.summary_de}`);
  // Written after every item, so a cancelled run keeps what it finished.
  store.updated = new Date().toISOString();
  writeFileSync(file, JSON.stringify(store, null, 1) + "\n");
}

const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
for (const [id, s] of Object.entries(store.items)) if (Date.parse(s.at) < cutoff) delete store.items[id];
store.model = model;
store.updated = new Date().toISOString();
writeFileSync(file, JSON.stringify(store, null, 1) + "\n");
const median = [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)] ?? 0;
console.log(`${ok} of ${todo.length} summarised (median ${median}s per item), ${Object.keys(store.items).length} stored`);
