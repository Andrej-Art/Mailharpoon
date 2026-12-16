import { beforeEach, describe, expect, it, vi } from "vitest";
import { cpuMsAsync } from "./cpu-time";
import { carriesAddress, fuse, pageRead, withEvidence } from "@/lib/analyzers/fusion";
import { analyzePage, emptyPageData, FILLABLE_FIELDS, type PageData } from "@/lib/analyzers/page";
import type { RenderData } from "@/lib/analyzers/render";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { parseTarget } from "@/lib/analyzers/url";
import { agentVerdict } from "@/lib/mcp/agent-verdict";
import type { FetchResult } from "@/lib/net/safe-fetch";

// The answer of the site, as safeFetch would hand it over. Nothing leaves the machine.
const answer = vi.hoisted(() => ({ next: null as Partial<FetchResult> | null }));
vi.mock("@/lib/net/safe-fetch", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  safeFetch: async (url: string): Promise<FetchResult> => ({ ok: true, finalUrl: url, status: 200, hops: [], headers: {}, body: "", truncated: false, contentType: "text/html", ...answer.next }),
}));

const t = parseTarget("https://neue-domain-beispiel.de/");
const page = async (res: Partial<FetchResult>) => {
  answer.next = res;
  return analyzePage(t);
};
const quiet: LayerResult = { layer: "lexical", status: "ok", ms: 1, signals: [signal("lexical", "ml_domain", -1)] };
const verdictWith = (layers: LayerResult[], url?: string) => withEvidence(fuse([quiet, ...layers]), [quiet, ...layers], url).verdict;
const HTML = "<html><head><title>Bäckerei</title></head><body><h1>Willkommen</h1><p>Frische Brötchen jeden Morgen ab sechs Uhr.</p></body></html>";

describe("a page counts as read only when it shows something", () => {
  beforeEach(() => {
    answer.next = null;
  });

  it("reads an XHTML page and an HTML page with a charset", async () => {
    expect(pageRead([await page({ status: 200, contentType: "application/xhtml+xml", body: HTML })])).toBe(true);
    expect(pageRead([await page({ status: 200, contentType: "text/html; charset=utf-8", body: HTML })])).toBe(true);
  });

  it("reads a 200 page with content", async () => {
    const p = await page({ status: 200, body: HTML });
    expect(p.data).toMatchObject({ fetched: true, status: 200, content: true });
    expect(pageRead([p])).toBe(true);
    expect(verdictWith([p])).toBe("safe");
  });

  for (const [name, res] of [
    ["403", { status: 403, body: "<html><body><h1>Forbidden</h1></body></html>" }],
    ["404", { status: 404, body: "<html><body><h1>Not Found</h1><p>The requested URL was not found on this server.</p></body></html>" }],
    ["200 with an empty body", { status: 200, body: "" }],
    ["200 with an empty document", { status: 200, body: "<html><head><title></title></head><body>\n</body></html>" }],
    ["200 application/octet-stream", { status: 200, contentType: "application/octet-stream", body: "" }],
    ["200 application/json", { status: 200, contentType: "application/json", body: '{"status":"ok","message":"Welcome to our service, everything is fine here."}' }],
    ["200 text/plain", { status: 200, contentType: "text/plain; charset=utf-8", body: "Welcome to our service, everything is fine here." }],
    ["200 text/javascript", { status: 200, contentType: "text/javascript", body: "document.write('<p>Welcome to our service, everything is fine here.</p>')" }],
    ["200 without a content type", { status: 200, contentType: "", body: "<html><body><p>Welcome to our service, everything is fine here.</p></body></html>" }],
  ] as const) {
    it(`does not read ${name}`, async () => {
      const p = await page(res);
      expect(p.status).toBe("ok"); // the fetch worked, the answer showed nothing
      expect(pageRead([p])).toBe(false);
      expect(verdictWith([p])).toBe("unknown");
    });
  }

  for (const [name, body] of [
    ["an empty div", "<html><body><div></div></body></html>"],
    ["an empty span", "<html><body><span></span></body></html>"],
    ["only the root of a script-built page", '<html><body><div id="root"></div><script src="/app.js"></script></body></html>'],
  ] as const) {
    it(`does not count ${name} as content`, async () => {
      const p = await page({ status: 200, body });
      expect(pageRead([p])).toBe(false);
      expect(verdictWith([p])).toBe("unknown");
    });
  }

  it("looks at a bounded number of fields and stays quick", async () => {
    const hidden = '<input name="h" style="display:none">'.repeat(5000);
    let p!: Awaited<ReturnType<typeof page>>;
    // A visible field after 5000 hidden ones is beyond the limit: not read, the safe direction.
    // CPU time, not the clock: about 400 ms alone, and the clock grows with the machine's load.
    const used = await cpuMsAsync(async () => (p = await page({ status: 200, body: `<html><body><form>${hidden}<input name="user"></form></body></html>` })));
    expect(pageRead([p])).toBe(false);
    expect(used).toBeLessThan(1500);
  });

  it("counts a form with one visible field next to hidden ones", async () => {
    const body = '<form><input type="hidden" name="t"><input name="a" hidden><input type="password" name="pw"></form>';
    expect(pageRead([await page({ status: 200, body: `<html><body>${body}</body></html>` })])).toBe(true);
  });

  it("counts a form with a field a visitor can fill in, without text", async () => {
    for (const form of ['<form><input type="password"></form>', '<form><input name="email"></form>', "<form><textarea></textarea></form>"]) {
      expect(pageRead([await page({ status: 200, body: `<html><body>${form}</body></html>` })]), form).toBe(true);
    }
  });

  // Without a browser, styles cannot tell what is visible: images, links and frames do not count.
  for (const [name, body] of [
    ["a form without fields", '<form action="/x"></form>'],
    ["a form with only hidden fields", '<form><input type="hidden" name="t" value="1"></form>'],
    ["a tracking pixel next to an empty root", '<div id="root"></div><img src="/p.gif" width="1" height="1">'],
    ["a hidden link next to an empty root", '<div id="root"></div><a href="/x" style="display:none">x</a>'],
    ["a lone frame", '<iframe src="/x"></iframe>'],
    ["a field with the hidden attribute", "<form><input name=\"user\" hidden></form>"],
    ["a field hidden for assistive technology", '<form><input name="user" aria-hidden="true"></form>'],
    ["a field with display:none", '<form><input name="user" style="display: none"></form>'],
    ["a field inside a part with visibility:hidden", '<form><div style="visibility:hidden"><input name="user"></div></form>'],
    ["a form that is hidden itself", '<form style="display:none"><input name="user"></form>'],
    ["a form with only buttons", '<form><input type="submit"><input type="button" value="x"><input type="reset"><input type="image" src="/go.png"><button>Go</button></form>'],
  ] as const) {
    it(`does not count ${name}`, async () => {
      expect(pageRead([await page({ status: 200, body: `<html><body>${body}</body></html>` })])).toBe(false);
    });
  }

  it("does not count a body that holds only scripts", async () => {
    const p = await page({ status: 200, body: "<html><body><script>location.href='x'</script></body></html>" });
    expect(pageRead([p])).toBe(false);
  });

  it("reads a rendered page only with a 2xx main document", () => {
    const rendered = (status: number | null): LayerResult<Partial<RenderData>> => ({
      layer: "render", status: "ok", ms: 1, signals: [],
      data: { status, page: { ...emptyPageData(t.href, t.registrable), content: true } as PageData },
    });
    expect(pageRead([rendered(200)])).toBe(true);
    expect(pageRead([rendered(404)])).toBe(false);
    expect(pageRead([rendered(503)])).toBe(false);
    expect(pageRead([rendered(null)])).toBe(false);
  });
});

describe("reputation and links that carry another address", () => {
  const popular: LayerResult = { layer: "reputation", status: "ok", ms: 1, signals: [signal("reputation", "tranco_rank", -3.5, { rank: 1 })] };
  const failed: LayerResult = { layer: "page", status: "error", ms: 1, signals: [] };

  it("finds a whole address in a query parameter", () => {
    expect(carriesAddress("https://www.google.com/url?q=https://evil.example/")).toBe(true);
    expect(carriesAddress("https://example.com/login?next=http%3A%2F%2Fevil.example%2F")).toBe(true);
    expect(carriesAddress("https://example.com/search?q=phishing+test")).toBe(false);
    expect(carriesAddress("https://example.com/?next=/account")).toBe(false);
    // Without a scheme, and in the path.
    expect(carriesAddress("https://example.com/login?next=//evil.example/")).toBe(true);
    expect(carriesAddress("https://example.com/redirect/https://evil.example/")).toBe(true);
    expect(carriesAddress("https://example.com/out/https%3A%2F%2Fevil.example%2F")).toBe(true);
    expect(carriesAddress("https://example.com/docs/http-guide")).toBe(false);
  });

  it("does not let the reputation of a well-known domain clear a forwarding link whose page was not read", () => {
    expect(verdictWith([popular, failed], "https://www.google.com/")).toBe("safe");
    expect(verdictWith([popular, failed], "https://www.google.com/url?q=https://evil.example/")).toBe("unknown");
  });

  it("keeps the verdict when the page behind it was read", async () => {
    const p = await page({ status: 200, body: HTML });
    expect(verdictWith([popular, p], "https://www.google.com/url?q=https://evil.example/")).toBe("safe");
  });
});

describe("the reason names what the answer was", () => {
  it("in the language of the request", async () => {
    const reason = async (res: Partial<FetchResult>, locale: "de" | "en") => {
      answer.next = res;
      const p = await analyzePage(t);
      return agentVerdict({ result: fuse([quiet, p]), layers: [quiet, p], depth: "deep", locale, checkedUrl: t.href, domain: t.registrable }).reasons.find((r) => r.id === "page_not_loaded")?.text;
    };
    expect(await reason({ status: 404, body: "<html><body><h1>Not Found</h1></body></html>" }, "de")).toContain("HTTP 404");
    expect(await reason({ status: 200, body: "" }, "de")).toContain("Antwort ohne Inhalt");
    expect(await reason({ status: 200, body: "" }, "en")).toContain("answer without content");
  });
});

describe("fetch and browser count the same form fields", () => {
  it("uses one list of fillable fields in both checks", async () => {
    const { readFileSync } = await import("node:fs");
    const render = readFileSync(new URL("../analyzers/render.ts", import.meta.url), "utf8");
    expect(render).toContain(`querySelectorAll('${FILLABLE_FIELDS}')`);
  });
});
