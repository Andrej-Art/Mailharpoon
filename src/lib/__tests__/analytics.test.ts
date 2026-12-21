import { describe, expect, it } from "vitest";
import { analyticsCspSources, normaliseHost, parseAnalyticsProvider } from "@/lib/analytics";

describe("analytics setting", () => {
  it("is off unless a known provider is named", () => {
    expect(parseAnalyticsProvider(undefined)).toBeNull();
    expect(parseAnalyticsProvider("")).toBeNull();
    expect(parseAnalyticsProvider("google")).toBeNull();
    expect(parseAnalyticsProvider("1")).toBeNull();
    expect(parseAnalyticsProvider(" Vercel ")).toBe("vercel");
    expect(parseAnalyticsProvider("plausible")).toBe("plausible");
  });

  it("normalises the Plausible host to an origin", () => {
    expect(normaliseHost(undefined, "https://plausible.io")).toBe("https://plausible.io");
    expect(normaliseHost("plausible.io/", "https://plausible.io")).toBe("https://plausible.io");
    expect(normaliseHost("https://stats.example.eu/js/script.js", "https://plausible.io")).toBe("https://stats.example.eu");
    expect(normaliseHost("not a host", "https://plausible.io")).toBe("https://plausible.io");
  });

  it("widens the CSP only for a third-party host", () => {
    expect(analyticsCspSources(null, "https://plausible.io")).toEqual({ script: [], connect: [] });
    expect(analyticsCspSources("vercel", "https://plausible.io")).toEqual({ script: [], connect: [] });
    expect(analyticsCspSources("plausible", "https://stats.example.eu")).toEqual({ script: ["https://stats.example.eu"], connect: ["https://stats.example.eu"] });
  });
});
