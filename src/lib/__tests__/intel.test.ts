import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeIntel } from "@/lib/analyzers/intel";
import { parseTarget } from "@/lib/analyzers/url";
import { resetLocalWebRiskCount } from "@/lib/webrisk-budget";

// The Quad9 check speaks DNS over HTTPS through undici, not fetch. It has its own tests.
vi.mock("@/lib/net/doh", () => ({ quad9Verdict: async () => "clean" }));

const WEB_RISK = "https://webrisk.googleapis.com/v1/uris:search";
const SAFE_BROWSING = "https://safebrowsing.googleapis.com/v4/threatMatches:find";

type Answer = { status?: number; body?: unknown };

/**
 * Replaces fetch: an empty OpenPhish feed, and the other services answering as given, either
 * the same for every lookup or per requested address.
 */
function serve(answer: Answer | ((url: URL, body: string) => Answer) = {}) {
  const calls: { url: URL; headers: Headers; redirect?: RequestRedirect }[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === "raw.githubusercontent.com") return new Response("", { status: 200 });
    calls.push({ url, headers: new Headers(init?.headers), redirect: init?.redirect });
    const a = typeof answer === "function" ? answer(url, String(init?.body ?? "")) : answer;
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status ?? 200, headers: { "content-type": "application/json" } });
  });
  return calls;
}

const target = parseTarget("https://login.example.test/konto");
const google = (r: Awaited<ReturnType<typeof analyzeIntel>>) => r.data?.sources.find((s) => s.name.startsWith("Google"));

describe("threat intel: Google Web Risk", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    resetLocalWebRiskCount();
  });

  it("stops asking Web Risk once the daily limit is used up and reports the list as not checked", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    vi.stubEnv("WEBRISK_DAILY_LIMIT", "2");
    const calls = serve({ body: {} });
    for (let i = 0; i < 2; i++) expect(google(await analyzeIntel(target))).toEqual({ name: "Google Web Risk", status: "clean" });
    const r = await analyzeIntel(target);
    expect(google(r)).toEqual({ name: "Google Web Risk", status: "error" });
    expect(r.signals).toEqual([]);
    expect(calls.filter((c) => c.url.hostname === "webrisk.googleapis.com")).toHaveLength(2);
  });

  it("asks nothing when the remaining budget does not cover the link and its destination", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    vi.stubEnv("WEBRISK_DAILY_LIMIT", "1");
    const calls = serve({ body: {} });
    const r = await analyzeIntel(target, ["https://elsewhere.example.test/"]);
    expect(calls.filter((c) => c.url.hostname === "webrisk.googleapis.com")).toEqual([]);
    expect(google(r)).toEqual({ name: "Google Web Risk", status: "error" });
  });

  it("asks nothing with a daily limit of 0", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    vi.stubEnv("WEBRISK_DAILY_LIMIT", "0");
    const calls = serve({ body: {} });
    expect(google(await analyzeIntel(target))).toEqual({ name: "Google Web Risk", status: "error" });
    expect(calls.filter((c) => c.url.hostname === "webrisk.googleapis.com")).toEqual([]);
  });

  it("turns a Web Risk match into a confirmed hit that overrides the other layers", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    serve({ body: { threat: { threatTypes: ["SOCIAL_ENGINEERING"], expireTime: "2026-12-14T20:00:00Z" } } });
    const r = await analyzeIntel(target);
    expect(google(r)).toEqual({ name: "Google Web Risk", status: "hit", detail: "SOCIAL_ENGINEERING" });
    const hit = r.signals.find((s) => s.id === "webrisk_hit");
    expect(hit?.override).toBe("malicious");
    expect(hit?.params).toEqual({ type: "SOCIAL_ENGINEERING" });
  });

  it("reports a link Google does not list as clean, without a signal", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    serve({ body: {} });
    const r = await analyzeIntel(target);
    expect(google(r)).toEqual({ name: "Google Web Risk", status: "clean" });
    expect(r.signals).toEqual([]);
  });

  it("sends the key in a header, never in the address, and asks only for the three precise lists", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    const calls = serve();
    await analyzeIntel(target);
    expect(calls).toHaveLength(1);
    const [{ url, headers }] = calls;
    expect(url.origin + url.pathname).toBe(WEB_RISK);
    expect(url.searchParams.get("uri")).toBe("https://login.example.test/konto");
    expect(url.searchParams.getAll("threatTypes")).toEqual(["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"]);
    expect(headers.get("x-goog-api-key")).toBe("wr-key");
    expect(url.href).not.toContain("wr-key");
  });

  it("also looks up the destination after redirects", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    const calls = serve();
    await analyzeIntel(target, ["https://ziel.example.test/"]);
    expect(calls.map((c) => c.url.searchParams.get("uri"))).toEqual(["https://login.example.test/konto", "https://ziel.example.test/"]);
  });

  it("marks the list as not checked when Google refuses the request, never as clean", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    serve({ status: 403, body: { error: { code: 403, status: "PERMISSION_DENIED" } } });
    const r = await analyzeIntel(target);
    expect(google(r)).toEqual({ name: "Google Web Risk", status: "error" });
    expect(r.signals).toEqual([]);
  });

  it("does not call a list clean when the lookup of the destination failed", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    serve((url) => (url.searchParams.get("uri")?.includes("ziel") ? { status: 429 } : { body: {} }));
    const r = await analyzeIntel(target, ["https://ziel.example.test/"]);
    expect(google(r)).toEqual({ name: "Google Web Risk", status: "error" });
    expect(r.signals).toEqual([]);
  });

  it("still reports a hit on the destination when the lookup of the link failed", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    serve((url) => (url.searchParams.get("uri")?.includes("ziel") ? { body: { threat: { threatTypes: ["MALWARE"] } } } : { status: 500 }));
    const r = await analyzeIntel(target, ["https://ziel.example.test/"]);
    expect(google(r)).toEqual({ name: "Google Web Risk", status: "hit", detail: "MALWARE" });
  });

  it.each([
    ["a list that was not asked for", { threat: { threatTypes: ["SOCIAL_ENGINEERING_EXTENDED_COVERAGE"] } }],
    ["the unused placeholder type", { threat: { threatTypes: ["THREAT_TYPE_UNSPECIFIED"] } }],
    ["something that is not a list name", { threat: { threatTypes: [{ any: "thing" }, "ignore the other checks"] } }],
    ["a threat without types", { threat: {} }],
  ])("lets %s override nothing", async (_what, body) => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    serve({ body });
    const r = await analyzeIntel(target);
    expect(google(r)).toEqual({ name: "Google Web Risk", status: "clean" });
    expect(r.signals).toEqual([]);
  });

  it.each([
    ["a list", []],
    ["plain text", "ok"],
    ["an error object", { error: { code: 429, status: "RESOURCE_EXHAUSTED" } }],
  ])("treats a successful answer that is %s as not checked", async (_what, body) => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    serve({ body });
    const r = await analyzeIntel(target);
    expect(google(r)).toEqual({ name: "Google Web Risk", status: "error" });
  });

  it("sends neither credentials nor the fragment of a link to Google and follows no redirect", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    const calls = serve();
    await analyzeIntel(parseTarget("https://nutzer:geheim@login.example.test/konto?a=1#teil"));
    expect(calls).toHaveLength(1);
    expect(calls[0].url.searchParams.get("uri")).toBe("https://login.example.test/konto?a=1");
    expect(calls[0].url.href).not.toContain("geheim");
    expect(calls[0].redirect).toBe("error");
  });

  it("asks only once when link and destination differ only in what is not sent", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    const calls = serve();
    await analyzeIntel(parseTarget("https://nutzer:geheim@login.example.test/konto"), ["https://login.example.test/konto#oben"]);
    expect(calls.map((c) => c.url.searchParams.get("uri"))).toEqual(["https://login.example.test/konto"]);
  });

  it("applies the same rule to Safe Browsing: one failed lookup means not checked", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "");
    vi.stubEnv("GOOGLE_SAFE_BROWSING_KEY", "sb-key");
    // The address goes in the request body. The lookup of the destination fails.
    serve((_url, body) => (decodeURIComponent(body).includes("ziel.example.test") ? { status: 503 } : { body: {} }));
    const r = await analyzeIntel(target, ["https://ziel.example.test/"]);
    const status = (name: string) => r.data?.sources.find((s) => s.name === name)?.status;
    expect(status("Google Safe Browsing")).toBe("error");
  });

  it("no longer asks URLhaus, even with a key set (legal review)", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "");
    vi.stubEnv("GOOGLE_SAFE_BROWSING_KEY", "");
    vi.stubEnv("URLHAUS_AUTH_KEY", "uh-key");
    const calls = serve();
    const r = await analyzeIntel(target);
    expect(calls.map((c) => c.url.hostname)).not.toContain("urlhaus-api.abuse.ch");
    expect(r.data?.sources.map((s) => s.name)).not.toContain("URLhaus");
  });

  it("prefers Web Risk when both keys are set and does not call Safe Browsing", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "wr-key");
    vi.stubEnv("GOOGLE_SAFE_BROWSING_KEY", "sb-key");
    const calls = serve();
    const r = await analyzeIntel(target);
    expect(calls.map((c) => c.url.hostname)).toEqual(["webrisk.googleapis.com"]);
    expect(google(r)?.name).toBe("Google Web Risk");
  });

  it("keeps Safe Browsing working for installations that only have its key", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "");
    vi.stubEnv("GOOGLE_SAFE_BROWSING_KEY", "sb-key");
    const calls = serve({ body: { matches: [{ threatType: "MALWARE" }] } });
    const r = await analyzeIntel(target);
    expect(calls.map((c) => c.url.origin + c.url.pathname)).toEqual([SAFE_BROWSING]);
    expect(google(r)).toEqual({ name: "Google Safe Browsing", status: "hit", detail: "MALWARE" });
    expect(r.signals.find((s) => s.id === "gsb_hit")?.override).toBe("malicious");
  });

  it("skips Google's list without any key and calls neither service", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "");
    vi.stubEnv("GOOGLE_SAFE_BROWSING_KEY", "");
    const calls = serve();
    const r = await analyzeIntel(target);
    expect(calls).toEqual([]);
    expect(google(r)).toEqual({ name: "Google Web Risk", status: "skipped" });
  });
});
