import { beforeEach, describe, expect, it, vi } from "vitest";

// A browser that fails at a chosen step; no Chrome needed.
let failAt: "launch" | "content" | "content once" | "content never answers" | "none" = "none";
let reads = 0;
let html = "<html><body>Welcome to this page, there is plenty of text here.</body></html>";
vi.mock("@/lib/net/egress-proxy", async (orig) => ({
  ...(await orig<typeof import("@/lib/net/egress-proxy")>()),
  startEgressProxy: async () => ({ url: "http://127.0.0.1:9", blocked: () => 0, token: "t", bytes: () => 0, close: async () => {} }),
}));
const page = () => {
  const frame = {};
  const known: Record<string, unknown> = {
    url: () => "https://small-shop.example/",
    mainFrame: () => frame,
    frames: () => [],
    on: () => {},
    createCDPSession: async () => ({ send: async () => {} }),
    goto: async () => ({ status: () => 200, headers: () => ({ "content-type": "text/html" }) }),
    evaluate: async () => false,
    screenshot: async () => "",
    content: async () => {
      reads++;
      if (failAt === "content never answers") return new Promise<string>(() => {});
      if (failAt === "content" || (failAt === "content once" && reads === 1)) throw new Error("Execution context was destroyed");
      return html;
    },
  };
  return new Proxy(known, { get: (o, k: string) => (k === "then" ? undefined : (o[k] ?? (async () => {}))) });
};
vi.mock("@/lib/render/browser", async (orig) => ({
  ...(await orig<typeof import("@/lib/render/browser")>()),
  renderEnabled: () => true,
  acquireBrowser: async () => {
    if (failAt === "launch") throw new Error("no browser");
    return { newPage: async () => page(), release: async () => {} };
  },
}));
const { analyzeRender } = await import("@/lib/analyzers/render");
const { renderOutcomes } = await import("@/lib/eval-record");
const { parseTarget } = await import("@/lib/analyzers/url");
const run = () => analyzeRender(parseTarget("https://small-shop.example/"));

beforeEach(() => {
  failAt = "none";
  reads = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("browser check that fails", () => {
  it("reads the page when nothing fails", async () => {
    expect(await run()).toMatchObject({ status: "ok" });
  });
  it("before the page is on screen: unavailable, the fetched page still counts", async () => {
    failAt = "launch";
    expect(await run()).toMatchObject({ status: "error", note: "failed" });
  });
  it("with the page on screen: a failed layer", async () => {
    failAt = "content";
    expect(await run()).toMatchObject({ status: "error", note: "layer_failed" });
  });
  it("a page that was just navigating is read at the second try", async () => {
    failAt = "content once";
    const r = await run();
    expect(r).toMatchObject({ status: "ok", data: { reread: true } });
    expect(renderOutcomes([[r], []])).toEqual({ ok: 1, reread: 1, missing: 1 });
  });
  it("a page that never answers is not an empty page", async () => {
    failAt = "content never answers";
    const r = await run();
    expect(r).toMatchObject({ status: "error", note: "layer_failed" });
    expect(renderOutcomes([[r]])).toEqual({ ok: 0, reread: 0, missing: 0, layer_failed: 1 });
  }, 15_000);
  it("too deeply nested: its own note", async () => {
    html = "<div>".repeat(5_000);
    expect(await run()).toMatchObject({ status: "error", note: "page_too_complex" });
  });
});
