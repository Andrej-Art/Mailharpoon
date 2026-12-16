import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EVAL_DATA_URL, latestEval, loadLatestEval } from "@/lib/eval";
import { parseEvalResult } from "@/lib/eval-schema";

const today = () => new Date("2026-12-21T12:00:00Z");
const good = {
  date: "2026-12-21",
  sample: { phishing: 100, legitimate: 100 },
  metrics: [
    { threshold: 35, recall: 0.95, fpr: 0.13 },
    { threshold: 50, recall: 0.93, fpr: 0.08 },
    { threshold: 70, recall: 0.87, fpr: 0.02 },
  ],
  candidate: [
    { threshold: 35, recall: 0.95, fpr: 0.12 },
    { threshold: 70, recall: 0.85, fpr: 0.02 },
  ],
  platform: { n: 174, suspicious: 0.063, dangerous: 0.011 },
  sources: {
    legitimate: { name: "tranco", id: "Z2Q9G", date: "2026-12-21", entries: 1000000, sha256: "a".repeat(64) },
    phishing: { name: "openphish", date: "2026-12-21", entries: 512 },
  },
};
const clone = () => JSON.parse(JSON.stringify(good));
/** The good result, run on another day (its sources loaded the same day). */
const on = (date: string) => {
  const d = clone();
  d.date = d.sources.legitimate.date = d.sources.phishing.date = date;
  return d;
};
const check = (data: unknown) => parseEvalResult(data, today);

describe("weekly evaluation schema", () => {
  it("accepts a complete result and every result stored in the repository", () => {
    expect(check(good).ok).toBe(true);
    const dir = path.resolve(__dirname, "../../../ml/eval-history");
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
      expect(parseEvalResult(JSON.parse(readFileSync(path.join(dir, f), "utf8"))), f).toMatchObject({ ok: true });
    }
  });

  const broken: [string, (d: ReturnType<typeof clone>) => void][] = [
    ["a rate of 1.5", (d) => (d.metrics[0].recall = 1.5)],
    ["a negative rate", (d) => (d.platform.dangerous = -0.1)],
    ["a missing field", (d) => delete d.sample],
    ["a missing threshold 70", (d) => (d.metrics = d.metrics.slice(0, 2))],
    ["a threshold outside the list", (d) => (d.metrics[1].threshold = 60)],
    ["the same threshold twice", (d) => (d.metrics[1].threshold = 35)],
    ["an additional field", (d) => (d.note = "hello")],
    ["an additional field deeper down", (d) => (d.sample.unchecked = 3)],
    ["a date in the future", (d) => (d.date = "2026-12-22")],
    ["a date that does not exist", (d) => (d.date = "2026-02-30")],
    ["HTML in the date", (d) => (d.date = "<b>2026-12-21</b>")],
    ["HTML in a source name", (d) => (d.sources.phishing.name = "<img src=x onerror=alert(1)>")],
    ["a sample that is no whole number", (d) => (d.sample.phishing = 99.5)],
    ["a sample of zero", (d) => (d.sample.legitimate = 0)],
    ["a sample over 100,000", (d) => (d.sample.phishing = 100_001)],
    ["a checksum that is not SHA-256", (d) => (d.sources.legitimate.sha256 = "abc")],
  ];
  for (const [name, breakIt] of broken) {
    it(`rejects ${name}`, () => {
      const d = clone();
      breakIt(d);
      expect(check(d).ok).toBe(false);
    });
  }
});

describe("figures on the site", () => {
  const serve = (body: unknown, status = 200) =>
    (async (url: RequestInfo | URL) => {
      expect(String(url)).toBe(EVAL_DATA_URL);
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
  const fresh = on(new Date().toISOString().slice(0, 10));

  it("come from the branch eval-data when the result fits", async () => {
    const r = await loadLatestEval(serve(fresh));
    expect(r.from).toBe("eval-data");
    expect(r.eval).toEqual({ date: fresh.date, sample: fresh.sample, metrics: fresh.metrics, candidate: fresh.candidate });
  });

  it("fall back to the copy in the repository when the branch is broken, unreachable or older", async () => {
    const broken = { ...fresh, metrics: [{ threshold: 35, recall: 1.5, fpr: 0 }, { threshold: 70, recall: 0.9, fpr: 0 }] };
    const older = { ...fresh, date: "2026-01-05" };
    for (const f of [serve(broken), serve({ ...fresh, extra: true }), serve("<html>not json</html>"), serve(fresh, 404), serve(older), (async () => { throw new Error("offline"); }) as unknown as typeof fetch]) {
      const r = await loadLatestEval(f);
      expect(r).toEqual({ eval: latestEval, from: "repository" });
    }
  });
});

describe("publish check", () => {
  it("fails on a broken result and passes a good one", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "eval-check-"));
    try {
      const ok = path.join(dir, "ok.json");
      const bad = path.join(dir, "bad.json");
      writeFileSync(ok, JSON.stringify(on("2026-12-14")));
      writeFileSync(bad, JSON.stringify({ ...on("2026-12-14"), metrics: [{ threshold: 35, recall: 1.5, fpr: 0 }] }));
      const run = (f: string) => spawnSync("npx", ["tsx", "scripts/check-eval-result.mts", f], { cwd: path.resolve(__dirname, "../../.."), encoding: "utf8" });
      expect(run(ok).status).toBe(0);
      const r = run(bad);
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/metrics/);
      // Published only when the phishing source of the run is the cleared one.
      const publish = (cleared: string) => spawnSync("npx", ["tsx", "scripts/check-eval-result.mts", "--publish-source", cleared, ok], { cwd: path.resolve(__dirname, "../../.."), encoding: "utf8" });
      expect(publish("openphish").status).toBe(0);
      const none = publish("");
      expect(none.status).toBe(1);
      expect(none.stderr).toMatch(/EVAL_PUBLISH_SOURCE is not set/);
      const other = publish("another-feed");
      expect(other.status).toBe(1);
      expect(other.stderr).toMatch(/measured on "openphish", but only "another-feed" is cleared/);
      const withoutSources = path.join(dir, "old.json");
      const old = on("2026-12-14");
      delete old.sources;
      writeFileSync(withoutSources, JSON.stringify(old));
      expect(spawnSync("npx", ["tsx", "scripts/check-eval-result.mts", "--publish-source", "openphish", withoutSources], { cwd: path.resolve(__dirname, "../../.."), encoding: "utf8" }).status).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
