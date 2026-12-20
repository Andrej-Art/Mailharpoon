import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { popularRank } from "@/lib/analyzers/reputation";
import popular from "@/lib/data/crux-popular.json";

const BUCKETS = ["1000", "5000", "10000", "50000", "100000"];

describe("CrUX popularity list (replaces the Tranco top 100k)", () => {
  it("matches its recorded checksum, size and counts", () => {
    const buckets = popular.buckets as Record<string, string>;
    expect(Object.keys(buckets).sort((a, b) => Number(a) - Number(b))).toEqual(BUCKETS);
    const listText = BUCKETS.map((b) => `${b}:${buckets[b]}`).join("\n");
    const digest = createHash("sha256").update(listText).digest("hex");
    expect(digest).toBe(popular.sha256);
    expect(readFileSync("src/lib/data/crux-popular.sha256", "utf8").split(/\s+/)[0]).toBe(digest);
    const counts = Object.fromEntries(BUCKETS.map((b) => [b, buckets[b] ? buckets[b].split("\n").length : 0]));
    expect(counts).toEqual(popular.counts);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(popular.size);
    expect(popular.month).toMatch(/^\d{6}$/);
    expect(popular.license).toBe("CC BY 4.0");
    // Supply chain (security review of #77): pinned commit and file digests, never main.
    expect(popular.obtained_from.commit).toMatch(/^[0-9a-f]{40}$/);
    for (const f of Object.values(popular.obtained_from.files)) {
      expect(f.url).toContain(`/${popular.obtained_from.commit}/`);
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(popular.source_url).toBe("https://developer.chrome.com/docs/crux");
  });

  it("lists each domain once, in its best bucket", () => {
    const seen = new Set<string>();
    for (const b of BUCKETS) for (const d of (popular.buckets as Record<string, string>)[b].split("\n")) {
      expect(seen.has(d)).toBe(false);
      seen.add(d);
    }
  });

  it("gives bucket upper bounds, so rank rules keep their meaning", () => {
    expect(popularRank("google.com")).toBe(1000);
    expect(popularRank("this-domain-is-not-listed-anywhere-mh.de")).toBeNull();
    for (const d of ["wikipedia.org", "youtube.com"]) expect(popularRank(d)).toBeLessThanOrEqual(10_000);
  });

  it("the Tranco list is gone from the repository and the live service", () => {
    expect(existsSync("src/lib/data/tranco-top100k.json")).toBe(false);
    expect(readFileSync("src/lib/analyzers/reputation.ts", "utf8")).not.toMatch(/tranco-top100k/);
    for (const wf of ["agent-eval.yml", "page-text-eval.yml", "weekly-eval.yml"]) {
      expect(readFileSync(`.github/workflows/${wf}`, "utf8")).not.toMatch(/tranco-list\.eu|top-1m/);
    }
  });
});
