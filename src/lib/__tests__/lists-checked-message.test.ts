import { describe, expect, it, vi } from "vitest";
import type { Report } from "@/lib/scan";

// check_message builds lists_checked from the checked links (their own lists_checked), so a stored
// message answer shows whether any link check covered Google Web Risk. The scan itself is stubbed.
const report = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/scan-message", () => ({ runMessageScan: async () => report.value }));

const { checkMessage } = await import("@/lib/mcp/check");

const base = (links: Report["links"]): Report => ({
  id: "x",
  mode: "message",
  scannedAt: "",
  links,
  result: { probability: 0.2, score: 20, verdict: "safe", confidence: "medium", topSignals: [], logit: -1.4 },
  layers: [{ layer: "message", status: "ok", ms: 1, signals: [] }],
  durationMs: 1,
  version: "2",
});
const link = (domain: string, lists?: string[]) => ({ url: `https://${domain}/`, domain, score: 10, verdict: "safe" as const, top: [], ...(lists ? { lists } : {}) });

describe("check_message: lists_checked", () => {
  it("is the sorted union of the lists the link checks covered", async () => {
    report.value = base([link("a.example", ["URLhaus", "Quad9"]), link("b.example", ["Google Web Risk", "Quad9"])]);
    expect((await checkMessage({ text: "Hi", locale: "en", ai: false })).lists_checked).toEqual(["Google Web Risk", "Quad9", "URLhaus"]);
  });

  it("is empty for a message without checked links", async () => {
    report.value = base([]);
    expect((await checkMessage({ text: "Hi", locale: "en", ai: false })).lists_checked).toEqual([]);
    report.value = base(undefined);
    expect((await checkMessage({ text: "Hi", locale: "en", ai: false })).lists_checked).toEqual([]);
  });
});
