// Checks the files of an agent benchmark run before the job "store" writes them to the private data
// repository. The job "measure" ran an AI agent and opened links; whatever it hands on is checked here
// with plain Node (no packages, nothing from "measure" is run): fixed names, regular files, bounded
// sizes, the known fields with the expected types. Exits 1 on the first problem.
// Usage: node scripts/bench-agent/check-store.mjs <dir> <stamp>
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [dir, stamp] = process.argv.slice(2);
const fail = (msg) => {
  console.error(`check-store: ${msg}`);
  process.exit(1);
};
if (!/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}$/.test(stamp ?? "")) fail("stamp must look like 2026-12-18T09-30");

const LIMITS = { [`${stamp}-set.json`]: 2_000_000, [`${stamp}-rows.jsonl`]: 20_000_000, [`${stamp}-summary.json`]: 2_000_000 };
const names = readdirSync(dir).sort();
for (const n of names) if (!(n in LIMITS)) fail(`unexpected file ${n}`);
for (const n of [`${stamp}-set.json`, `${stamp}-rows.jsonl`]) if (!names.includes(n)) fail(`missing ${n}`);
for (const n of names) {
  const st = lstatSync(join(dir, n));
  if (!st.isFile()) fail(`${n} is not a regular file`);
  if (st.size > LIMITS[n]) fail(`${n} is larger than ${LIMITS[n]} bytes`);
}

const isStr = (v, max = 2048) => typeof v === "string" && v.length <= max;
const isNum = (v, lo = -Infinity, hi = Infinity) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const isUrl = (v) => isStr(v) && /^https?:\/\//i.test(v);
const only = (obj, allowed, where) => {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) fail(`${where}: not an object`);
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) fail(`${where}: unknown field ${k}`);
};

// The link set.
const set = JSON.parse(readFileSync(join(dir, `${stamp}-set.json`), "utf8"));
only(set, ["built", "seed", "items"], "set");
if (!isStr(set.built, 40) || !isNum(set.seed) || !Array.isArray(set.items) || set.items.length > 5000) fail("set: bad header");
set.items.forEach((it, i) => {
  only(it, ["set", "label", "url", "live"], `set.items[${i}]`);
  if (!isStr(it.set, 40) || (it.label !== 0 && it.label !== 1) || !isUrl(it.url) || typeof it.live !== "boolean") fail(`set.items[${i}]: bad values`);
});

// The rows, one per link, arm and repeat.
const ROW = [
  "run_id", "arm", "model", "effort", "repeat", "set", "label", "url", "live",
  "decision", "probability", "reason", "ms", "tool_calls", "turns", "input_tokens", "output_tokens",
  "cache_read_tokens", "usd", "stop_reason", "fallback", "served_by", "error",
];
const DECISIONS = [null, "allow", "ask", "deny"];
const lines = readFileSync(join(dir, `${stamp}-rows.jsonl`), "utf8").split("\n").filter(Boolean);
if (lines.length > 100_000) fail("rows: too many");
lines.forEach((line, i) => {
  const r = JSON.parse(line);
  const where = `rows[${i}]`;
  only(r, ROW, where);
  if (!isStr(r.run_id, 80) || !isStr(r.arm, 80) || !Number.isInteger(r.repeat) || !isStr(r.set, 40)) fail(`${where}: bad ids`);
  if ((r.label !== 0 && r.label !== 1) || !isUrl(r.url) || typeof r.live !== "boolean") fail(`${where}: bad link`);
  if (!DECISIONS.includes(r.decision) || !(r.probability === null || isNum(r.probability, 0, 100)) || !isNum(r.ms, 0)) fail(`${where}: bad result`);
  if (r.reason !== undefined && !isStr(r.reason, 8000)) fail(`${where}: reason too long`);
  for (const k of ["model", "effort", "stop_reason", "served_by"]) if (r[k] !== undefined && !isStr(r[k], 120)) fail(`${where}: bad ${k}`);
  if (r.error !== undefined && !isStr(r.error, 2000)) fail(`${where}: error too long`);
  for (const k of ["turns", "input_tokens", "output_tokens", "cache_read_tokens", "usd"]) if (r[k] !== undefined && !isNum(r[k], 0)) fail(`${where}: bad ${k}`);
  if (r.fallback !== undefined && typeof r.fallback !== "boolean") fail(`${where}: bad fallback`);
  if (!Array.isArray(r.tool_calls) || r.tool_calls.length > 200) fail(`${where}: bad tool_calls`);
  r.tool_calls.forEach((c, j) => {
    only(c, ["name", "ms", "ok", "depth", "decision"], `${where}.tool_calls[${j}]`);
    if (!isStr(c.name, 80) || !isNum(c.ms, 0) || typeof c.ok !== "boolean") fail(`${where}.tool_calls[${j}]: bad values`);
    if (c.depth !== undefined && !["fast", "deep", "other"].includes(c.depth)) fail(`${where}.tool_calls[${j}]: bad depth`);
    if (c.decision !== undefined && !DECISIONS.includes(c.decision)) fail(`${where}.tool_calls[${j}]: bad decision`);
  });
});

// The aggregate (missing when the run stopped early).
if (names.includes(`${stamp}-summary.json`)) {
  const s = JSON.parse(readFileSync(join(dir, `${stamp}-summary.json`), "utf8"));
  only(
    s,
    ["run_id", "set_built", "model", "effort", "repeats", "mailharpoon_ai", "mailharpoon_intel", "mcp", "stopped_by_budget", "links", "live_links", "live", "all", "paired", "stability"],
    "summary",
  );
  if (!isStr(s.run_id, 80) || !isStr(s.set_built, 40) || !isStr(s.model, 120) || !isStr(s.effort, 120)) fail("summary: bad meta");
  if (!Number.isInteger(s.repeats) || !isNum(s.repeats, 1, 100) || !Number.isInteger(s.links) || !Number.isInteger(s.live_links)) fail("summary: bad counts");
  for (const k of ["mailharpoon_ai", "mailharpoon_intel", "stopped_by_budget"]) if (typeof s[k] !== "boolean") fail(`summary: bad ${k}`);
  if (!["remote", "in-process"].includes(s.mcp)) fail("summary: bad mcp");
  // The aggregates hold numbers, booleans, nulls and short names only: no links, no reasons.
  const ARMS = ["claude_url_only", "claude_fetch", "claude_fetch_mailharpoon", "mailharpoon_deep", "mailharpoon_fast"];
  let nodes = 0;
  const figures = (v, where, depth = 0) => {
    if (++nodes > 100_000 || depth > 6) fail(`${where}: too large or too deep`);
    if (v === null || typeof v === "boolean" || isNum(v)) return;
    if (typeof v === "string") {
      if (!isStr(v, 120) || /[:/]/.test(v)) fail(`${where}: unexpected text`);
      return;
    }
    if (Array.isArray(v)) {
      if (v.length > 50) fail(`${where}: array too long`);
      return v.forEach((x, i) => figures(x, `${where}[${i}]`, depth + 1));
    }
    if (typeof v !== "object") fail(`${where}: bad value`);
    // Keys are field, arm or set names, plus the error messages counted under "errors".
    for (const [k, x] of Object.entries(v)) {
      if (k.length > (where.endsWith(".errors") ? 2000 : 80)) fail(`${where}: key too long`);
      figures(x, `${where}.${k}`, depth + 1);
    }
  };
  for (const k of ["live", "all", "stability"]) {
    only(s[k], ARMS, `summary.${k}`);
    figures(s[k], `summary.${k}`);
  }
  if (!Array.isArray(s.paired) || s.paired.length > 10) fail("summary: bad paired");
  s.paired.forEach((p, i) => {
    if (!ARMS.includes(p?.a) || !ARMS.includes(p?.b)) fail(`summary.paired[${i}]: bad arms`);
    figures(p, `summary.paired[${i}]`);
  });
}
console.log(`check-store: ${names.length} files, ${set.items.length} links, ${lines.length} rows`);
