import * as cheerio from "cheerio";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Layer, LayerResult, Signal } from "@/lib/analyzers/types";

// The page answers with whatever the test sets; a layer named in `throws` throws, `add` gives a layer signals.
let body = "";
let finalUrl: string | null = null;
let throws: Layer | null = null;
let inputThrows: "features" | "text" | null = null;
let add: Partial<Record<Layer, Signal[]>> = {};
const readings: unknown[] = [];
const layer = async (name: Layer): Promise<LayerResult> => {
  if (throws === name) throw new RangeError("Maximum call stack size exceeded");
  return { layer: name, status: "ok", ms: 1, signals: add[name] ?? [] };
};
vi.mock("@/lib/net/safe-fetch", async (orig) => ({
  ...(await orig<typeof import("@/lib/net/safe-fetch")>()),
  safeFetch: async (url: string) => ({
    ok: true, finalUrl: finalUrl ?? url, status: 200, hops: [], headers: {}, body, truncated: false, contentType: "text/html",
  }),
}));
// These tests replace parts of the page inspection, which a worker would not see: it runs in this thread here.
vi.mock("@/lib/page-worker/client", async (orig) => {
  const real = await orig<typeof import("@/lib/page-worker/client")>();
  const { inspectHtml: read } = await import("@/lib/analyzers/page-inspect");
  const { PageTooComplex: TooComplex } = await import("@/lib/text/html");
  return {
    ...real,
    inspectPage: async (...[html, url, target, base, reading]: Parameters<typeof real.inspectPage>) => {
      readings.push(reading);
      try {
        return read(html, url, target, base);
      } catch (e) {
        throw e instanceof TooComplex ? new real.PageNotEvaluable("page_too_complex", "test") : e;
      }
    },
  };
});
vi.mock("@/lib/analyzers/network", () => ({ analyzeNetwork: () => layer("network") }));
vi.mock("@/lib/analyzers/reputation", async (orig) => ({
  ...(await orig<typeof import("@/lib/analyzers/reputation")>()),
  analyzeReputation: () => layer("reputation"),
}));
const intelTargets: string[][] = [];
vi.mock("@/lib/analyzers/intel", () => ({
  analyzeIntel: (_t: unknown, extra: string[]) => {
    intelTargets.push(extra);
    return layer("intel");
  },
}));
vi.mock("@/lib/analyzers/page-model", async (orig) => {
  const real = await orig<typeof import("@/lib/analyzers/page-model")>();
  return {
    ...real,
    analyzePageModel: (...args: Parameters<typeof real.analyzePageModel>) => {
      if (throws === "pagemodel") throw new Error("feature count");
      return add.pagemodel ? { layer: "pagemodel", status: "ok", ms: 1, signals: add.pagemodel } : real.analyzePageModel(...args);
    },
  };
});
vi.mock("@/lib/analyzers/page-flags", async (orig) => {
  const real = await orig<typeof import("@/lib/analyzers/page-flags")>();
  return {
    ...real,
    challengeFlags: (h: string) => {
      if (throws === "page") throw new Error("unexpected");
      return real.challengeFlags(h);
    },
  };
});

vi.mock("@/lib/analyzers/page-features", async (orig) => {
  const real = await orig<typeof import("@/lib/analyzers/page-features")>();
  return {
    ...real,
    pageFeatures: (h: string, u: string) => {
      if (inputThrows === "features") throw new Error("unexpected");
      return real.pageFeatures(h, u);
    },
  };
});
let textCounts = false;
vi.mock("@/lib/analyzers/page-text-model", async (orig) => ({
  ...(await orig<typeof import("@/lib/analyzers/page-text-model")>()),
  pageTextWanted: () => textCounts || inputThrows === "text",
  pageTextMix: () => (textCounts ? 0.3 : 0),
  pageTextLogit: () => {
    if (inputThrows === "text") throw new Error("unexpected");
    return null;
  },
}));

const { runScan } = await import("@/lib/scan");
const { agentVerdict } = await import("@/lib/mcp/agent-verdict");
const { runMessageScan } = await import("@/lib/scan-message");
const { inspectHtml, emptyPageData, textWithout } = await import("@/lib/analyzers/page");
const { loadHtml, MAX_NESTING, PageTooComplex } = await import("@/lib/text/html");
const { parseMessage } = await import("@/lib/text/parse");
const { parseTarget } = await import("@/lib/analyzers/url");
const { signal } = await import("@/lib/analyzers/types");

const SHOP = "<html><body><p>A small shop with enough text to count as content on its own page.</p></body></html>";
const scan = () => runScan("https://small-shop.example/", { locale: "en", ai: false, render: false }, () => {});
const find = (r: Awaited<ReturnType<typeof scan>>, l: Layer) => r.layers.find((x) => x.layer === l);

afterEach(() => {
  body = "";
  finalUrl = null;
  throws = null;
  inputThrows = null;
  textCounts = false;
  add = {};
  intelTargets.length = 0;
  readings.length = 0;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("runScan: reading the page", () => {
  it("says who asked, also for the links of a message, and answers before the layer runs out of time", async () => {
    body = SHOP;
    const start = Date.now();
    await runScan("https://small-shop.example/", { locale: "en", ai: false, render: false, caller: "a" }, () => {});
    await runMessageScan("Look: https://small-shop.example/", { locale: "en", ai: false, caller: "b" }, () => {});
    await scan();
    expect(readings.map((r) => (r as { caller?: string }).caller)).toEqual(["a", "b", undefined]);
    const by = (readings[0] as { by: number }).by - start;
    expect(by).toBeGreaterThan(13_000);
    expect(by).toBeLessThan(14_000);
  });
});

describe("runScan: a layer that throws", () => {
  it("control: the same page with every layer is safe", async () => {
    body = SHOP;
    expect((await scan()).result.verdict).toBe("safe");
  });

  it.each(["network", "reputation", "intel", "pagemodel", "page"] as const)("%s: shown as error, the others go on, never safe", async (name) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    body = SHOP;
    throws = name;
    const report = await scan();
    expect(find(report, name)).toMatchObject({ status: "error", note: "layer_failed" });
    for (const other of (["network", "reputation", "intel", "page"] as const).filter((x) => x !== name)) expect(find(report, other)?.status).toBe("ok");
    expect(report.result.verdict).toBe("unknown");
  });

  it("page model: a site its reputation would clear is not safe either", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    body = SHOP;
    add = { reputation: [signal("reputation", "tranco_rank", -2.8, { rank: 500 })] };
    expect((await scan()).result.verdict).toBe("safe");
    throws = "pagemodel";
    expect((await scan()).result.verdict).toBe("unknown");
  });

  it("intel with Web Risk set up: reported as not asked, as when it runs out of time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "k");
    body = SHOP;
    throws = "intel";
    const report = await scan();
    expect(find(report, "intel")).toMatchObject({ status: "error", data: { sources: [{ name: "Google Web Risk", status: "error" }] } });
    expect(report.result).toMatchObject({ verdict: "unknown", listsUnchecked: true });
  });

  it.each(["page", "pagemodel", "network"] as const)("a threat-list match stays dangerous when %s throws", async (name) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    body = SHOP;
    throws = name;
    add = { intel: [{ ...signal("intel", "listed", 4), override: "malicious" }] };
    expect((await scan()).result.verdict).toBe("dangerous");
  });

  it("page: where the link led to is still checked", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    body = SHOP;
    finalUrl = "https://elsewhere.example/";
    throws = "page";
    await scan();
    expect(intelTargets).toEqual([["https://elsewhere.example/"]]);
  });
});

describe("a page that was read without input for the page model", () => {
  const agent = (r: Awaited<ReturnType<typeof scan>>) =>
    agentVerdict({ result: r.result, layers: r.layers, depth: "deep", locale: "en", checkedUrl: "https://small-shop.example/", domain: "small-shop.example" });

  it("control: complete", async () => {
    body = SHOP;
    const r = await scan();
    expect(find(r, "pagemodel")?.status).toBe("ok");
    expect(agent(r)).toMatchObject({ decision: "allow", complete: true });
  });

  it("features: the page model counts as failed, never safe, never allow", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    body = SHOP;
    inputThrows = "features";
    const r = await scan();
    expect(find(r, "page")?.status).toBe("ok");
    expect(find(r, "pagemodel")).toMatchObject({ status: "error", note: "layer_failed" });
    expect(r.result.verdict).toBe("unknown");
    expect(agent(r)).toMatchObject({ decision: "ask", complete: false });
  });

  it("what the browser showed counts first: the fetched page does not stand in for it", async () => {
    const { analyzePageModel } = await vi.importActual<typeof import("@/lib/analyzers/page-model")>("@/lib/analyzers/page-model");
    const t = parseTarget("https://small-shop.example/");
    const data = (failed: boolean) => {
      const d = emptyPageData(t.href, t.registrable);
      inspectHtml(SHOP, t.href, t, d);
      return failed ? { ...d, modelFeatures: null, modelInputFailed: true } : d;
    };
    const page = (failed: boolean) => ({ layer: "page", status: "ok", ms: 0, signals: [], data: { ...data(failed), fetched: true } }) as never;
    const render = (failed: boolean) => ({ layer: "render", status: "ok", ms: 0, signals: [], data: { page: data(failed) } }) as never;
    expect(analyzePageModel(page(false), render(true))).toMatchObject({ status: "error", note: "layer_failed" });
    expect(analyzePageModel(page(true), render(false))).toMatchObject({ status: "ok", data: { source: "rendered" } });
    expect(analyzePageModel(page(true))).toMatchObject({ status: "error", note: "layer_failed" });
    expect(analyzePageModel(page(false))).toMatchObject({ status: "ok", data: { source: "fetched" } });
  });

  it("text: only when the text counts in the model", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    body = SHOP;
    inputThrows = "text";
    expect((await scan()).result.verdict).toBe("safe");
    textCounts = true;
    const r = await scan();
    expect(find(r, "pagemodel")).toMatchObject({ status: "error", note: "layer_failed" });
    expect(r.result.verdict).toBe("unknown");
  });

  it("a page that is too complex leaves the answer incomplete", async () => {
    body = "<div>".repeat(5_000);
    expect(agent(await scan())).toMatchObject({ decision: "ask", complete: false });
  });
});

describe("deeply nested pages", () => {
  const t = parseTarget("https://small-shop.example/");
  const inspect = (html: string) => inspectHtml(html, t.href, t, emptyPageData(t.href, t.registrable));
  const nested = (levels: number) => `<html><body>${"<div>".repeat(levels)}<form><input type="password" name="pw"></form>Sign in</body></html>`;

  it("900 levels: read as usual", async () => {
    body = nested(900);
    const page = find(await scan(), "page");
    expect(page?.status).toBe("ok");
    expect(page?.signals.map((s) => s.id)).toContain("password_field");
  });

  it.each([2_000, 100_000])("%i levels: not read, the report arrives and is never safe", async (levels) => {
    body = nested(levels);
    const start = Date.now();
    const report = await scan();
    expect(Date.now() - start).toBeLessThan(2_000);
    expect(find(report, "page")).toMatchObject({ status: "error", note: "page_too_complex" });
    expect(report.result.verdict).toBe("unknown");
  });

  it.each([
    ["stray end tags", "<div></x>".repeat(40_000)],
    ["self-closed div", "<div/>".repeat(100_000)],
    ["svg with cells", "<svg>" + "<td>".repeat(100_000)],
    ["math with options", "<math>" + "<option>".repeat(100_000)],
    ["svg with inputs", "<svg>" + "<input>".repeat(100_000)],
    ["tables", "<table><tr><td>".repeat(3_900)],
    ["comment ended with --!>", "<!-- --!>" + "<div>".repeat(100_000) + "-->"],
    ["short comment", "<!-->" + "<div>".repeat(100_000) + "-->"],
    ["comment inside a script", "<script><!--</script>" + "<div>".repeat(100_000) + "<script>--></script>"],
    ["script tag in a title", "<title><script></title>" + "<div>".repeat(100_000) + "</script>"],
    ["style tag in a textarea", "<textarea><style></textarea>" + "<div>".repeat(100_000) + "</style>"],
  ])("%s: stopped while parsing, in under a second", (_name, html) => {
    const start = Date.now();
    expect(() => inspect(html)).toThrow(PageTooComplex);
    expect(Date.now() - start).toBeLessThan(1_000);
  });

  it.each([
    ["links", "<a href=x>y".repeat(5_000)],
    ["paragraphs", "<p>text ".repeat(50_000)],
    ["list items", "<ul>" + "<li>text ".repeat(20_000)],
    ["cells", "<table>" + "<tr><td>x".repeat(10_000)],
    ["div in a script", `<script>x = "${"<div>".repeat(20_000)}"</script>`],
  ])("many %s without end tags are read", (_name, html) => {
    expect(() => inspect(html)).not.toThrow();
  });

  it("counts anew for every document and gives the tree cheerio gives", () => {
    const html = "<b><p>a</b>c<table><div>d</table><form><div>e</form><select><option>f<svg><g/></svg>";
    for (let i = 0; i < 3; i++) expect(loadHtml(html).html()).toBe(cheerio.load(html).html());
    expect(() => loadHtml("<div>".repeat(MAX_NESTING - 2))).not.toThrow();
    expect(() => loadHtml("<div>".repeat(MAX_NESTING + 1))).toThrow(PageTooComplex);
    expect(() => loadHtml("<div>".repeat(MAX_NESTING - 2))).not.toThrow();
  });
});

describe("a message with deeply nested HTML", () => {
  const html = `<a href="https://small-shop.example/pay">pay</a>${"<div>".repeat(5_000)}Hello`;

  it("keeps its links and counts as incomplete, never safe", async () => {
    const m = parseMessage(html);
    expect(m.incomplete).toBe(true);
    expect(m.links.map((l) => l.url)).toContain("https://small-shop.example/pay");
    const r = await runMessageScan(html, { locale: "en", ai: false, links: false }, () => {});
    expect(r.result.verdict).not.toBe("safe");
  });

  it("an ordinary HTML message is unchanged", () => {
    const m = parseMessage('<p>Hello</p><a href="https://small-shop.example/">shop</a>');
    expect(m.incomplete).toBeUndefined();
    expect(m).not.toHaveProperty("incomplete");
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
