import { describe, expect, it } from "vitest";
import { fetchUserAgent } from "@/lib/net/safe-fetch";

const DEFAULT = fetchUserAgent(undefined);

describe("fetchUserAgent", () => {
  it("uses the browser default without an override", () => {
    expect(DEFAULT).toMatch(/^Mozilla\/5\.0 .*Chrome\//);
    expect(fetchUserAgent("")).toBe(DEFAULT);
    expect(fetchUserAgent("   ")).toBe(DEFAULT);
  });

  it("takes a printable override", () => {
    const ua = `${DEFAULT} MailharpoonResearch/1.0 (+https://github.com/Andrej-Art/Mailharpoon)`;
    expect(fetchUserAgent(ua)).toBe(ua);
  });

  it("ignores overrides with control characters or excess length", () => {
    expect(fetchUserAgent("ua\r\nX-Injected: 1")).toBe(DEFAULT);
    expect(fetchUserAgent("ä-agent")).toBe(DEFAULT);
    expect(fetchUserAgent("a".repeat(257))).toBe(DEFAULT);
  });
});
