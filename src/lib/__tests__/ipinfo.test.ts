import { afterEach, describe, expect, it } from "vitest";
import type { RedisCmd } from "@/lib/redis";
import { ipOwner, resetIpInfoState, toIpOwner, type IpInfoDeps } from "@/lib/ipinfo";

const ANSWER = { success: true, country: "Germany", country_code: "DE", connection: { asn: 24940, org: "Hetzner Online GmbH", isp: "Hetzner", domain: "hetzner.com" }, ip: "203.0.113.7" };

function deps(status = 200, over: Partial<IpInfoDeps> = {}) {
  const urls: string[] = [];
  const kv = new Map<string, string>();
  const redis = async (cmds: RedisCmd[]) =>
    cmds.map(([op, key, v]) => {
      if (op === "SET") kv.set(String(key), String(v));
      return kv.get(String(key)) ?? null;
    });
  const d: IpInfoDeps = {
    fetchJson: async (url) => {
      urls.push(url);
      return { status, data: status === 200 ? ANSWER : null };
    },
    redis,
    now: Date.now,
    ...over,
  };
  return { d, urls, kv };
}

afterEach(() => resetIpInfoState());

describe("ipwho.is within its terms", () => {
  it("keeps only country and network", () => {
    expect(toIpOwner(ANSWER)).toEqual({ org: "Hetzner Online GmbH", asn: "AS24940", country: "Germany", countryCode: "DE" });
    expect(toIpOwner({ success: false })).toBeNull();
    expect(toIpOwner({ success: true, connection: { org: "x".repeat(300) } })?.org).toHaveLength(120);
  });

  it("caches the derived values per IP for seven days", async () => {
    const t = deps();
    await ipOwner("203.0.113.7", t.d);
    expect(JSON.parse(t.kv.get("mh:ip:203.0.113.7")!).v).toEqual(toIpOwner(ANSWER));
    expect(await ipOwner("203.0.113.7", t.d)).toEqual(toIpOwner(ANSWER));
    // Another instance reads Redis instead of asking again.
    resetIpInfoState();
    expect(await ipOwner("203.0.113.7", t.d)).toEqual(toIpOwner(ANSWER));
    expect(t.urls).toHaveLength(1);
  });

  it("after a 429 makes no further request that UTC day and does not retry", async () => {
    const t = deps(429);
    expect(await ipOwner("203.0.113.8", t.d)).toBeNull();
    expect(t.urls).toHaveLength(1);
    expect(await ipOwner("203.0.113.9", t.d)).toBeNull();
    expect(t.urls).toHaveLength(1);
    resetIpInfoState();
    expect(await ipOwner("203.0.113.10", t.d)).toBeNull();
    expect(t.urls).toHaveLength(1);
    const next = deps(200, { redis: t.d.redis, now: () => Date.now() + 86_400_000 });
    resetIpInfoState();
    expect(await ipOwner("203.0.113.10", next.d)).not.toBeNull();
  });

  it("does not keep a value from Redis past seven days after its lookup", async () => {
    const t = deps();
    const start = Date.now();
    await ipOwner("203.0.113.12", { ...t.d, now: () => start });
    resetIpInfoState();
    // Six days later another instance copies it into memory, with the time of the lookup.
    await ipOwner("203.0.113.12", { ...t.d, now: () => start + 6 * 86_400_000 });
    expect(t.urls).toHaveLength(1);
    // Two more days and it is asked again, although the copy in memory is only two days old.
    await ipOwner("203.0.113.12", { ...t.d, now: () => start + 8 * 86_400_000 });
    expect(t.urls).toHaveLength(2);
  });

  it("sends one request at a time and none after a 429 that came while it waited", async () => {
    let active = 0;
    let most = 0;
    const urls: string[] = [];
    const d: Partial<IpInfoDeps> = {
      redis: null,
      fetchJson: async (url) => {
        urls.push(url);
        active++;
        most = Math.max(most, active);
        await new Promise((r) => setTimeout(r, 10));
        active--;
        return { status: 429, data: null };
      },
    };
    await Promise.all(["203.0.113.20", "203.0.113.21", "203.0.113.22"].map((ip) => ipOwner(ip, d)));
    expect(most).toBe(1);
    expect(urls).toHaveLength(1);
  });

  it("works without Redis", async () => {
    const t = deps(200, { redis: null });
    expect(await ipOwner("203.0.113.11", t.d)).toEqual(toIpOwner(ANSWER));
    expect(await ipOwner("203.0.113.11", t.d)).toEqual(toIpOwner(ANSWER));
    expect(t.urls).toHaveLength(1);
  });
});
