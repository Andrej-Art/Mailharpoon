import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cruxOrigins } from "@/lib/eval-sources";

const CSV = [
  "origin,rank",
  "https://www.popular.de,1000",
  "https://shop.example-one.de,1000000",
  "https://www.example-one.de,1000000",
  "https://example-two.de,1000000",
  "http://example-three.de,1000000",
  "https://bundled.de,1000000",
  "https://mid.de,500000",
  "not an origin,1000000",
  "",
].join("\n");

describe("weekly evaluation sources", () => {
  it("takes one origin per registrable domain from the far CrUX bucket, without the bundled list", () => {
    expect(cruxOrigins(CSV, "1000000", (d) => d === "bundled.de")).toEqual(["https://shop.example-one.de", "https://example-two.de", "http://example-three.de"]);
  });

  it("finds the columns by name and refuses a list without them (a Tranco list has no header)", () => {
    expect(cruxOrigins("rank,origin\n1000000,https://a-b.de\n", "1000000", () => false)).toEqual(["https://a-b.de"]);
    expect(cruxOrigins("1,google.com\n2,facebook.com\n", "1000000", () => false)).toEqual([]);
  });

  it("the weekly script asks neither OpenPhish nor the Tranco list", () => {
    const script = readFileSync("scripts/eval-weekly.mts", "utf8");
    const workflow = readFileSync(".github/workflows/weekly-eval.yml", "utf8");
    // Only the guard that stops the run may name them.
    expect(script.replace(/const RULED_OUT[\s\S]*?;\n/, "")).not.toMatch(/openphish\.com|tranco-list\.eu|raw\.githubusercontent\.com\/openphish/i);
    expect(workflow).not.toMatch(/openphish\.com|openphish\/|tranco-list\.eu|top-1m/i);
    expect(script).toContain('const POPULATION = "free-sources-v1"');
    expect(workflow).toMatch(/MH_RDAP: "off"\n\s*MH_CT: "off"/);
    // Security review of #75: file name checked, sizes capped.
    expect(workflow).toContain('[[ "$LIST" =~ ^[0-9]{6}\\.csv\\.gz$ ]]');
    expect(workflow).toMatch(/gunzip \| head -c 200000001/);
    expect(script).toContain("FEED_MAX_BYTES = 20_000_000");
    // Code review of #75: a run by hand is refused without both switches off.
    expect(script).toMatch(/process\.env\.MH_RDAP !== "off" \|\| process\.env\.MH_CT !== "off"/);
    // Methodology review of #75: the result carries intervals and the caveats.
    expect(script).toContain("Phishing domains may overlap with training data; not checked.");
    expect(script).toContain("not comparable with earlier runs");
  });

  it("neither the service nor any workflow or script fetches OpenPhish or URLhaus any more (legal review)", () => {
    expect(existsSync(".github/workflows/archive-feeds.yml")).toBe(false);
    expect(existsSync("src/lib/feeds.ts")).toBe(false);
    const code = (dir: string) => readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.(mts|ts|tsx|mjs|js|py)$/.test(f) && !f.includes("__tests__")).map((f) => `${dir}/${f}`);
    const files = [...readdirSync(".github/workflows").map((f) => `.github/workflows/${f}`), ...code("scripts"), ...code("src")];
    const offenders = files.filter((f) => /openphish\/public_feed|openphish\.com\/feed|urlhaus(-api)?\.abuse\.ch/i.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
