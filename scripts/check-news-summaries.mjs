// Checks the news summaries before the job store in .github/workflows/news.yml pushes them to the
// branch news-data. That job has write permission, so this check is plain Node without packages.
// The rules follow src/lib/news/summarize.ts (Summary, SummaryStore); a test keeps them in step.
// Usage: node scripts/check-news-summaries.mjs <news-summaries.json>
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const TOPICS = ["phishing", "scam", "fake_shop", "malware", "account", "data_leak", "other"];
export const MAX_BYTES = 5_000_000;
export const MAX_ITEMS = 5_000;
// The summarise job keeps every summary of the last 30 days; none at all means a broken run.
export const MIN_ITEMS = 1;

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v, min, max) => typeof v === "string" && v.length >= min && v.length <= max;
const date = (v) => text(v, 1, 40) && !Number.isNaN(Date.parse(v));

function onlyKeys(obj, allowed, required, where) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) return `${where}: unexpected field ${JSON.stringify(k.slice(0, 40))}`;
  for (const k of required) if (!(k in obj)) return `${where}: missing field ${k}`;
  return null;
}

function checkItem(id, s) {
  const where = `item ${JSON.stringify(id.slice(0, 80))}`;
  if (!text(id, 1, 2048) || !/^https?:\/\/[^\s]+$/.test(id)) return `${where}: id is not an http(s) link`;
  if (!isObject(s)) return `${where}: not an object`;
  const fields = ["relevant", "topic", "headline_de", "summary_de", "headline_en", "summary_en", "at"];
  const keys = onlyKeys(s, [...fields, "model"], fields, where);
  if (keys) return keys;
  if (typeof s.relevant !== "boolean") return `${where}: relevant is not a boolean`;
  if (!TOPICS.includes(s.topic)) return `${where}: unknown topic`;
  for (const k of ["headline_de", "headline_en"]) if (!text(s[k], 3, 140)) return `${where}: ${k} has the wrong length`;
  for (const k of ["summary_de", "summary_en"]) if (!text(s[k], 10, 400)) return `${where}: ${k} has the wrong length`;
  if (!date(s.at)) return `${where}: at is not a date`;
  if ("model" in s && !text(s.model, 1, 100)) return `${where}: model is not a short text`;
  return null;
}

/** Returns null when the file may be stored, otherwise the first problem found. */
export function checkNewsSummaries(raw) {
  if (Buffer.byteLength(raw, "utf8") > MAX_BYTES) return `file is larger than ${MAX_BYTES} bytes`;
  let store;
  try {
    store = JSON.parse(raw);
  } catch {
    return "file is not JSON";
  }
  if (!isObject(store)) return "file is not an object";
  const keys = onlyKeys(store, ["model", "updated", "items"], ["model", "updated", "items"], "store");
  if (keys) return keys;
  if (!text(store.model, 1, 100)) return "store: model is not a short text";
  if (!date(store.updated)) return "store: updated is not a date";
  if (!isObject(store.items)) return "store: items is not an object";
  const entries = Object.entries(store.items);
  if (entries.length < MIN_ITEMS) return "store: no items";
  if (entries.length > MAX_ITEMS) return `store: more than ${MAX_ITEMS} items`;
  for (const [id, s] of entries) {
    const problem = checkItem(id, s);
    if (problem) return problem;
  }
  return null;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node scripts/check-news-summaries.mjs <news-summaries.json>");
    process.exit(2);
  }
  const problem = checkNewsSummaries(readFileSync(file, "utf8"));
  if (problem) {
    console.error(`news summaries not stored: ${problem}`);
    process.exit(1);
  }
  console.log("news summaries checked");
}
