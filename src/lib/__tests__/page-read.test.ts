import { beforeEach, describe, expect, it, vi } from "vitest";
import { carriesAddress, fuse, pageRead, withEvidence } from "@/lib/analyzers/fusion";
import { analyzePage, emptyPageData, type PageData } from "@/lib/analyzers/page";
import type { RenderData } from "@/lib/analyzers/render";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { parseTarget } from "@/lib/analyzers/url";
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
  ] as const) {
    it(`does not read ${name}`, async () => {
      const p = await page(res);
      expect(p.status).toBe("ok"); // the fetch worked, the answer showed nothing
      expect(pageRead([p])).toBe(false);
      expect(verdictWith([p])).toBe("unknown");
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
