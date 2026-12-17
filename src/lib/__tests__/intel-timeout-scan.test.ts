import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LayerResult } from "@/lib/analyzers/types";

// The network layers answer at once; the threat lists never answer, so runScan must fall back
// to its own timeout for them.
vi.mock("@/lib/analyzers/page", () => ({
  analyzePage: async (): Promise<LayerResult> => ({ layer: "page", status: "ok", ms: 1, signals: [], data: { fetched: true, status: 200, content: true } }),
}));
vi.mock("@/lib/analyzers/network", () => ({
  analyzeNetwork: async (): Promise<LayerResult> => ({ layer: "network", status: "ok", ms: 1, signals: [] }),
}));
vi.mock("@/lib/analyzers/reputation", async (orig) => ({
  ...(await orig<typeof import("@/lib/analyzers/reputation")>()),
  analyzeReputation: async (): Promise<LayerResult> => ({ layer: "reputation", status: "ok", ms: 1, signals: [] }),
}));
vi.mock("@/lib/analyzers/intel", () => ({ analyzeIntel: () => new Promise<LayerResult>(() => {}) }));

const { runScan } = await import("@/lib/scan");

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function scanUntilIntelTimeout() {
  const done = runScan("https://small-shop.example/", { locale: "en", ai: false, render: false }, () => {});
  await vi.advanceTimersByTimeAsync(6_000);
  return done;
}

describe("runScan: threat lists out of time", () => {
  it("reports Web Risk as not checked and gives no safe verdict", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "k");
    const report = await scanUntilIntelTimeout();
    expect(report.layers.find((l) => l.layer === "intel")).toMatchObject({
      status: "error",
      note: "timeout",
      data: { sources: [{ name: "Google Web Risk", status: "error" }] },
    });
    expect(report.result).toMatchObject({ verdict: "unknown", listsUnchecked: true });
  });

  it("keeps the plain timeout without Web Risk", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "");
    const report = await scanUntilIntelTimeout();
    const intel = report.layers.find((l) => l.layer === "intel");
    expect(intel).toMatchObject({ status: "error", note: "timeout" });
    expect(intel?.data).toBeUndefined();
  });
});
