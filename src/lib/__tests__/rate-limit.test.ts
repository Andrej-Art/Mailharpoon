import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cpuMs } from "./cpu-time";

const MIN = 60_000;

// A fresh limiter for each test, with the clock and the timers under the test's control.
async function limiter() {
  vi.resetModules();
  return import("@/lib/rate-limit");
}

describe("rate limiter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("limits to the given number of requests per window", async () => {
    const { rateLimit } = await limiter();
    for (let i = 0; i < 30; i++) expect(rateLimit("1.2.3.4").ok).toBe(true);
    expect(rateLimit("1.2.3.4")).toEqual({ ok: false, remaining: 0, retryAfter: 600 });
    vi.advanceTimersByTime(10 * MIN);
    expect(rateLimit("1.2.3.4").ok).toBe(true);
  });

  it("forgets an address at most a minute after its window, without further requests", async () => {
    const { rateLimit, heldKeys } = await limiter();
    rateLimit("1.2.3.4");
    vi.advanceTimersByTime(9 * MIN);
    expect(heldKeys()).toEqual(["1.2.3.4"]);
    vi.advanceTimersByTime(2 * MIN);
    expect(heldKeys()).toEqual([]);
  });

  it("forgets it before the next request when no timer ran, as on a frozen instance", async () => {
    const { rateLimit, heldKeys } = await limiter();
    rateLimit("1.2.3.4");
    // The clock moves on, the timers do not.
    vi.setSystemTime(Date.now() + 11 * MIN);
    rateLimit("5.6.7.8");
    expect(heldKeys()).toEqual(["5.6.7.8"]);
  });

  it("keeps each key for its own window: one hour for the contact form", async () => {
    const { rateLimit, heldKeys } = await limiter();
    rateLimit("contact:1.2.3.4", 5, 60 * MIN);
    rateLimit("1.2.3.4");
    vi.advanceTimersByTime(30 * MIN);
    expect(heldKeys()).toEqual(["contact:1.2.3.4"]);
    vi.advanceTimersByTime(31 * MIN);
    expect(heldKeys()).toEqual([]);
  });

  it("counts the window from the last counted request of a key", async () => {
    const { rateLimit, heldKeys } = await limiter();
    rateLimit("1.2.3.4");
    vi.advanceTimersByTime(8 * MIN);
    rateLimit("1.2.3.4");
    vi.advanceTimersByTime(8 * MIN);
    expect(heldKeys()).toEqual(["1.2.3.4"]);
    vi.advanceTimersByTime(3 * MIN);
    expect(heldKeys()).toEqual([]);
  });

  it("keeps at most MAX_KEYS keys and pushes out the one used longest ago", async () => {
    const { rateLimit, heldKeys, MAX_KEYS } = await limiter();
    for (let i = 0; i < MAX_KEYS; i++) rateLimit(`k${i}`);
    rateLimit("k0"); // used again: now the newest
    rateLimit("new");
    const keys = heldKeys();
    expect(keys).toHaveLength(MAX_KEYS);
    expect(keys).not.toContain("k1");
    expect(keys.slice(-2)).toEqual(["k0", "new"]);
    // Pushing out is not a refusal: the new key is counted as usual.
    expect(rateLimit("new").remaining).toBe(28);
  });

  it("sweeps in chunks, each one quick even with a full map", async () => {
    const { rateLimit, heldKeys, sweepChunk, MAX_KEYS, SWEEP_CHUNK } = await limiter();
    for (let i = 0; i < MAX_KEYS; i++) rateLimit(`k${i}`);
    vi.setSystemTime(Date.now() + 11 * MIN);
    let done = true;
    // CPU time, so that a busy machine does not fail the test.
    expect(cpuMs(() => (done = sweepChunk()))).toBeLessThan(20);
    expect(done).toBe(false);
    expect(heldKeys()).toHaveLength(MAX_KEYS - SWEEP_CHUNK);
    // The timer finishes the sweep in later turns of the event loop (each a timeout of 0, which
    // the fake clock runs 1 ms apart).
    vi.advanceTimersByTime(MIN + 20);
    expect(heldKeys()).toEqual([]);
  });

  it("keeps no entry when the limit is 0", async () => {
    const { rateLimit, heldKeys } = await limiter();
    expect(rateLimit("1.2.3.4", 0)).toEqual({ ok: false, remaining: 0, retryAfter: 600 });
    expect(heldKeys()).toEqual([]);
  });
});
