import { afterEach, describe, expect, it, vi } from "vitest";

const calls: { url: string; at: number }[] = [];
vi.mock("@/lib/net/safe-fetch", async (orig) => ({
  ...(await orig<typeof import("@/lib/net/safe-fetch")>()),
  getJson: async (url: string) => {
    calls.push({ url, at: Date.now() });
    if (url.includes("data.iana.org")) return { services: [[["com", "net"], ["https://rdap.verisign.example/"]]] };
    if (url.includes("crt.sh")) return [];
    return { events: [{ eventAction: "registration", eventDate: "2020-01-01T00:00:00Z" }] };
  },
}));

const { analyzeReputation, rdapMode } = await import("@/lib/analyzers/reputation");
const { parseTarget } = await import("@/lib/analyzers/url");
const rdapCalls = () => calls.filter((c) => c.url.includes("/domain/"));

afterEach(() => {
  delete process.env.MH_RDAP;
  calls.length = 0;
});

describe("MH_RDAP", () => {
  it("reads the mode, unknown values count as off", () => {
    expect(rdapMode()).toBe("all");
    process.env.MH_RDAP = "comnet";
    expect(rdapMode()).toBe("comnet");
    process.env.MH_RDAP = "off";
    expect(rdapMode()).toBe("off");
    process.env.MH_RDAP = "COMNET";
    expect(rdapMode()).toBe("off");
  });

  it("all: queries every domain, including .de", async () => {
    const r = await analyzeReputation(parseTarget("https://beispiel-unbekannt-123.de/"));
    expect(rdapCalls().some((c) => c.url.includes("rdap.denic.de"))).toBe(true);
    expect(r.data?.rdapNote).toBe("ok");
  });

  it("comnet: no query for .de, marked not_queried", async () => {
    process.env.MH_RDAP = "comnet";
    const r = await analyzeReputation(parseTarget("https://beispiel-unbekannt-123.de/"));
    expect(rdapCalls()).toHaveLength(0);
    expect(r.data?.rdapNote).toBe("not_queried");
    expect(r.signals.some((s) => s.id === "domain_age" || s.id === "domain_age_old")).toBe(false);
  });

  it("comnet: .com and .net one at a time, at least a second apart", async () => {
    process.env.MH_RDAP = "comnet";
    const rs = await Promise.all(
      ["https://beispiel-unbekannt-1.com/", "https://beispiel-unbekannt-2.net/", "https://beispiel-unbekannt-3.com/"].map((u) => analyzeReputation(parseTarget(u))),
    );
    const at = rdapCalls().map((c) => c.at);
    expect(at).toHaveLength(3);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(990);
    expect(rs.every((r) => r.data?.rdapNote === "ok")).toBe(true);
  }, 10_000);

  it("off: no registration query at all", async () => {
    process.env.MH_RDAP = "off";
    const r = await analyzeReputation(parseTarget("https://beispiel-unbekannt-4.com/"));
    expect(rdapCalls()).toHaveLength(0);
    expect(r.data?.rdapNote).toBe("not_queried");
  });
});
