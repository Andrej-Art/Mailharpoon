// Summarises new news items with a local open model (Ollama) and stores them for the news page.
// Run by .github/workflows/news.yml on a CPU runner; also works against Ollama on any machine.
// Usage: npx tsx scripts/news-summarize.mts <news-summaries.json> [--limit N]
// Env: OLLAMA_HOST (default http://127.0.0.1:11434), NEWS_MODEL (default gemma4:e4b).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fetchFeed } from "../src/lib/news/feeds";
import { pickCandidates } from "../src/lib/news/news";
import { NEWS_SOURCES } from "../src/lib/news/sources";
import { DEFAULT_NEWS_MODEL, summarize, type SummaryStore } from "../src/lib/news/summarize";

const [file] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!file) throw new Error("usage: news-summarize.mts <news-summaries.json> [--limit N]");
const limitArg = process.argv.indexOf("--limit");
const LIMIT = limitArg > 0 ? Number(process.argv[limitArg + 1]) : Infinity;
// Older summaries are dropped; the page shows items of the last 14 days only.
const KEEP_DAYS = 30;
const model = process.env.NEWS_MODEL || DEFAULT_NEWS_MODEL;

const store: SummaryStore = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { model, updated: "", items: {} };
const feeds = await Promise.all(NEWS_SOURCES.map(fetchFeed));
const candidates = pickCandidates(feeds.flat());
const todo = candidates.filter((i) => !store.items[i.id]).slice(0, LIMIT);
console.log(`${candidates.length} candidates, ${todo.length} new, model ${model}`);

let ok = 0;
for (const item of todo) {
  const source = NEWS_SOURCES.find((s) => s.id === item.source)!;
  const t0 = Date.now();
  const s = await summarize(item, source.name, model);
  const secs = Math.round((Date.now() - t0) / 1000);
  if (!s) {
    console.log(`  ! ${secs}s [${item.source}] no usable answer: ${item.title.slice(0, 80)}`);
    continue;
  }
  ok++;
  store.items[item.id] = { ...s, at: new Date().toISOString() };
  console.log(`  ${s.relevant ? "+" : "-"} ${secs}s [${item.source}] ${s.topic}: ${s.headline_de}\n      ${s.summary_de}`);
  // Written after every item, so a cancelled run keeps what it finished.
  store.model = model;
  store.updated = new Date().toISOString();
  writeFileSync(file, JSON.stringify(store, null, 1) + "\n");
}

const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
for (const [id, s] of Object.entries(store.items)) if (Date.parse(s.at) < cutoff) delete store.items[id];
store.updated = new Date().toISOString();
writeFileSync(file, JSON.stringify(store, null, 1) + "\n");
console.log(`${ok} of ${todo.length} summarised, ${Object.keys(store.items).length} stored`);
