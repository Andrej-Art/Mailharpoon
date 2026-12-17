import { afterEach, describe, expect, it, vi } from "vitest";
import { fuse, withEvidence } from "@/lib/analyzers/fusion";
import type { LayerResult } from "@/lib/analyzers/types";
import { intelTimedOut } from "@/lib/scan";
import { webRiskInAnswer } from "../../../scripts/bench-agent/agent";

afterEach(() => vi.unstubAllEnvs());

const page: LayerResult = { layer: "page", status: "ok", ms: 1, signals: [], data: { fetched: true, status: 200, content: true } };

describe("threat lists out of time", () => {
  it("counts Web Risk as not checked when it is set up", () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "k");
    const intel = intelTimedOut();
    expect(intel).toMatchObject({ layer: "intel", status: "error", note: "timeout", data: { sources: [{ name: "Google Web Risk", status: "error" }] } });
    const layers = [intel, page];
    expect(withEvidence(fuse(layers), layers, "https://small-shop.example/")).toMatchObject({ verdict: "unknown", listsUnchecked: true });
  });

  it("changes nothing without Web Risk", () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "");
    const intel = intelTimedOut();
    expect(intel.data).toBeUndefined();
    const layers = [intel, page];
    expect(withEvidence(fuse(layers), layers, "https://small-shop.example/").verdict).toBe("safe");
  });
});

describe("bench-agent: error answers", () => {
  it("lets an error answer without lists pass only when it carries no decision", () => {
    expect(webRiskInAnswer({ error: "rate_limited" }, { isError: true })).toBeNull();
    expect(webRiskInAnswer({ decision: "ask" }, { isError: true })).toMatch(/lists_checked missing/);
  });
});
