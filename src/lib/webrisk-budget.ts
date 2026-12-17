// Daily cap on Google Web Risk lookups, so the bill stays bounded whatever Google's own quotas
// allow. WEBRISK_DAILY_LIMIT: lookups per UTC day, default 3000; 0 stops all lookups.
//
// Counted in Redis, shared by all serverless instances. Per check, at most two round trips:
//   INCRBY + EXPIRE  mh:webrisk:<YYYY-MM-DD>:c:<caller hash>  lookups of one caller that day
//   INCRBY + EXPIRE  mh:webrisk:<YYYY-MM-DD>                  lookups of everyone that day
// A caller may use at most 5 % of the day's limit (at least 1), so one caller cannot use it up
// for everyone else. A caller over its share is refused before the shared count is touched.
// Lookups are counted before they are made, also when refused, so a counter past its limit
// stays past it until the day ends. The caller is stored only as a salted hash.
//
// Reaching a limit is counted too, and logged once a day (without addresses):
//   INCR + EXPIRE    mh:webrisk:<YYYY-MM-DD>:limit-hit       checks refused by the daily limit
//   INCR + EXPIRE    mh:webrisk:<YYYY-MM-DD>:caller-hit      checks refused by a caller's share
// `npm run webrisk:usage` prints the counters. All keys are kept 2 days.
//
// Without Redis (local runs, or while Redis fails) each instance counts for itself, without
// shares. On Vercel that would multiply the limit by the number of instances, so there each
// instance gets only a twentieth of it.
import { createHash } from "node:crypto";
import { redisPipeline, redisConfig, type RedisPipeline } from "@/lib/redis";

export const DEFAULT_DAILY_LIMIT = 3000;
/** Share of the daily limit one caller may use. */
export const CALLER_SHARE = 0.05;
/** Part of the daily limit one instance may use on Vercel while Redis is missing. */
const HOSTED_LOCAL_PART = 20;
const TTL_S = 2 * 86_400;

export function dailyLimit(env: Record<string, string | undefined> = process.env): number {
  const raw = env.WEBRISK_DAILY_LIMIT?.trim();
  if (!raw) return DEFAULT_DAILY_LIMIT;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_DAILY_LIMIT;
}

export const callerLimit = (limit: number) => Math.max(1, Math.floor(limit * CALLER_SHARE));
/** The limit of one instance counting for itself. */
export const localLimit = (limit: number, env: Record<string, string | undefined> = process.env) =>
  env.VERCEL ? Math.ceil(limit / HOSTED_LOCAL_PART) : limit;

export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
export const usageKeys = (day: string) => ({
  total: `mh:webrisk:${day}`,
  limitHit: `mh:webrisk:${day}:limit-hit`,
  callerHit: `mh:webrisk:${day}:caller-hit`,
});
const callerKey = (day: string, caller: string, salt: string) =>
  `mh:webrisk:${day}:c:${createHash("sha256").update(`${caller}|${salt}`).digest("hex").slice(0, 16)}`;

/** Per-instance fallback: the count of the current UTC day. */
let local = { day: "", count: 0 };
/** Days for which this instance has already logged a reached limit. */
const logged = new Set<string>();

function logOnce(day: string, what: "daily limit" | "caller share", first = true) {
  const key = `${day}:${what}`;
  if (!first || logged.has(key)) return;
  logged.add(key);
  if (logged.size > 8) logged.delete(logged.values().next().value!);
  console.warn(`webrisk budget: ${what} reached`);
}

function takeLocal(n: number, limit: number, day: string): boolean {
  if (local.day !== day) local = { day, count: 0 };
  local.count += n;
  const ok = local.count <= limit;
  if (!ok) logOnce(day, "daily limit");
  return ok;
}

const count = (v: unknown) => {
  const c = Number(v);
  if (!Number.isFinite(c)) throw new Error(`unexpected answer ${String(v)}`);
  return c;
};

/**
 * Counts n lookups for today and says whether they may be made. All or nothing: when only some
 * fit under the limit, none are made, so a check never reports a partial answer as clean.
 * `caller` names who asked (the rate limiter's key); without it no share is applied.
 */
export async function takeWebRiskLookups(
  n: number,
  {
    caller,
    redis = redisConfig() ? redisPipeline : null,
    salt = redisConfig()?.token ?? "",
    now = Date.now(),
    limit = dailyLimit(),
    env = process.env,
  }: { caller?: string; redis?: RedisPipeline | null; salt?: string; now?: number; limit?: number; env?: Record<string, string | undefined> } = {},
): Promise<boolean> {
  if (n <= 0) return true;
  if (limit <= 0) return false;
  const day = dayOf(now);
  if (!redis) return takeLocal(n, localLimit(limit, env), day);
  const keys = usageKeys(day);
  try {
    if (caller) {
      const ck = callerKey(day, caller, salt);
      const [mine] = await redis([["INCRBY", ck, n], ["EXPIRE", ck, TTL_S]]);
      if (count(mine) > callerLimit(limit)) {
        const [hits] = await redis([["INCR", keys.callerHit], ["EXPIRE", keys.callerHit, TTL_S]]).catch(() => [undefined]);
        logOnce(day, "caller share", Number(hits) === 1 || hits === undefined);
        return false;
      }
    }
    const [total] = await redis([["INCRBY", keys.total, n], ["EXPIRE", keys.total, TTL_S]]);
    if (count(total) <= limit) return true;
    const [hits] = await redis([["INCR", keys.limitHit], ["EXPIRE", keys.limitHit, TTL_S]]).catch(() => [undefined]);
    logOnce(day, "daily limit", Number(hits) === 1 || hits === undefined);
    return false;
  } catch (e) {
    console.error("webrisk budget: redis failed, counting locally", e);
    return takeLocal(n, localLimit(limit, env), day);
  }
}

/** For tests: forget the local count and what was logged. */
export function resetLocalWebRiskCount() {
  local = { day: "", count: 0 };
  logged.clear();
}
