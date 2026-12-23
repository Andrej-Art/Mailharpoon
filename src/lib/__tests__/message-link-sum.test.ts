import { beforeEach, describe, expect, it, vi } from "vitest";
import { runMessageScan } from "@/lib/scan-message";

/** How the links of a message add up. The link check is a stand-in: the host names its verdict. */
vi.mock("@/lib/scan", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  runScan: async (url: string) => {
    const host = new URL(url).hostname;
    const verdict = host.startsWith("dangerous") ? "dangerous" : host.startsWith("suspicious") ? "suspicious" : "safe";
    return { target: { href: url, registrable: host }, layers: [], result: { verdict, score: { dangerous: 90, suspicious: 50, safe: 5 }[verdict], topSignals: [] } };
  },
}));
// The quick rating puts the links in the order of the list.
vi.mock("@/lib/analyzers/fast", () => ({ fastLayers: () => [] }));
beforeEach(() => vi.clearAllMocks());

const urls = (kind: string, n: number) => Array.from({ length: n }, (_, i) => `https://${kind}${i}.example/`);
const scan = async (links: string[], text = "See you on Monday.") => {
  const r = await runMessageScan(`${text} ${links.join(" ")}`, { locale: "en", ai: false }, () => {});
  return { verdict: r.result.verdict, links: r.links!.map((l) => l.verdict), signals: r.layers.find((l) => l.layer === "links")!.signals.map((s) => [s.id, s.weight]) };
};

describe("several links of one message", () => {
  it("suspicious ones out of many count once, and all stay in the report", async () => {
    expect(await scan([...urls("suspicious", 3), ...urls("safe", 7)])).toEqual({
      verdict: "suspicious",
      links: ["suspicious", "suspicious", "suspicious"],
      signals: [["link_suspicious", 1.4], ["link_suspicious", 0], ["link_suspicious", 0]],
    });
    expect((await scan(urls("suspicious", 10))).verdict).toBe("suspicious");
  });

  it("a dangerous one among many decides", async () => {
    expect((await scan([...urls("dangerous", 1), ...urls("safe", 39)])).verdict).toBe("dangerous");
    expect((await scan([...urls("dangerous", 2), ...urls("suspicious", 8)])).signals).toEqual([["link_dangerous", 3.2], ["link_dangerous", 3.2], ["link_suspicious", 1.4]]);
  });

  it("up to three links each count", async () => {
    const r = await scan(urls("suspicious", 3));
    expect(r.signals.map(([, w]) => w)).toEqual([1.4, 1.4, 1.4]);
    expect(r.verdict).toBe("dangerous");
  });

  it("together with a hint from the text the message can be dangerous", async () => {
    expect((await scan([...urls("suspicious", 2), ...urls("safe", 8)], "Your mailbox is full.")).verdict).toBe("dangerous");
  });
});
