import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { fuse } from "@/lib/analyzers/fusion";
import type { PageData } from "@/lib/analyzers/page";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { agentVerdict, intentConflict } from "@/lib/mcp/agent-verdict";
import { checkUrl } from "@/lib/mcp/check";
import { CHARACTER_LIMIT, createMailharpoonMcpServer, type McpServerConfig } from "@/lib/mcp/server";
import { checkUrl as guardCheckUrl } from "../../../integrations/claude-code/scripts/guard.mjs";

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
    // Each description names the other tool, and every field of every answer says what it means.
    const message = tools.find((t) => t.name === "check_message")!;
    expect(url.description).toContain("check_message");
    expect(message.description).toContain("check_url");
    for (const t of [url, message]) {
      const fields = { ...t.inputSchema.properties, ...(t.outputSchema as { properties: object }).properties } as Record<string, { description?: string }>;
      expect(Object.entries(fields).filter(([, f]) => !f.description).map(([name]) => name)).toEqual([]);
    }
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

  it("gives the readable text first and the same data as JSON after it", async () => {
    const client = await connect();
    for (const call of [
      { name: "check_url", arguments: { url: "https://example.com/", depth: "fast" } },
      { name: "check_message", arguments: { text: "Hi Anna, are we still on for lunch on Friday?" } },
    ]) {
      const r = await client.callTool(call);
      const [text, json, ...more] = (r.content as { text: string }[]).map((c) => c.text);
      expect(text).toMatch(/^decision: (allow|ask|deny)\n/);
      expect(JSON.parse(json)).toEqual(r.structuredContent);
      expect(more).toEqual([]);
    }
    await client.close();
  });

  it("leaves the JSON text out as a whole when a very long link would pass the limit", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "check_url", arguments: { url: `https://example.com/${"\u4e2d".repeat(4000)}`, depth: "fast" } });
    expect(r.isError).toBeFalsy();
    const content = r.content as { text: string }[];
    expect(content).toHaveLength(1);
    expect(content[0].text.length).toBeLessThan(CHARACTER_LIMIT);
    expect((r.structuredContent as { checked_url: string }).checked_url.length).toBeGreaterThan(CHARACTER_LIMIT);
    await client.close();
  });

  it("refuses unknown arguments with an error that names them", async () => {
    const client = await connect();
    for (const call of [
      { name: "check_url", arguments: { url: "https://example.com/", depth: "fast", dept: "deep" } },
      { name: "check_message", arguments: { text: "Hi Anna", dept: "deep" } },
    ]) {
      const r = await client.callTool(call);
      expect(r.isError).toBe(true);
      expect(JSON.stringify(r.content)).toContain("dept");
    }
    await client.close();
  });

  it("answers the link guard, which sends url, depth and language", async () => {
    const handler = createMcpHandler(() => createMailharpoonMcpServer({ ai: false }));
    const cfg = { endpoint: "http://mailharpoon.test/api/mcp", language: "de" };
    const v = await guardCheckUrl(cfg, "https://example.com/", "fast", (url: RequestInfo | URL, init?: RequestInit) => handler.fetch(new Request(url, { ...init, redirect: "follow" })));
    expect(v).toMatchObject({ decision: "ask" });
    expect(v.error).toBeUndefined();
  });

  it("returns tool errors for bad input and for callers over their limit", async () => {
    const client = await connect({ ai: false, limit: () => ({ ok: false, retryAfter: 42 }) });
    const limited = await client.callTool({ name: "check_url", arguments: { url: "https://example.com", depth: "fast" } });
    expect(limited.isError).toBe(true);
    expect(JSON.stringify(limited.content)).toContain("42");
    // Only a refused deep check points to "fast", which has an allowance of its own.
    expect(JSON.stringify(limited.content)).not.toContain("triage");
    const deep = await client.callTool({ name: "check_url", arguments: { url: "https://example.com" } });
    expect(JSON.stringify(deep.content)).toMatch(/42.*fast.*triage/);
    await client.close();
    const open = await connect();
    const invalid = await open.callTool({ name: "check_url", arguments: { url: "ftp://example.com/file", depth: "fast", language: "de" } });
    expect(invalid.isError).toBe(true);
    expect(JSON.stringify(invalid.content)).toContain("keine prüfbare");
    expect(JSON.stringify(invalid.content)).toContain("https://example.com/seite");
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
