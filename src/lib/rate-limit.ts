// Sliding-window limiter, per serverless instance. Good enough to stop casual abuse;
// for hard global limits put Vercel Firewall rate-limit rules in front of /api/scan.
//
// The keys hold IP addresses, and the privacy policy promises that an address stays in memory
// no longer than its window (10 minutes for checks, one hour for the contact form). Expired keys
// are therefore swept by time: once a minute by a timer, and before any request that finds the
// last sweep more than a minute old (a frozen serverless instance runs no timers). A key thus
// stays at most its window plus one minute after its last counted request.
//
// The map is bounded: it holds at most MAX_KEYS keys in the order of their last use, and a new
// key pushes out the one used longest ago. A sweep checks at most SWEEP_CHUNK keys at a time, so
// it never holds up other requests for long; the timer runs the rest right after.
const WINDOW_MS = 10 * 60_000;
export const SWEEP_MS = 60_000;
export const MAX_KEYS = 50_000;
export const SWEEP_CHUNK = 5_000;
const MAX = Number(process.env.SCAN_RATE_LIMIT ?? 30);
const hits = new Map<string, { times: number[]; windowMs: number }>();
let lastSweep = Date.now();
let timer: ReturnType<typeof setInterval> | null = null;
// Where an unfinished sweep goes on; the map's iterator follows deletions and insertions.
let pending: MapIterator<[string, { times: number[]; windowMs: number }]> | null = null;

/** Checks up to SWEEP_CHUNK keys and removes the expired ones. Returns true when the sweep is done. */
export function sweepChunk(now = Date.now()): boolean {
  pending ??= hits.entries();
  for (let i = 0; i < SWEEP_CHUNK; i++) {
    const next = pending.next();
    if (next.done) {
      pending = null;
      lastSweep = now;
      return true;
    }
    const [key, entry] = next.value;
    if (now - entry.times[entry.times.length - 1] >= entry.windowMs) hits.delete(key);
  }
  return false;
}

function sweepAll() {
  const now = Date.now();
  // One chunk now, the rest in later turns of the event loop, so other requests run in between.
  if (!sweepChunk(now)) setTimeout(sweepAll, 0);
}

function store(key: string, times: number[], windowMs: number) {
  // Deleted and set again, so that the map's order follows the last use.
  hits.delete(key);
  if (!times.length) return;
  hits.set(key, { times, windowMs });
  if (hits.size > MAX_KEYS) hits.delete(hits.keys().next().value!);
}

/** Counts one request for `key`; other uses (the contact form) pass their own key prefix and limits. */
export function rateLimit(key: string, max = MAX, windowMs = WINDOW_MS): { ok: boolean; remaining: number; retryAfter: number } {
  const now = Date.now();
  // Requests carry an unfinished or overdue sweep one chunk further.
  if (pending || now - lastSweep >= SWEEP_MS) sweepChunk(now);
  if (!timer) {
    timer = setInterval(sweepAll, SWEEP_MS);
    // The timer must not keep a process (a script, a test run) alive on its own.
    timer.unref?.();
  }
  const recent = (hits.get(key)?.times ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    // With a limit of 0 nothing is counted, and an empty entry is not kept.
    store(key, recent, windowMs);
    return { ok: false, remaining: 0, retryAfter: Math.ceil(((recent[0] ?? now) + windowMs - now) / 1000) };
  }
  recent.push(now);
  store(key, recent, windowMs);
  return { ok: true, remaining: max - recent.length, retryAfter: 0 };
}

/** The keys held in memory right now, oldest use first; for tests. */
export function heldKeys(): string[] {
  return [...hits.keys()];
}
