// A fast check of a platform address that rests on the platform alone tells the agent so and asks
// for a full check, without changing decision, score, verdict or confidence. Counter-cases keep today's answer.
import { describe, expect, it } from "vitest";
import { fuse, type Fused } from "@/lib/analyzers/fusion";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { agentVerdict, onlyPlatformCounted, type Depth } from "@/lib/mcp/agent-verdict";
import { fastLayers } from "@/lib/analyzers/fast";
import { resolveTarget } from "@/lib/mcp/check";
import { decide, readConfig } from "../../../integrations/claude-code/scripts/guard.mjs";

const PLATFORM_URL = "https://mein-blog.pages.dev/";
const layersOf = (url: string) => fastLayers(resolveTarget(url).target);

/** Fast layers of the platform address, with extra signals added to the first layer. */
function withExtra(extra: { id: string; weight: number }[]): LayerResult[] {
  const layers = layersOf(PLATFORM_URL).map((l) => ({ ...l, signals: [...l.signals] }));
  const first = layers.find((l) => l.signals.some((s) => s.id === "free_hosting"))!;
  for (const e of extra) first.signals.push(signal(first.layer, e.id, e.weight));
  return layers;
}

const verdictOf = (layers: LayerResult[], opts: { depth?: Depth; locale?: "de" | "en"; result?: Fused } = {}) =>
  agentVerdict({ result: opts.result ?? fuse(layers), layers, depth: opts.depth ?? "fast", locale: opts.locale ?? "en", checkedUrl: PLATFORM_URL, domain: "mein-blog.pages.dev" });

describe("platform address, fast check, only the platform counted", () => {
  it("rests on free_hosting and user_content_platform alone and is suspicious", () => {
    const layers = layersOf(PLATFORM_URL);
    expect(onlyPlatformCounted(layers)).toBe(true);
    expect(fuse(layers).verdict).toBe("suspicious");
  });

  it("keeps decision, score, verdict and confidence; says only the platform counted; asks for a deep check", () => {
    const layers = layersOf(PLATFORM_URL);
    const r = fuse(layers);
    for (const locale of ["de", "en"] as const) {
      const v = verdictOf(layers, { locale });
      expect([v.decision, v.score, v.verdict, v.confidence]).toEqual(["ask", r.score, r.verdict, r.confidence]);
      expect(v.needs_deep_check).toBe(true);
      expect(v.complete).toBe(false);
      expect(v.reasons[0].id).toBe("platform_address_only");
      expect(v.reasons[0].weight).toBe(0);
      expect(v.reasons.some((x) => x.id === "address_only")).toBe(false);
      // The platform signals stay among the reasons, with their weights.
      expect(v.reasons.filter((x) => x.id === "free_hosting" || x.id === "user_content_platform").every((x) => x.weight > 0)).toBe(true);
      // Fixed text without host or page name.
      expect(v.reasons[0].text).not.toContain("mein-blog");
      expect(v.summary).not.toContain("mein-blog");
    }
    expect(verdictOf(layers, { locale: "de" }).summary).toBe(
      `Seite auf einer Hosting-Plattform, auf der jeder veröffentlichen kann (${r.score}/100). Nur die Adresse wurde geprüft. Nicht öffnen, bevor sie mit depth "deep" geprüft ist oder die Person zugestimmt hat.`,
    );
    expect(verdictOf(layers, { locale: "en" }).summary).toBe(
      `Page on a hosting platform where anyone can publish (${r.score}/100). Only the address was checked. Do not open it before it has been checked with depth "deep" or the person has agreed.`,
    );
    expect(verdictOf(layers, { locale: "de" }).reasons[0].text).toBe('Der Score beruht nur darauf, dass die Seite auf einer Hosting-Plattform liegt. Mit depth "deep" prüfen. Geht das nicht, erst die Person fragen.');
    expect(verdictOf(layers, { locale: "en" }).reasons[0].text).toBe('The score rests only on the page being on a hosting platform. Check it with depth "deep". If that is not possible, ask the person first.');
  });
});

describe("counter-cases keep today's answer", () => {
  const today = (v: ReturnType<typeof verdictOf>) => {
    expect(v.reasons.some((x) => x.id === "platform_address_only")).toBe(false);
    expect(v.summary.startsWith("Page on a hosting platform")).toBe(false);
  };

  it.each([
    ["the platform model raised the name", [{ id: "ml_platform_label", weight: 0.99 }]],
    ["another signal, however small", [{ id: "double_slash_path", weight: 0.2 }]],
    ["path keywords", [{ id: "path_keywords", weight: 0.7 }]],
    ["an unverified brand on the platform", [{ id: "brand_platform_unverified", weight: 1.2 }]],
    ["an open redirect parameter", [{ id: "open_redirect_param", weight: 0.8 }]],
  ])("%s", (_, extra) => {
    const layers = withExtra(extra);
    expect(onlyPlatformCounted(layers)).toBe(false);
    const r = fuse(layers);
    const v = verdictOf(layers);
    today(v);
    if (r.verdict === "suspicious") {
      expect(v.summary).toBe(`Suspicious (${r.score}/100): continue only after checking with the person.`);
      expect(v.complete).toBe(true);
      expect(v.needs_deep_check).toBe(false);
    }
  });

  it("a deep check", () => {
    const layers = layersOf(PLATFORM_URL);
    const v = verdictOf(layers, { depth: "deep" });
    today(v);
    expect(v.needs_deep_check).toBe(false);
  });

  it("a dangerous verdict", () => {
    const layers = layersOf(PLATFORM_URL);
    const v = verdictOf(layers, { result: { ...fuse(layers), verdict: "dangerous", score: 90 } });
    today(v);
    expect(v.decision).toBe("deny");
  });

  it("a host off the platforms", () => {
    expect(onlyPlatformCounted(layersOf("https://example.org/"))).toBe(false);
  });
});

describe("link guard keeps its decision for such a platform address", () => {
  const v = verdictOf(layersOf(PLATFORM_URL));
  const fetchImpl = (async () =>
    new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: { ...v } } }), { headers: { "content-type": "application/json" } })) as typeof fetch;
  const ev = { hook_event_name: "PreToolUse", tool_name: "WebFetch", tool_input: { url: PLATFORM_URL, prompt: "Summarise" }, permission_mode: "default" };
  const run = async (env: Record<string, string>) => (await decide(ev, readConfig({ MAILHARPOON_CACHE: "0", ...env }), { fetchImpl }))?.hookSpecificOutput?.permissionDecision;

  it("asks with DEPTH=fast and denies with STRICT=1", async () => {
    expect(await run({ MAILHARPOON_DEPTH: "fast" })).toBe("ask");
    expect(await run({ MAILHARPOON_DEPTH: "fast", MAILHARPOON_STRICT: "1" })).toBe("deny");
  });
});
