import { describe, expect, it } from "vitest";
import { clientIp, limitKey } from "@/lib/client-ip";

const reqWith = (headers: Record<string, string>) => new Request("http://localhost/api/scan", { headers });

describe("clientIp — trusted-hop derivation", () => {
  it("prefers the platform-set x-real-ip over anything in x-forwarded-for", () => {
    const req = reqWith({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "6.6.6.6, 7.7.7.7" });
    expect(clientIp(req)).toBe("203.0.113.7");
  });

  it("does NOT treat a rotating left X-Forwarded-For entry as different clients", () => {
    // One trusted proxy (the default) appends the real client IP on the right; the attacker only
    // controls the left part. The derived IP must stay constant no matter what they rotate there.
    const derived = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const spoof = `10.0.0.${i}`;
      const req = reqWith({ "x-forwarded-for": `${spoof}, 203.0.113.7` });
      derived.add(clientIp(req));
    }
    expect([...derived]).toEqual(["203.0.113.7"]);
  });

  it("reads the right-most (proxy-appended) entry with the default single trusted proxy", () => {
    expect(clientIp(reqWith({ "x-forwarded-for": "198.51.100.9" }))).toBe("198.51.100.9");
    expect(clientIp(reqWith({ "x-forwarded-for": "evil, 198.51.100.9" }))).toBe("198.51.100.9");
  });

  it("falls back to anon when no trustworthy header is present", () => {
    expect(clientIp(reqWith({}))).toBe("anon");
    expect(clientIp(reqWith({ "x-forwarded-for": "   ,  " }))).toBe("anon");
  });

  it("trims whitespace around header values", () => {
    expect(clientIp(reqWith({ "x-real-ip": "  203.0.113.7  " }))).toBe("203.0.113.7");
  });
});

describe("limitKey — what a rate limit counts", () => {
  it("counts IPv6 by its /64 network, so two addresses in one /64 share a limit", () => {
    expect(limitKey("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(limitKey("2001:0db8:0001:0002:ffff:1:2:3")).toBe("2001:db8:1:2::/64");
    expect(limitKey("[2001:db8:1:2::9]")).toBe("2001:db8:1:2::/64");
    expect(limitKey("2001:db8:1:3::1")).toBe("2001:db8:1:3::/64");
    expect(limitKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });

  it("counts IPv4 by the full address, also when written as IPv6", () => {
    expect(limitKey("203.0.113.7")).toBe("203.0.113.7");
    expect(limitKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(limitKey("0:0:0:0:0:ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(limitKey("::ffff:cb00:7107")).toBe("203.0.113.7");
    expect(limitKey("[::ffff:7f00:1]")).toBe("127.0.0.1");
    expect(limitKey("anon")).toBe("anon");
  });

  it("leaves anything it cannot read as it is", () => {
    expect(limitKey("1::2::3")).toBe("1::2::3");
    expect(limitKey("x:y:z")).toBe("x:y:z");
  });
});

describe("limitKey with the limiter", () => {
  it("shares one limit across a /64", async () => {
    const { rateLimit } = await import("@/lib/rate-limit");
    for (let i = 0; i < 30; i++) expect(rateLimit(limitKey(`2001:db8:9:9::${i.toString(16)}`)).ok).toBe(true);
    expect(rateLimit(limitKey("2001:db8:9:9:ffff::1")).ok).toBe(false);
    expect(rateLimit(limitKey("2001:db8:9:a::1")).ok).toBe(true);
  });
});
