import { afterEach, describe, expect, it, vi } from "vitest";
import type { RedisCmd } from "@/lib/redis";
import { DEFAULT_DAILY_LIMIT, dailyLimit, resetLocalWebRiskCount, takeWebRiskLookups } from "@/lib/webrisk-budget";

const NOON = Date.UTC(2026, 11, 17, 12);

/** A Redis stand-in that keeps counters and records the commands. */
function fakeRedis() {
  const counters = new Map<string, number>();
  const sent: RedisCmd[][] = [];
  const redis = async (cmds: RedisCmd[]) => {
    sent.push(cmds);
    return cmds.map(([op, key, n]) => {
      if (op === "INCRBY") counters.set(String(key), (counters.get(String(key)) ?? 0) + Number(n));
      return op === "INCRBY" ? counters.get(String(key)) : 1;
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

  it("counts in Redis per UTC day and refuses past the limit", async () => {
    const { redis, counters, sent } = fakeRedis();
    expect(await takeWebRiskLookups(2, { redis, now: NOON, limit: 3 })).toBe(true);
    expect(await takeWebRiskLookups(1, { redis, now: NOON, limit: 3 })).toBe(true);
    expect(await takeWebRiskLookups(1, { redis, now: NOON, limit: 3 })).toBe(false);
    expect(sent[0]).toEqual([["INCRBY", "mh:webrisk:2026-12-17", 2], ["EXPIRE", "mh:webrisk:2026-12-17", 172800]]);
    // A new day starts with a new counter.
    expect(await takeWebRiskLookups(1, { redis, now: NOON + 86_400_000, limit: 3 })).toBe(true);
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

  it("counts locally without Redis, and while Redis fails", async () => {
    expect(await takeWebRiskLookups(2, { redis: null, now: NOON, limit: 3 })).toBe(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = async () => {
      throw new Error("redis 503");
    };
    expect(await takeWebRiskLookups(1, { redis: broken, now: NOON, limit: 3 })).toBe(true);
    expect(await takeWebRiskLookups(1, { redis: null, now: NOON, limit: 3 })).toBe(false);
    // A failed command inside the pipeline counts as a failure too.
    expect(await takeWebRiskLookups(1, { redis: async () => [undefined, undefined], now: NOON + 86_400_000, limit: 1 })).toBe(true);
    expect(await takeWebRiskLookups(1, { redis: null, now: NOON + 86_400_000, limit: 1 })).toBe(false);
  });
});
