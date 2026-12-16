// Sliding-window limiter, per serverless instance. Good enough to stop casual abuse;
// for hard global limits put Vercel Firewall rate-limit rules in front of /api/scan.
//
// The keys hold IP addresses, and the privacy policy promises that an address stays in memory
// no longer than its window (10 minutes for checks, one hour for the contact form). Expired keys
// are therefore swept by time: once a minute by a timer, and before any request that finds the
// last sweep more than a minute old (a frozen serverless instance runs no timers). A key thus
// stays at most its window plus one minute after its last counted request.
const WINDOW_MS = 10 * 60_000;
export const SWEEP_MS = 60_000;
const MAX = Number(process.env.SCAN_RATE_LIMIT ?? 30);
const hits = new Map<string, { times: number[]; windowMs: number }>();
let lastSweep = Date.now();
let timer: ReturnType<typeof setInterval> | null = null;

function sweep(now: number) {
  lastSweep = now;
  for (const [key, entry] of hits) if (now - entry.times[entry.times.length - 1] >= entry.windowMs) hits.delete(key);
}

/** Counts one request for `key`; other uses (the contact form) pass their own key prefix and limits. */
export function rateLimit(key: string, max = MAX, windowMs = WINDOW_MS): { ok: boolean; remaining: number; retryAfter: number } {
  const now = Date.now();
  if (now - lastSweep >= SWEEP_MS) sweep(now);
  if (!timer) {
    timer = setInterval(() => sweep(Date.now()), SWEEP_MS);
    // The timer must not keep a process (a script, a test run) alive on its own.
    timer.unref?.();
  }
  const recent = (hits.get(key)?.times ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, { times: recent, windowMs });
    return { ok: false, remaining: 0, retryAfter: Math.ceil((recent[0] + windowMs - now) / 1000) };
  }
  recent.push(now);
  hits.set(key, { times: recent, windowMs });
  return { ok: true, remaining: max - recent.length, retryAfter: 0 };
}

/** The keys held in memory right now; for tests. */
export function heldKeys(): string[] {
  return [...hits.keys()];
}
