import { describe, expect, it, vi } from "vitest";
import type { LayerResult } from "@/lib/analyzers/types";
import type { Report } from "@/lib/scan";

// check_message for a message that is dangerous only through a Google Web Risk match on a link: the
// summary follows the threat type, stays qualified, and only phishing is called a scam attempt.
const report = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/scan-message", () => ({ runMessageScan: async () => report.value }));
const { checkMessage } = await import("@/lib/mcp/check");

const withMatch = (type: string, restsOnWebRisk = true): Report => {
  const link = { url: "https://x.example/", domain: "x.example", score: 98, verdict: "dangerous" as const, top: [], webRisk: type, restsOnWebRisk };
  const links: LayerResult = { layer: "links", status: "ok", ms: 1, signals: [], data: [link] };
  return {
    id: "x",
    mode: "message",
    scannedAt: "",
    links: [link],
    result: { probability: 0.98, score: 98, verdict: "dangerous", confidence: "high", topSignals: [], logit: 4, ...(restsOnWebRisk ? { restsOnWebRisk } : {}) },
    layers: [links],
    durationMs: 1,
    version: "2",
  };
};
const summary = async (type: string, locale: "de" | "en", rests = true) => {
  report.value = withMatch(type, rests);
  return (await checkMessage({ text: "Hi", locale, ai: false })).summary;
};

describe("check_message summary for Web Risk matches", () => {
  it("calls only phishing a scam attempt and fits the advice to the threat", async () => {
    expect(await summary("SOCIAL_ENGINEERING", "en")).toMatch(/^Likely a scam attempt .*suspected scam site/);
    expect(await summary("MALWARE", "en")).toMatch(/^Likely a harmful message .*may host malware.*do not download/);
    expect(await summary("UNWANTED_SOFTWARE", "en")).toMatch(/^Likely a harmful message .*unwanted software.*do not install/);
    expect(await summary("MALWARE", "de")).toMatch(/^Wahrscheinlich gefährliche Nachricht .*Schadsoftware.*nichts herunterladen/);
    expect(await summary("UNWANTED_SOFTWARE", "de")).toMatch(/^Wahrscheinlich gefährliche Nachricht .*unerwünschte Software.*nichts installieren/);
    for (const t of ["MALWARE", "UNWANTED_SOFTWARE"]) for (const l of ["de", "en"] as const) expect(await summary(t, l)).not.toMatch(/Betrug|scam|bezahlen|pay/i);
  });

  it("keeps the plain summary when the verdict does not rest on Web Risk alone", async () => {
    expect(await summary("MALWARE", "en", false)).toMatch(/^Scam attempt/);
  });
});
