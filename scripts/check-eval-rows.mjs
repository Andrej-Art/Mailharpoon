// Checks the per-link rows of a weekly evaluation (rows.json, as eval-weekly.mts --out writes it)
// before the store-private job of weekly-eval.yml writes them to the private data repository.
// Plain Node, no dependencies: that job holds secrets and installs nothing.
// Usage: node scripts/check-eval-rows.mjs <rows.json> <YYYY-MM-DD>
import { readFileSync } from "node:fs";

const [file, expectedDate] = process.argv.slice(2);
if (!file || !/^\d{4}-\d{2}-\d{2}$/.test(expectedDate ?? "")) {
  console.error("usage: check-eval-rows.mjs <rows.json> <YYYY-MM-DD>");
  process.exit(2);
}

const SETS = new Set(["phish", "legit", "platform"]);
const ID = /^[a-z0-9_]{1,60}$/;
const MAX_ROWS = 5000;
const problems = [];
const fail = (where, what) => problems.length < 20 && problems.push(`${where}: ${what}`);
const isScore = (x) => Number.isInteger(x) && x >= 0 && x <= 100;
const only = (o, keys, where) => {
  for (const k of Object.keys(o)) if (!keys.includes(k)) fail(where, `unexpected field ${k}`);
};

let data;
try {
  data = JSON.parse(readFileSync(file, "utf8"));
} catch (e) {
  console.error(`${file}: not readable JSON (${e.message})`);
  process.exit(1);
}

if (!data || typeof data !== "object" || Array.isArray(data)) fail("(root)", "not an object");
else {
  only(data, ["date", "rows"], "(root)");
  if (data.date !== expectedDate) fail("date", `expected ${expectedDate}, got ${JSON.stringify(data.date)}`);
  if (!Array.isArray(data.rows) || data.rows.length === 0 || data.rows.length > MAX_ROWS) fail("rows", `expected 1 to ${MAX_ROWS} rows`);
  else
    data.rows.forEach((r, i) => {
      const at = `rows[${i}]`;
      if (!r || typeof r !== "object") return fail(at, "not an object");
      only(r, ["set", "url", "score", "candidate", "ok", "signals"], at);
      if (!SETS.has(r.set)) fail(at, "unknown set");
      // Stored links carry no query string, fragment or credentials (eval-record.ts stripUrl).
      if (typeof r.url !== "string" || r.url.length > 2048 || /[?#\s]/.test(r.url) || !/^https?:\/\/[^/@]+(\/|$)/i.test(r.url)) fail(at, "url not stripped");
      if (!isScore(r.score) || !isScore(r.candidate)) fail(at, "score outside 0..100");
      if (!Array.isArray(r.ok) || r.ok.some((l) => typeof l !== "string" || !ID.test(l))) fail(at, "ok is not a list of layer names");
      if (!Array.isArray(r.signals) || r.signals.length > 200) fail(at, "signals is not a short list");
      else
        r.signals.forEach((s, j) => {
          const sat = `${at}.signals[${j}]`;
          if (!s || typeof s !== "object") return fail(sat, "not an object");
          only(s, ["id", "layer", "weight", "override", "p"], sat);
          if (!ID.test(s.id ?? "") || !ID.test(s.layer ?? "")) fail(sat, "bad id or layer");
          if (typeof s.weight !== "number" || !Number.isFinite(s.weight) || Math.abs(s.weight) > 20) fail(sat, "bad weight");
          if (s.override !== undefined && s.override !== "malicious" && s.override !== "benign") fail(sat, "bad override");
          if (s.p !== undefined && (typeof s.p !== "number" || s.p < 0 || s.p > 100)) fail(sat, "bad p");
        });
    });
}

if (problems.length) {
  for (const p of problems) console.error(`${file}: ${p}`);
  process.exit(1);
}
console.log(`${file}: ok (${data.rows.length} rows, ${data.date})`);
