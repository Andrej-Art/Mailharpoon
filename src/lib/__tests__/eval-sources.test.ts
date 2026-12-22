import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cruxOrigins, landedHost, parseLinkList } from "@/lib/eval-sources";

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

describe("paused evaluations", () => {
  it.each([["weekly-eval.yml", "moved", "evaluate"], ["page-text-eval.yml", "paused", "live"]])("%s starts by hand only and ends before its job", (file, first, job) => {
    const workflow = readFileSync(`.github/workflows/${file}`, "utf8");
    const triggers = workflow.slice(workflow.indexOf("\non:\n"), workflow.indexOf("\npermissions:"));
    expect(triggers.match(/^ {2}\w+:/gm)).toEqual(["  workflow_dispatch:"]);
    expect(workflow.slice(workflow.indexOf(`\n  ${first}:\n`), workflow.indexOf(`\n  ${job}:\n`))).toMatch(/\n {10}exit 1\n/);
    expect(workflow).toContain(`\n  ${job}:\n    needs: ${first}\n`);
    // Neither may the job run without its first one, nor a failure of that one be ignored.
    expect(workflow).not.toMatch(/^ {4}if:/m);
    expect(workflow.slice(workflow.indexOf(`\n  ${first}:\n`), workflow.indexOf(`\n  ${job}:\n`))).not.toMatch(/continue-on-error|\bif:/);
    expect(workflow.match(/^ {2}[\w-]+:$/gm)?.filter((j) => j !== "  workflow_dispatch:")).toEqual([`  ${first}:`, `  ${job}:`]);
  });
});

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
    // The default run keeps its population label; a ready list from the data repository names its own.
    expect(script).toContain('const POPULATION = LIST_MODE ? "data-repository-list-v1" : "free-sources-v1"');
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

  it("neither the service nor any workflow or script fetches OpenPhish or URLhaus (sources not used)", () => {
    expect(existsSync(".github/workflows/archive-feeds.yml")).toBe(false);
    expect(existsSync("src/lib/feeds.ts")).toBe(false);
    const code = (dir: string) => readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.(mts|ts|tsx|mjs|js|py)$/.test(f) && !f.includes("__tests__")).map((f) => `${dir}/${f}`);
    const files = [...readdirSync(".github/workflows").map((f) => `.github/workflows/${f}`), ...code("scripts"), ...code("src")];
    const offenders = files.filter((f) => /openphish\/public_feed|openphish\.com\/feed|urlhaus(-api)?\.abuse\.ch/i.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("reads a ready link list and stops on any broken line, without echoing it", () => {
    const ok = ['{"set":"phish","url":"https://kit.example/login"}', '{"set":"legit","url":"http://shop.example/"}', ""].join("\n");
    expect(parseLinkList(ok)).toEqual([{ set: "phish", url: "https://kit.example/login" }, { set: "legit", url: "http://shop.example/" }]);
    expect(() => parseLinkList("")).toThrow("empty");
    expect(() => parseLinkList('{"set":"phish","url":"javascript:alert(1)"}')).toThrow("line 1");
    expect(() => parseLinkList('{"set":"maybe","url":"https://a.example/"}')).toThrow("line 1");
    expect(() => parseLinkList('{"set":"phish","url":"https://a.example/"}\nnot json max@example.org')).toThrow(/^link list, line 2: not JSON$/);
  });

  it("names the host a scan ended on, the browser's first", () => {
    expect(landedHost([{ layer: "page", data: { finalUrl: "https://a.example/x" } }, { layer: "render", data: { finalUrl: "https://WWW.B.example/y" } }])).toBe("www.b.example");
    expect(landedHost([{ layer: "page", data: { finalUrl: "https://a.example/x" } }])).toBe("a.example");
    expect(landedHost([{ layer: "url" }])).toBeNull();
  });
});
