import { afterEach, describe, expect, it, vi } from "vitest";
import type { LayerResult } from "@/lib/analyzers/types";

// The page answers with whatever the test sets; network fails outright when the test says so.
let body = "";
let networkThrows = false;
vi.mock("@/lib/net/safe-fetch", async (orig) => ({
  ...(await orig<typeof import("@/lib/net/safe-fetch")>()),
  safeFetch: async (url: string) => ({
    ok: true, finalUrl: url, status: 200, hops: [], headers: {}, body, truncated: false, contentType: "text/html",
  }),
}));
vi.mock("@/lib/analyzers/network", () => ({
  analyzeNetwork: async (): Promise<LayerResult> => {
    if (networkThrows) throw new RangeError("Maximum call stack size exceeded");
    return { layer: "network", status: "ok", ms: 1, signals: [] };
  },
}));
vi.mock("@/lib/analyzers/reputation", async (orig) => ({
  ...(await orig<typeof import("@/lib/analyzers/reputation")>()),
  analyzeReputation: async (): Promise<LayerResult> => ({ layer: "reputation", status: "ok", ms: 1, signals: [] }),
}));
vi.mock("@/lib/analyzers/intel", () => ({ analyzeIntel: async (): Promise<LayerResult> => ({ layer: "intel", status: "ok", ms: 1, signals: [] }) }));

const { runScan } = await import("@/lib/scan");
const { inspectHtml, emptyPageData, PageTooComplex, textWithout } = await import("@/lib/analyzers/page");
const { parseTarget } = await import("@/lib/analyzers/url");
const cheerio = await import("cheerio");

const scan = () => runScan("https://small-shop.example/", { locale: "en", ai: false, render: false }, () => {});
const nested = (levels: number) => `<html><body>${"<div>".repeat(levels)}<form><input type="password" name="pw"></form>Sign in</body></html>`;

afterEach(() => {
  networkThrows = false;
  body = "";
});

describe("runScan: a failing layer", () => {
  it("counts as not checked while the other layers go on", async () => {
    networkThrows = true;
    body = "<html><body><p>A small shop with enough text to count as content on its own page.</p></body></html>";
    const report = await scan();
    expect(report.layers.find((l) => l.layer === "network")).toMatchObject({ status: "error", note: "failed" });
    expect(report.layers.find((l) => l.layer === "page")?.status).toBe("ok");
    expect(report.layers.find((l) => l.layer === "intel")?.status).toBe("ok");
  });
});

describe("deeply nested pages", () => {
  it("2,000 levels: the page is read and the report arrives", async () => {
    body = nested(2_000);
    const report = await scan();
    const page = report.layers.find((l) => l.layer === "page");
    expect(page?.status).toBe("ok");
    expect(page?.signals.map((s) => s.id)).toContain("password_field");
  });

  it("100,000 levels: not read, the report arrives at once and is never safe", async () => {
    body = nested(100_000);
    const t = Date.now();
    const report = await scan();
    expect(Date.now() - t).toBeLessThan(5_000);
    expect(report.layers.find((l) => l.layer === "page")).toMatchObject({ status: "error", note: "page_too_complex" });
    expect(report.result.verdict).not.toBe("safe");
  });

  it("inspectHtml stops before parsing a page nested beyond the limit", () => {
    const t = parseTarget("https://small-shop.example/");
    expect(() => inspectHtml(nested(100_000), t.href, t, emptyPageData(t.href, t.registrable))).toThrow(PageTooComplex);
    // Elements whose end tag may be left out do not count as nesting.
    const flat = `<html><body>${"<p>text ".repeat(50_000)}</body></html>`;
    expect(() => inspectHtml(flat, t.href, t, emptyPageData(t.href, t.registrable))).not.toThrow();
  });
});

describe("visible text without copying the page", () => {
  it("matches cheerio's clone, remove and text", () => {
    const pages = [
      "<html><body><p>Hello <b>World</b></p><script>var x = 1;</script><style>p{}</style><noscript>No JS</noscript><svg><text>logo</text></svg> End</body></html>",
      "<body><div>a<!-- comment -->b<SCRIPT>x</SCRIPT><Svg><g>y</g></Svg>c</div><template><p>t</p></template></body>",
      "plain text without tags",
      "<html><head><title>T</title></head><body>  spaced \n text <textarea>area</textarea> <select><option>o</option></select></body></html>",
    ];
    for (const html of pages) {
      const $ = cheerio.load(html);
      const expected = $("body").clone().find("script,style,noscript,svg").remove().end().text();
      expect(textWithout($("body").toArray(), new Set(["script", "style", "noscript", "svg"]))).toBe(expected);
    }
  });
});
