import { afterEach, describe, expect, it, vi } from "vitest";
import type { RedisCmd } from "@/lib/redis";
import { DEFAULT_DAILY_LIMIT, callerLimit, dailyLimit, localLimit, resetLocalWebRiskCount, takeWebRiskLookups } from "@/lib/webrisk-budget";

const NOON = Date.UTC(2026, 11, 17, 12);
const DAY = 86_400_000;
const LOCAL = { VERCEL: "" };

/** A Redis stand-in that keeps counters and records the commands. */
function fakeRedis() {
  const counters = new Map<string, number>();
  const sent: RedisCmd[][] = [];
  const redis = async (cmds: RedisCmd[]) => {
    sent.push(cmds);
    return cmds.map(([op, key, n]) => {
      if (op === "INCRBY" || op === "INCR") counters.set(String(key), (counters.get(String(key)) ?? 0) + Number(op === "INCR" ? 1 : n));
      return op === "EXPIRE" ? 1 : counters.get(String(key));
    });
  };
  return { redis, counters, sent };
}

afterEach(() => {
  resetLocalWebRiskCount();
  vi.restoreAllMocks();
});

describe("Web Risk daily limit", () => {
  it("reads WEBRISK_DAILY_LIMIT, with 3000 for unset or invalid values", () => {
    expect(DEFAULT_DAILY_LIMIT).toBe(3000);
    expect(dailyLimit({})).toBe(3000);
    expect(dailyLimit({ WEBRISK_DAILY_LIMIT: " " })).toBe(3000);
    expect(dailyLimit({ WEBRISK_DAILY_LIMIT: "500" })).toBe(500);
    expect(dailyLimit({ WEBRISK_DAILY_LIMIT: "0" })).toBe(0);
    for (const bad of ["-1", "1.5", "abc", "1e3x"]) expect(dailyLimit({ WEBRISK_DAILY_LIMIT: bad }), bad).toBe(3000);
  });

  it("gives one caller 5 % of the limit, at least 1, and one Vercel instance without Redis a twentieth", () => {
    expect(callerLimit(3000)).toBe(150);
    expect(callerLimit(10)).toBe(1);
    expect(localLimit(3000, { VERCEL: "1" })).toBe(150);
    expect(localLimit(3001, { VERCEL: "1" })).toBe(151);
    expect(localLimit(3000, {})).toBe(3000);
  });

  it("counts in Redis per UTC day and refuses past the limit", async () => {
    const { redis, counters, sent } = fakeRedis();
    expect(await takeWebRiskLookups(2, { redis, now: NOON, limit: 3 })).toBe(true);
    expect(await takeWebRiskLookups(1, { redis, now: NOON, limit: 3 })).toBe(true);
    expect(await takeWebRiskLookups(1, { redis, now: NOON, limit: 3 })).toBe(false);
    expect(sent[0]).toEqual([["INCRBY", "mh:webrisk:2026-12-17", 2], ["EXPIRE", "mh:webrisk:2026-12-17", 172800]]);
    // A new day starts with a new counter.
    expect(await takeWebRiskLookups(1, { redis, now: NOON + DAY, limit: 3 })).toBe(true);
    expect(counters.get("mh:webrisk:2026-12-18")).toBe(1);
  });

  it("is all or nothing: lookups that do not all fit are refused", async () => {
    const { redis } = fakeRedis();
    expect(await takeWebRiskLookups(2, { redis, now: NOON, limit: 3 })).toBe(true);
    expect(await takeWebRiskLookups(2, { redis, now: NOON, limit: 3 })).toBe(false);
  });

  it("refuses everything with a limit of 0 and does not ask Redis", async () => {
    const { redis, sent } = fakeRedis();
    expect(await takeWebRiskLookups(1, { redis, now: NOON, limit: 0 })).toBe(false);
    expect(sent).toEqual([]);
  });

  it("limits each caller to its share, stores it only hashed, and leaves the shared count untouched past it", async () => {
    const { redis, counters, sent } = fakeRedis();
    const opts = { redis, now: NOON, limit: 100, salt: "s" };
    for (let i = 0; i < 5; i++) expect(await takeWebRiskLookups(1, { ...opts, caller: "203.0.113.7" })).toBe(true);
    expect(await takeWebRiskLookups(1, { ...opts, caller: "203.0.113.7" })).toBe(false);
    expect(await takeWebRiskLookups(1, { ...opts, caller: "203.0.113.7" })).toBe(false);
    expect(counters.get("mh:webrisk:2026-12-17")).toBe(5);
    expect(counters.get("mh:webrisk:2026-12-17:caller-hit")).toBe(2);
    // Someone else still gets through.
    expect(await takeWebRiskLookups(1, { ...opts, caller: "198.51.100.1" })).toBe(true);
    const keys = sent.flat().map((c) => String(c[1]));
    expect(keys.some((k) => k.includes("203.0.113.7"))).toBe(false);
    expect(keys.filter((k) => k.includes(":c:"))).not.toHaveLength(0);
  });

  it("counts reached limits and logs each once a day, without addresses", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { redis, counters } = fakeRedis();
    expect(await takeWebRiskLookups(1, { redis, now: NOON, limit: 1, caller: "a" })).toBe(true);
    for (const caller of ["b", "c", "d"]) expect(await takeWebRiskLookups(1, { redis, now: NOON, limit: 1, caller })).toBe(false);
    expect(counters.get("mh:webrisk:2026-12-17:limit-hit")).toBe(3);
    expect(await takeWebRiskLookups(1, { redis, now: NOON, limit: 1, caller: "a" })).toBe(false);
    expect(warn.mock.calls.map((c) => c.join(" "))).toEqual(["webrisk budget: daily limit reached", "webrisk budget: caller share reached"]);
    // Another instance (fresh log) does not log again: Redis says it is not the first hit.
    resetLocalWebRiskCount();
    expect(await takeWebRiskLookups(1, { redis, now: NOON, limit: 1, caller: "e" })).toBe(false);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("counts locally without Redis, and while Redis fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await takeWebRiskLookups(2, { redis: null, now: NOON, limit: 3, env: LOCAL })).toBe(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = async () => {
      throw new Error("redis 503");
    };
    expect(await takeWebRiskLookups(1, { redis: broken, now: NOON, limit: 3, env: LOCAL })).toBe(true);
    expect(await takeWebRiskLookups(1, { redis: null, now: NOON, limit: 3, env: LOCAL })).toBe(false);
    // A failed command inside the pipeline counts as a failure too.
    expect(await takeWebRiskLookups(1, { redis: async () => [undefined, undefined], now: NOON + DAY, limit: 1, env: LOCAL })).toBe(true);
    expect(await takeWebRiskLookups(1, { redis: null, now: NOON + DAY, limit: 1, env: LOCAL })).toBe(false);
  });

  it("on Vercel without Redis allows each instance only a twentieth of the limit", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const env = { VERCEL: "1" };
    for (let i = 0; i < 5; i++) expect(await takeWebRiskLookups(1, { redis: null, now: NOON, limit: 100, env })).toBe(true);
    expect(await takeWebRiskLookups(1, { redis: null, now: NOON, limit: 100, env })).toBe(false);
  });
});
