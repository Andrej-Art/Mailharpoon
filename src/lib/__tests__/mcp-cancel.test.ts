import { createMcpHandler } from "@modelcontextprotocol/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runScan } from "@/lib/scan";
import { runMessageScan } from "@/lib/scan-message";

/** A cancelled call ends its check: the signal of the HTTP request reaches the scan, and an aborted scan starts nothing new. */
const seen = vi.hoisted(() => ({ signals: [] as AbortSignal[], started: () => {} }));
vi.mock("@/lib/mcp/check", () => {
  const untilAborted = ({ signal }: { signal: AbortSignal }) =>
    new Promise((_, reject) => {
      seen.signals.push(signal);
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      seen.started();
    });
  return { ENGINE_VERSION: "test", checkUrl: untilAborted, checkMessage: untilAborted };
});
const layers = vi.hoisted(() => ({ page: vi.fn(), render: vi.fn(), ai: vi.fn(), intel: vi.fn() }));
const off = vi.hoisted(() => (layer: string) => async () => ({ layer, status: "ok", ms: 0, signals: [] }));
vi.mock("@/lib/analyzers/page", async (o) => ({ ...(await o<object>()), analyzePage: layers.page }));
vi.mock("@/lib/analyzers/render", async (o) => ({ ...(await o<object>()), analyzeRender: layers.render }));
vi.mock("@/lib/analyzers/ai", async (o) => ({ ...(await o<object>()), analyzeAi: layers.ai, analyzeMessageAi: layers.ai }));
vi.mock("@/lib/analyzers/network", async (o) => ({ ...(await o<object>()), analyzeNetwork: off("network") }));
vi.mock("@/lib/analyzers/reputation", async (o) => ({ ...(await o<object>()), analyzeReputation: off("reputation") }));
vi.mock("@/lib/analyzers/intel", async (o) => ({ ...(await o<object>()), analyzeIntel: layers.intel }));

afterEach(() => {
  seen.signals.length = 0;
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("a cancelled MCP call", () => {
  it.each([
    ["check_url", { url: "https://example.com/" }],
    ["check_message", { text: "Hi Anna" }],
  ])("%s: the end of the request reaches the check, without an error in the log", async (name, args) => {
    const { createMailharpoonMcpServer } = await import("@/lib/mcp/server");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createMcpHandler(() => createMailharpoonMcpServer({ ai: false }));
    const client = new AbortController();
    const started = new Promise<void>((resolve) => (seen.started = resolve));
    const answer = handler
      .fetch(
        new Request("http://mailharpoon.test/api/mcp", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
          signal: client.signal,
        }),
      )
      .catch(() => null);
    await started;
    expect(seen.signals[0].aborted).toBe(false);
    client.abort();
    await vi.waitFor(() => expect(seen.signals[0].aborted).toBe(true));
    await Promise.resolve();
    expect(log.mock.calls.filter(([m]) => String(m).startsWith("mcp check"))).toEqual([]);
    void answer;
  });
});

describe("an aborted scan", () => {
  const opts = (signal: AbortSignal) => ({ locale: "en" as const, ai: true, signal });

  it("does not start when the call is already over", async () => {
    const gone = AbortSignal.abort(new Error("gone"));
    await expect(runScan("https://example.com/", opts(gone), () => {})).rejects.toThrow("gone");
    await expect(runMessageScan("Hi, see https://example.com/", opts(gone), () => {})).rejects.toThrow("gone");
    expect(layers.page).not.toHaveBeenCalled();
  });

  it("hands the signal to the browser check and asks no AI afterwards", async () => {
    const stop = new AbortController();
    layers.page.mockResolvedValue({ layer: "page", status: "ok", ms: 0, signals: [], data: { fetched: true, status: 200, finalUrl: "https://example.com/", forms: [], hops: [] } });
    layers.intel.mockResolvedValue({ layer: "intel", status: "ok", ms: 0, signals: [] });
    layers.render.mockImplementation(async (_t: unknown, _p: unknown, o: { signal: AbortSignal }) => {
      expect(o.signal).toBe(stop.signal);
      stop.abort(new Error("gone"));
      return { layer: "render", status: "error", ms: 0, signals: [], note: "aborted" };
    });
    await expect(runScan("https://example.com/", opts(stop.signal), () => {})).rejects.toThrow("gone");
    expect(layers.render).toHaveBeenCalledTimes(1);
    expect(layers.ai).not.toHaveBeenCalled();
  });

  it("a message whose links were cancelled asks neither the threat lists nor the AI", async () => {
    const stop = new AbortController();
    layers.page.mockImplementation(async () => {
      stop.abort(new Error("gone"));
      return { layer: "page", status: "error", ms: 0, signals: [] };
    });
    await expect(runMessageScan("Hi, see https://example.com/", opts(stop.signal), () => {})).rejects.toThrow("gone");
    expect(layers.page).toHaveBeenCalledTimes(1);
    expect(layers.intel).not.toHaveBeenCalled();
    expect(layers.ai).not.toHaveBeenCalled();
  });
});
