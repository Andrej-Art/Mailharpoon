// Writes the page text model's tokens of ml/page-fixtures for the parity check of
// ml/train_page_text.py (--fixtures) and src/lib/__tests__/page-text.test.ts.
// Usage: npx tsx scripts/page-text-fixtures.mts > ml/page-fixtures/page-text-tokens.jsonl
import { readFileSync } from "node:fs";
import { pageTextTokens } from "../src/lib/analyzers/page-text";

const dir = new URL("../ml/page-fixtures/", import.meta.url);
const index = JSON.parse(readFileSync(new URL("index.json", dir), "utf8")) as { file: string; url: string }[];
for (const f of index) {
  const tokens = pageTextTokens(readFileSync(new URL(f.file, dir), "utf8"), f.url);
  console.log(JSON.stringify({ name: `${f.file} ${f.url}`, tokens }));
}
