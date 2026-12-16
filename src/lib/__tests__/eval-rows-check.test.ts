import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// The check the store-private job of weekly-eval.yml runs on the decrypted rows before it writes them.
const ROOT = path.resolve(__dirname, "../../..");
const dir = mkdtempSync(path.join(tmpdir(), "eval-rows-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const row = { set: "phish", url: "https://login.example-phish.org/[email]/signin", score: 92, candidate: 90, ok: ["lexical", "brand", "page"], signals: [{ id: "typosquat", layer: "brand", weight: 2.8 }, { id: "ml_platform_label", layer: "lexical", weight: 0.4, p: 61 }] };
const good = { date: "2026-12-21", rows: [row, { ...row, set: "legit", url: "https://bakery.example/", score: 12, candidate: 11, signals: [] }] };
let n = 0;
const check = (data: unknown, date = "2026-12-21") => {
  const file = path.join(dir, `rows-${++n}.json`);
  writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
  return spawnSync("node", ["scripts/check-eval-rows.mjs", file, date], { cwd: ROOT, encoding: "utf8" });
};

describe("check of the decrypted per-link rows", () => {
  it("passes rows as eval-weekly writes them", () => {
    const r = check(good);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
  });

  const broken: [string, unknown, string?][] = [
    ["rows of another day", good, "2026-12-14"],
    ["no rows", { ...good, rows: [] }],
    ["a link with a query string", { ...good, rows: [{ ...row, url: "https://x.example/login?user=a@b.example" }] }],
    ["a link with credentials", { ...good, rows: [{ ...row, url: "https://user:pw@x.example/" }] }],
    ["a score over 100", { ...good, rows: [{ ...row, score: 140 }] }],
    ["an unknown set", { ...good, rows: [{ ...row, set: "mixed" }] }],
    ["an additional field", { ...good, rows: [{ ...row, html: "<p>page</p>" }] }],
    ["an additional field at the top", { ...good, note: "x" }],
    ["a signal with text", { ...good, rows: [{ ...row, signals: [{ id: "typosquat", layer: "brand", weight: 1, text: "<script>" }] }] }],
    ["something that is not JSON", "not json"],
  ];
  for (const [name, data, date] of broken) {
    it(`rejects ${name}`, () => {
      expect(check(data, date).status).toBe(1);
    });
  }
});
