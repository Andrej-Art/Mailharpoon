import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
});
