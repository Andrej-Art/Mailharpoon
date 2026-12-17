import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeIntel } from "@/lib/analyzers/intel";
import { parseTarget } from "@/lib/analyzers/url";
import { openPhishEnabled } from "@/lib/feeds";
import { getThreatStats } from "@/lib/threat-stats";
import { externalCounts } from "@/lib/trends/external";
import { getDict } from "@/i18n";
import { de } from "@/i18n/de";
import { en } from "@/i18n/en";

vi.mock("@/lib/net/doh", () => ({ quad9Verdict: async () => "clean" }));

const FEED = "https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt";
const calls: string[] = [];
/** Answers the OpenPhish feed with one listed link; every other address fails. Records what was asked. */
const stubFetch = () => {
  calls.length = 0;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    if (url === FEED) return new Response("https://login-paypal.example-phish.org/signin\nhttps://other.example-phish.net/\n");
    return new Response("", { status: 503 });
  });
};

/** Every text of a dictionary with its path. */
const texts = (o: unknown, p: string[] = []): [string, string][] =>
  typeof o === "string" ? [[p.join("."), o]] : o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => texts(v, [...p, k])) : [];
// Not shown while the feed is off: the reason of a hit (cannot occur) and the home line with the feed count.
const UNSHOWN = new Set(["signals.openphish_hit", "os.threatLine"]);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("OpenPhish switch", () => {
  it("is on unless switched off explicitly", () => {
    expect(openPhishEnabled({})).toBe(true);
    expect(openPhishEnabled({ OPENPHISH_ENABLED: "1" })).toBe(true);
    expect(openPhishEnabled({ OPENPHISH_ENABLED: "" })).toBe(true);
    for (const off of ["0", "false", "no", "off", " OFF "]) expect(openPhishEnabled({ OPENPHISH_ENABLED: off }), off).toBe(false);
  });

  // Off first: the check keeps the feed in memory once it has fetched it.
  it("off: checks neither query the feed nor list it", async () => {
    vi.stubEnv("OPENPHISH_ENABLED", "0");
    stubFetch();
    const r = await analyzeIntel(parseTarget("https://login-paypal.example-phish.org/signin"));
    expect(calls).not.toContain(FEED);
    expect(r.data?.sources.map((s) => s.name)).not.toContain("OpenPhish");
    expect(r.signals.map((s) => s.id)).not.toContain("openphish_hit");
  });

  it("on: checks query the feed and report a listed link", async () => {
    stubFetch();
    const r = await analyzeIntel(parseTarget("https://login-paypal.example-phish.org/signin"));
    expect(calls).toContain(FEED);
    expect(r.data?.sources.find((s) => s.name === "OpenPhish")).toMatchObject({ status: "hit" });
    expect(r.signals.map((s) => s.id)).toContain("openphish_hit");
  });

  it("drives the feed count on the home page", async () => {
    stubFetch();
    expect(await getThreatStats()).toMatchObject({ activePhishing: 2 });
    vi.stubEnv("OPENPHISH_ENABLED", "off");
    stubFetch();
    expect(await getThreatStats()).toBeNull();
    expect(calls).toEqual([]);
  });

  it("drives the sources of the trend list", async () => {
    stubFetch();
    expect(Object.keys((await externalCounts()).bySource).sort()).toEqual(["OpenPhish", "URLhaus"]);
    vi.stubEnv("OPENPHISH_ENABLED", "false");
    stubFetch();
    expect(Object.keys((await externalCounts()).bySource)).toEqual(["URLhaus"]);
    expect(calls).not.toContain(FEED);
  });

  it("on: the texts stay as they are", () => {
    // With the AI layer on as well; texts without it are tested in ai-switch.test.ts.
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    expect(getDict("de")).toBe(de);
    expect(getDict("en")).toBe(en);
  });

  for (const locale of ["de", "en"] as const) {
    it(`off: the texts do not name OpenPhish as a running source (${locale})`, () => {
      vi.stubEnv("OPENPHISH_ENABLED", "0");
      const d = getDict(locale);
      const named = texts(d).filter(([path, text]) => /openphish/i.test(text) && !UNSHOWN.has(path));
      expect(named).toEqual([]);
      expect(d.layers.demo.intel.lists).toEqual(["URLhaus", "Quad9", "Google Web Risk"]);
      expect(d.methodology.layers.intel.tech).toHaveLength(3);
      expect(d.methodology.layers.intel.text).toMatch(locale === "de" ? /drei unabhängige/ : /three independent/);
      expect(d.news.trendLead).toMatch(/URLhaus/);
      // Everything else is the same text.
      expect(d.report).toBe((locale === "de" ? de : en).report);
    });
  }
});
