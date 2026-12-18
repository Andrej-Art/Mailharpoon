// Checks weekly evaluation results against the schema the site uses (src/lib/eval-schema.ts).
// Used by the publish job of weekly-eval.yml before it pushes to the branch eval-data, so a broken
// result turns the run red instead of quietly missing on the site.
// Usage: npx tsx scripts/check-eval-result.mts <result.json> [...]
import { readFileSync } from "node:fs";
import { parseEvalResult } from "../src/lib/eval-schema";

const files = process.argv.slice(2);
if (!files.length) {
  console.error("usage: check-eval-result.mts <result.json> [...]");
  process.exit(2);
}
let failed = false;
for (const file of files) {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    console.error(`${file}: not readable JSON (${(e as Error).message})`);
    failed = true;
    continue;
  }
  const r = parseEvalResult(data);
  if (r.ok) console.log(`${file}: ok (${r.value.date})`);
  else {
    console.error(`${file}: ${r.error}`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
