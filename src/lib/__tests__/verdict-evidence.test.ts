import { describe, expect, it, vi } from "vitest";
import { fuse, withEvidence } from "@/lib/analyzers/fusion";
import type { PageData } from "@/lib/analyzers/page";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { checkUrl, messageDecision } from "@/lib/mcp/check";
import { runScan } from "@/lib/scan";
import { runMessageScan } from "@/lib/scan-message";

// Every check that needs the network fails, the way it does when the site cannot be reached.
const { failed } = vi.hoisted(() => ({
  failed: (layer: LayerResult["layer"]) => async (): Promise<LayerResult> => ({ layer, status: "error", ms: 1, signals: [], note: "failed" }),
}));
vi.mock("@/lib/analyzers/page", async (importOriginal) => ({ ...(await importOriginal<object>()), analyzePage: failed("page") }));
vi.mock("@/lib/analyzers/network", async (importOriginal) => ({ ...(await importOriginal<object>()), analyzeNetwork: failed("network") }));
// No browser either: render reports that it is not available here, as on a host without one.
vi.mock("@/lib/analyzers/render", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  analyzeRender: async (): Promise<LayerResult> => ({ layer: "render", status: "skipped", ms: 0, signals: [], note: "unavailable" }),
}));
vi.mock("@/lib/analyzers/intel", async (importOriginal) => ({ ...(await importOriginal<object>()), analyzeIntel: failed("intel") }));
vi.mock("@/lib/analyzers/reputation", async (importOriginal) => ({ ...(await importOriginal<object>()), analyzeReputation: failed("reputation") }));

const quiet: LayerResult = { layer: "lexical", status: "ok", ms: 1, signals: [signal("lexical", "ml_domain", -1)] };
const loaded: LayerResult<Partial<PageData>> = { layer: "page", status: "ok", ms: 1, signals: [], data: { fetched: true, status: 200, content: true, forms: [] } };
const judged = (layers: LayerResult[]) => withEvidence(fuse(layers), layers).verdict;

describe("verdict without enough signals", () => {
  it("is no verdict when every layer failed", () => {
    const layers: LayerResult[] = (["lexical", "brand", "page", "network", "reputation"] as const).map((layer) => ({ layer, status: "error", ms: 1, signals: [] }));
    expect(fuse(layers).verdict).toBe("safe"); // what the bare fusion says, and why this step exists
    expect(judged(layers)).toBe("unknown");
  });

  it("never claims high or medium confidence when there is no verdict", () => {
    // Even when the bare fusion would be confident (several layers ran, but no page and no reputation).
    const ran: LayerResult[] = (["lexical", "brand", "network", "intel"] as const).map((layer) => ({ layer, status: "ok", ms: 1, signals: [] }));
    expect(fuse(ran).confidence).toBe("medium");
    expect(withEvidence(fuse(ran), ran)).toMatchObject({ verdict: "unknown", confidence: "low" });
  });

  it("is no verdict when only the address was read", () => {
    expect(judged([quiet])).toBe("unknown");
    expect(judged([quiet, { ...loaded, data: { fetched: false, status: null, content: false, forms: [] } }])).toBe("unknown");
    expect(withEvidence(fuse([quiet]), [quiet]).confidence).toBe("low");
  });

  it("calls a site safe once its page was read, or when its reputation clears it", () => {
    expect(judged([quiet, loaded])).toBe("safe");
    expect(judged([quiet, { layer: "render", status: "ok", ms: 1, signals: [], data: { status: 200, page: { content: true } } }])).toBe("safe");
    const popular: LayerResult = { layer: "reputation", status: "ok", ms: 1, signals: [signal("reputation", "tranco_rank", -3.5, { rank: 1 })] };
    expect(judged([quiet, popular])).toBe("safe");
  });

  it("keeps evidence for a suspicious or dangerous verdict, page or not", () => {
    const odd: LayerResult = { layer: "lexical", status: "ok", ms: 1, signals: [signal("lexical", "ml_domain", 1.5)] };
    expect(judged([odd])).toBe("suspicious");
    const bad: LayerResult = { layer: "brand", status: "ok", ms: 1, signals: [signal("brand", "typosquat", 2.8), signal("brand", "brand_in_host", 1.0)] };
    expect(judged([bad, odd])).toBe("dangerous");
  });

  it("gives the same answer on the website, in the report and over MCP when every network check fails", async () => {
    const events: string[] = [];
    const report = await runScan("https://baeckerei-meier-muenchen.de/", { locale: "de", ai: false, intel: false, render: false }, (e) => {
      if (e.type === "layer") events.push(e.preliminary.verdict);
    });
    expect(report.layers.filter((l) => l.status === "ok").map((l) => l.layer).sort()).toEqual(["brand", "lexical"]);
    expect(report.result).toMatchObject({ verdict: "unknown", confidence: "low" });
    // Not even a preliminary "safe" while the checks run.
    expect(events).not.toContain("safe");

    const deep = await checkUrl({ url: "https://baeckerei-meier-muenchen.de/", depth: "deep", locale: "en", ai: false, intel: false });
    expect(deep).toMatchObject({ verdict: "unknown", confidence: "low", decision: "ask", complete: false });
    const fast = await checkUrl({ url: "https://baeckerei-meier-muenchen.de/", depth: "fast", locale: "en", ai: false });
    expect(fast).toMatchObject({ verdict: "unknown", confidence: "low", decision: "ask", needs_deep_check: true });
  });

  it("gives a message no credit for a link that could not be checked", async () => {
    const report = await runMessageScan("Hallo, hier ist der Plan für morgen: https://baeckerei-meier-muenchen.de/plan", { locale: "de", ai: false }, () => {});
    expect(report.links?.map((l) => l.verdict)).toEqual(["unknown"]);
    const links = report.layers.find((l) => l.layer === "links");
    expect(links?.signals.map((x) => [x.id, x.weight])).toEqual([["link_unknown", 0]]);
  });

  it("never lets a message without a verdict through over MCP", () => {
    expect(messageDecision("unknown")).toBe("ask");
    expect(messageDecision("safe")).toBe("allow");
    expect(messageDecision("suspicious")).toBe("ask");
    expect(messageDecision("dangerous")).toBe("deny");
  });
});
