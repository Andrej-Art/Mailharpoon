import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkNewsSummaries, MAX_BYTES, MAX_ITEMS, TOPICS as CHECKED_TOPICS } from "../../../scripts/check-news-summaries.mjs";
import { parseSummary, TOPICS } from "../news/summarize";

const workflow = readFileSync(path.resolve(__dirname, "../../../.github/workflows/news.yml"), "utf8");

/** All jobs of the workflow as name -> text, from "  <name>:" to the next job at that indentation. */
function jobs(): Map<string, string> {
  const body = workflow.slice(workflow.indexOf("\njobs:\n") + "\njobs:\n".length);
  const out = new Map<string, string>();
  const starts = [...body.matchAll(/^ {2}([a-z][a-z-]*):\n/gm)];
  starts.forEach((m, i) => out.set(m[1], body.slice(m.index, starts[i + 1]?.index ?? body.length)));
  return out;
}

const restoresCache = (job: string) => /uses:\s*actions\/cache[@/]/.test(job) || /^\s+cache:/m.test(job);
const canWrite = (job: string) => /:\s*write\b/.test(job) || /secrets\./.test(job) || /persist-credentials:\s*true/.test(job);

describe("news workflow", () => {
  it("restores no cache in a job with write permission or secrets", () => {
    const all = jobs();
    expect([...all.keys()]).toEqual(["summarise", "store", "dry-run"]);
    expect(workflow).toMatch(/^permissions:\n {2}contents: read$/m);
    for (const [name, job] of all) if (canWrite(job)) expect(restoresCache(job), name).toBe(false);
    expect(canWrite(all.get("store")!)).toBe(true);
  });

  it("keeps the jobs that restore caches without write permission and without a persisted token", () => {
    for (const [name, job] of jobs()) {
      if (!restoresCache(job)) continue;
      expect(job, name).not.toMatch(/permissions:/);
      expect(job, name).toContain("persist-credentials: false");
    }
  });

  it("stores only after the check, and runs nothing from npm in the job that writes", () => {
    const store = jobs().get("store")!;
    expect(store).toContain("needs: summarise");
    expect(store).toContain("if: github.event_name != 'push' && github.ref == 'refs/heads/main'");
    expect(store).not.toMatch(/npm |npx |setup-node/);
    const check = store.indexOf('node scripts/check-news-summaries.mjs "$RUNNER_TEMP/in/news-summaries.json"');
    const push = store.indexOf("git push -q origin HEAD:refs/heads/news-data");
    expect(check).toBeGreaterThan(-1);
    expect(push).toBeGreaterThan(check);
  });
});

const item = {
  relevant: true,
  topic: "phishing",
  headline_de: "Falsche Paketmails",
  summary_de: "Betrüger verschicken falsche Mails im Namen eines Paketdienstes.",
  headline_en: "Fake parcel mails",
  summary_en: "Fraudsters send fake mails in the name of a parcel service.",
  at: "2026-12-16T10:00:00.000Z",
  model: "gemma4:12b",
};
const store = (items: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ model: "gemma4:12b", updated: "2026-12-16T10:00:00.000Z", items, ...extra });

describe("check-news-summaries", () => {
  it("uses the same topics as the summaries", () => {
    expect(CHECKED_TOPICS).toEqual([...TOPICS]);
  });

  it("accepts a store as the summarise script writes it", () => {
    expect(checkNewsSummaries(store({ "https://example.com/a": item }))).toBeNull();
    expect(checkNewsSummaries(store({ "https://example.com/a": { ...item, model: undefined } }))).toBeNull();
  });

  it.each([
    ["not JSON", "{"],
    ["a store without items", store({})],
    ["an array", "[]"],
    ["an extra top-level field", store({}, { script: "x" })],
    ["an empty model", store({}, { model: "" })],
    ["a missing date", store({}, { updated: "soon" })],
    ["items as an array", store({}, { items: [] })],
    ["an id that is no link", store({ "javascript:alert(1)": item })],
    ["an unknown topic", store({ "https://example.com/a": { ...item, topic: "news" } })],
    ["an extra item field", store({ "https://example.com/a": { ...item, html: "<b>" } })],
    ["a missing item field", store({ "https://example.com/a": { ...item, at: undefined } })],
    ["a long headline", store({ "https://example.com/a": { ...item, headline_en: "x".repeat(141) } })],
    ["relevant as text", store({ "https://example.com/a": { ...item, relevant: "yes" } })],
  ])("refuses %s", (_name, raw) => {
    expect(checkNewsSummaries(raw)).not.toBeNull();
  });

  it("refuses files that are too large or hold too many items", () => {
    expect(checkNewsSummaries(" ".repeat(MAX_BYTES + 1))).toMatch(/larger/);
    const many = Object.fromEntries(Array.from({ length: MAX_ITEMS + 1 }, (_, i) => [`https://example.com/${i}`, item]));
    expect(checkNewsSummaries(store(many))).toMatch(/more than/);
  });
});

describe("summaries as stored", () => {
  it("keep the length limits after tidying, so the store job accepts them", () => {
    // Tidying turns "·" into ", ": one character more each time.
    const fits = parseSummary({ ...item, headline_en: `${"x".repeat(136)}a·b` });
    expect(fits?.headline_en).toHaveLength(140);
    expect(parseSummary({ ...item, headline_en: `${"x".repeat(135)}a·b·c` })).toBeNull();
    expect(parseSummary({ ...item, summary_de: `${"x".repeat(397)}a·b` })).toBeNull();
    const { at, model } = item;
    expect(checkNewsSummaries(store({ "https://example.com/a": { ...fits, at, model } }))).toBeNull();
  });
});
