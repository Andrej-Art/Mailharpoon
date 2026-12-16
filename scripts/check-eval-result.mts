// Checks weekly evaluation results against the schema the site uses (src/lib/eval-schema.ts).
// Used by the publish job of weekly-eval.yml before it pushes to the branch eval-data, so a broken
// result turns the run red instead of quietly missing on the site.
// Usage: npx tsx scripts/check-eval-result.mts [--publish-source <name>] <result.json> [...]
//   --publish-source  the phishing source cleared for published figures (repository variable
//                     EVAL_PUBLISH_SOURCE). Each result must name exactly this source; an empty or
//                     missing value clears none, so nothing is published.
import { readFileSync } from "node:fs";
import { parseEvalResult } from "../src/lib/eval-schema";

const argv = process.argv.slice(2);
const at = argv.indexOf("--publish-source");
const cleared = at === -1 ? undefined : (argv[at + 1] ?? "").trim();
const files = at === -1 ? argv : argv.filter((_, i) => i !== at && i !== at + 1);
if (!files.length) {
  console.error("usage: check-eval-result.mts [--publish-source <name>] <result.json> [...]");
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
  if (!r.ok) {
    console.error(`${file}: ${r.error}`);
    failed = true;
    continue;
  }
  if (cleared !== undefined) {
    const source = r.value.sources?.phishing.name;
    if (!cleared) {
      console.error(`${file}: no phishing source is cleared for published figures (EVAL_PUBLISH_SOURCE is not set); not published`);
      failed = true;
      continue;
    }
    if (source !== cleared) {
      console.error(`${file}: measured on "${source ?? "unknown"}", but only "${cleared}" is cleared for published figures (EVAL_PUBLISH_SOURCE); not published`);
      failed = true;
      continue;
    }
  }
  console.log(`${file}: ok (${r.value.date})`);
}
process.exit(failed ? 1 : 0);
