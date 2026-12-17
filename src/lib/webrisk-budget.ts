// Daily cap on Google Web Risk lookups, so the bill stays bounded whatever Google's own quotas
// allow. WEBRISK_DAILY_LIMIT: lookups per UTC day, default 3000; 0 stops all lookups.
//
// Counted in Redis, shared by all serverless instances, in one round trip per check:
//   INCRBY + EXPIRE  mh:webrisk:<YYYY-MM-DD>   lookups asked for on that UTC day, kept 2 days
// Lookups are counted before they are made, also when refused, so a counter past the limit
// stays past it until the day ends. Without Redis (local runs, or while Redis fails) each
// instance counts for itself with the same limit.
import { redisPipeline, redisConfig, type RedisPipeline } from "@/lib/redis";

export const DEFAULT_DAILY_LIMIT = 3000;
const TTL_S = 2 * 86_400;

export function dailyLimit(env: Record<string, string | undefined> = process.env): number {
  const raw = env.WEBRISK_DAILY_LIMIT?.trim();
  if (!raw) return DEFAULT_DAILY_LIMIT;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_DAILY_LIMIT;
}

const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

/** Per-instance fallback: the count of the current UTC day. */
let local = { day: "", count: 0 };

function takeLocal(n: number, limit: number, day: string): boolean {
  if (local.day !== day) local = { day, count: 0 };
  local.count += n;
  return local.count <= limit;
}

/**
 * Counts n lookups for today and says whether they may be made. All or nothing: when only some
 * fit under the limit, none are made, so a check never reports a partial answer as clean.
 */
export async function takeWebRiskLookups(
  n: number,
  { redis = redisConfig() ? redisPipeline : null, now = Date.now(), limit = dailyLimit() }: { redis?: RedisPipeline | null; now?: number; limit?: number } = {},
): Promise<boolean> {
  if (n <= 0) return true;
  if (limit <= 0) return false;
  const day = dayOf(now);
  if (!redis) return takeLocal(n, limit, day);
  const key = `mh:webrisk:${day}`;
  try {
    const [count] = await redis([["INCRBY", key, n], ["EXPIRE", key, TTL_S]]);
    const c = Number(count);
    if (Number.isFinite(c)) return c <= limit;
    throw new Error(`unexpected answer ${String(count)}`);
  } catch (e) {
    console.error("webrisk budget: redis failed, counting locally", e);
    return takeLocal(n, limit, day);
  }
}

/** For tests: forget the local count. */
export function resetLocalWebRiskCount() {
  local = { day: "", count: 0 };
}
