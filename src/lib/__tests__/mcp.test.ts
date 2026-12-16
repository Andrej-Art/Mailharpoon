import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { fuse } from "@/lib/analyzers/fusion";
import type { PageData } from "@/lib/analyzers/page";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { agentVerdict, intentConflict } from "@/lib/mcp/agent-verdict";
import { checkUrl } from "@/lib/mcp/check";
import { createMailharpoonMcpServer, type McpServerConfig } from "@/lib/mcp/server";

const page = (forms: Partial<PageData["forms"][number]>[], fetched = true): LayerResult<Partial<PageData>> => ({
  layer: "page",
  status: "ok",
  ms: 1,
  signals: [],
  data: { fetched, status: fetched ? 200 : null, content: fetched, finalUrl: "https://shop.example/track", forms: forms.map((f) => ({ action: "", actionDomain: null, method: "post", hasPassword: false, hasEmail: false, hasCard: false, external: false, ...f })) },
});

const verdictFor = (layers: LayerResult[], opts: { depth?: "fast" | "deep"; intent?: string } = {}) =>
  agentVerdict({ result: fuse(layers), layers, depth: opts.depth ?? "deep", locale: "en", checkedUrl: "https://shop.example/track", domain: "shop.example", intent: opts.intent });

describe("agent verdict", () => {
  it("maps the fused verdict to allow, ask and deny", () => {
    const quiet: LayerResult = { layer: "lexical", status: "ok", ms: 1, signals: [signal("lexical", "ml_domain", -1)] };
    expect(verdictFor([quiet, page([])]).decision).toBe("allow");
    const odd: LayerResult = { layer: "lexical", status: "ok", ms: 1, signals: [signal("lexical", "ml_domain", 1.5)] };
    expect(verdictFor([odd, page([])]).decision).toBe("ask");
    const bad: LayerResult = { layer: "brand", status: "ok", ms: 1, signals: [signal("brand", "typosquat", 2.8), signal("brand", "brand_in_host", 1.0)] };
    expect(verdictFor([bad, { ...odd }, page([])]).decision).toBe("deny");
  });

  it("never answers allow for an unknown site when only the address was read", () => {
    const quiet: LayerResult = { layer: "lexical", status: "ok", ms: 1, signals: [signal("lexical", "ml_domain", -1)] };
    const v = verdictFor([quiet], { depth: "fast" });
    expect(v.decision).toBe("ask");
    expect(v.needs_deep_check).toBe(true);
    expect(v.complete).toBe(false);
    expect(v.checks_skipped).toContain("page");
    // A very popular site is vouched for by its reputation, also in a fast check.
    const popular: LayerResult = { layer: "reputation", status: "ok", ms: 1, signals: [signal("reputation", "tranco_rank", -3.5, { rank: 1 })] };
    expect(verdictFor([quiet, popular], { depth: "fast" }).decision).toBe("allow");
  });

  it("does not call an unloaded page safe", () => {
    const quiet: LayerResult = { layer: "lexical", status: "ok", ms: 1, signals: [signal("lexical", "ml_domain", -1)] };
    const v = verdictFor([quiet, { ...page([], false), data: { fetched: false, error: "timeout", finalUrl: "", forms: [] } }]);
    expect(v.decision).toBe("ask");
    expect(v.complete).toBe(false);
    expect(v.reasons[0].id).toBe("page_not_loaded");
  });

  it("raises a page that asks for data the stated task does not need, and never lowers", () => {
    const quiet: LayerResult = { layer: "lexical", status: "ok", ms: 1, signals: [signal("lexical", "ml_domain", -1)] };
    const login = page([{ hasPassword: true }]);
    expect(verdictFor([quiet, login], { intent: "track my parcel" })).toMatchObject({ decision: "ask", intent_conflict: ["password"], page_requests: ["password"] });
    expect(verdictFor([quiet, login], { intent: "log in to my bank account" }).decision).toBe("allow");
    const bad: LayerResult = { layer: "brand", status: "ok", ms: 1, signals: [signal("brand", "homoglyph", 3.5), signal("brand", "typosquat", 1.5)] };
    expect(verdictFor([bad, login], { intent: "log in to my bank account" }).decision).toBe("deny");
  });

  it("reads German and English intents", () => {
    expect(intentConflict("Paket verfolgen", ["password", "payment_card"])).toEqual(["password", "payment_card"]);
    expect(intentConflict("Rechnung bezahlen", ["payment_card", "bank_details"])).toEqual([]);
    expect(intentConflict("Im Kundenkonto anmelden", ["password", "one_time_code"])).toEqual([]);
    expect(intentConflict(undefined, ["password"])).toEqual([]);
  });

  it("explains in the requested language", async () => {
    const de = await checkUrl({ url: "http://paypa1.com/signin", depth: "fast", locale: "de", ai: false });
    expect(de.summary).toMatch(/Gefährlich|Verdächtig/);
    expect(de.reasons.some((r) => /PayPal/.test(r.text))).toBe(true);
  });
});

describe("MCP over HTTP", () => {
  const connect = async (config: McpServerConfig = { ai: false }) => {
    const handler = createMcpHandler(() => createMailharpoonMcpServer(config));
    const transport = new StreamableHTTPClientTransport(new URL("http://mailharpoon.test/api/mcp"), {
      fetch: (input, init) => handler.fetch(new Request(input, init)),
    });
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(transport);
    return client;
  };

  it("lists both tools with schemas", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["check_message", "check_url"]);
    const url = tools.find((t) => t.name === "check_url")!;
    expect(url.annotations?.readOnlyHint).toBe(true);
    expect(Object.keys(url.inputSchema.properties ?? {})).toEqual(expect.arrayContaining(["url", "depth", "intent", "language"]));
    expect(url.outputSchema).toBeDefined();
    await client.close();
  });

  it("checks a link offline and returns a structured verdict", async () => {
    const client = await connect();
    const phish = await client.callTool({ name: "check_url", arguments: { url: "http://paypal.com.secure-login-verify.top/signin", depth: "fast" } });
    expect(phish.isError).toBeFalsy();
    expect(phish.structuredContent).toMatchObject({ decision: "deny", depth: "fast" });
    const google = await client.callTool({ name: "check_url", arguments: { url: "https://www.google.com/", depth: "fast" } });
    expect(google.structuredContent).toMatchObject({ decision: "allow" });
    const unknown = await client.callTool({ name: "check_url", arguments: { url: "https://baeckerei-meier-muenchen.de/", depth: "fast" } });
    expect(unknown.structuredContent).toMatchObject({ decision: "ask", verdict: "unknown", needs_deep_check: true });
    await client.close();
  });

  it("returns tool errors for bad input and for callers over their limit", async () => {
    const client = await connect({ ai: false, limit: () => ({ ok: false, retryAfter: 42 }) });
    const limited = await client.callTool({ name: "check_url", arguments: { url: "https://example.com", depth: "fast" } });
    expect(limited.isError).toBe(true);
    expect(JSON.stringify(limited.content)).toContain("42");
    await client.close();
    const open = await connect();
    const invalid = await open.callTool({ name: "check_url", arguments: { url: "ftp://example.com/file", depth: "fast", language: "de" } });
    expect(invalid.isError).toBe(true);
    expect(JSON.stringify(invalid.content)).toContain("keine prüfbare");
    await open.close();
  });
});

describe("agent verdict wording", () => {
  it("names the intent conflict instead of calling a clean page suspicious", () => {
    const quiet: LayerResult = { layer: "lexical", status: "ok", ms: 1, signals: [signal("lexical", "ml_domain", -1)] };
    const v = agentVerdict({ result: fuse([quiet]), layers: [quiet, page([{ hasPassword: true }])], depth: "deep", locale: "de", checkedUrl: "https://x.example", domain: "x.example", intent: "Paket verfolgen" });
    expect(v.decision).toBe("ask");
    expect(v.summary).toContain("ein Passwort");
    expect(v.summary).not.toContain("Verdächtig");
    expect(v.checks_skipped).toEqual(expect.arrayContaining(["render", "ai", "intel"]));
  });
});
