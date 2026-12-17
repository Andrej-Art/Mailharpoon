import { describe, expect, it, vi } from "vitest";
import type { Report } from "@/lib/scan";

// check_message: a message whose link could not be checked against every threat list set up does not
// get "allow". The message scan is stubbed.
const report = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/scan-message", () => ({ runMessageScan: async () => report.value }));
const { checkMessage } = await import("@/lib/mcp/check");

const message = (listsUnchecked: boolean): Report => ({
  id: "x",
  mode: "message",
  scannedAt: "",
  links: [{ url: "https://shop.example/", domain: "shop.example", score: 25, verdict: listsUnchecked ? "unknown" : "safe", top: [], ...(listsUnchecked ? { listsUnchecked } : {}) }],
  result: { probability: 0.2, score: 20, verdict: "safe", confidence: "medium", topSignals: [], logit: -1.4 },
  layers: [{ layer: "message", status: "ok", ms: 1, signals: [] }],
  durationMs: 1,
  version: "2",
});

describe("check_message when a link's threat lists were not all asked", () => {
  it("asks instead of allowing", async () => {
    report.value = message(false);
    const ok = await checkMessage({ text: "Hi", locale: "en", ai: false });
    expect(ok).toMatchObject({ decision: "allow", complete: true });
    report.value = message(true);
    const r = await checkMessage({ text: "Hi", locale: "en", ai: false });
    expect(r).toMatchObject({ decision: "ask", complete: false });
    expect(r.summary).toMatch(/not every threat list could be asked/);
    expect((await checkMessage({ text: "Hi", locale: "de", ai: false })).summary).toMatch(/nicht jede Warnliste/);
  });
});
