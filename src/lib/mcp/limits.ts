// Rate limits and monthly quotas for the hosted MCP endpoint, shared by all serverless
// instances through Redis. Without Redis (local runs, or while Redis fails) it falls back to the
// per-instance limiter, so a Redis outage never takes the endpoint down; quotas then go
// unenforced until Redis answers again.
//
// One round trip per check:
//   INCR + PEXPIRE  mh:mcp:rl:<bucket>:<caller>:<window start>   fixed 10-minute window
//     Every request sets the counter to expire 11 minutes later (window + 60 s), so a counter
//     stays at most 11 minutes after the last request in its window, and at most 21 minutes
//     after its window started.
//   HINCRBY + EXPIRE mh:mcp:usage:<key id>:<YYYY-MM> <kind>       usage per managed key
//   HINCRBY + EXPIRE mh:mcp:usage:all:<YYYY-MM> <kind>            usage of the whole endpoint
// A refused check takes its usage increments back, so usage counts accepted checks only.
import { rateLimit } from "@/lib/rate-limit";
import type { RedisCmd, RedisPipeline } from "@/lib/redis";
import type { CheckKind, LimitResult } from "./server";
import { monthOf, usageHash } from "./keys";

export const WINDOW_MS = 10 * 60_000;
const USAGE_TTL_S = 400 * 86_400;

/** Who is calling: a managed key (with its own limits and quota), a static key, or an address. */
export interface Caller {
  /** Stable id for limit keys: "key:<id>", "static:<hash prefix>" or "ip:<address>". */
  id: string;
  /** Id of a managed key, whose usage is counted per month. */
  keyId?: string;
  /** Checks per 10 minutes, per bucket. */
  limit: { deep: number; fast: number };
  /** Checks per month, per bucket; 0 = unlimited. */
  quota?: { deep: number; fast: number };
}

const bucketOf = (kind: CheckKind) => (kind === "fast" ? "fast" : "deep");

function secondsToMonthEnd(now: number): number {
  const d = new Date(now);
  return Math.max(1, Math.ceil((Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - now) / 1000));
}

/** Counts one check for the caller and says whether it may run. */
export async function takeCheck(redis: RedisPipeline | null, caller: Caller, kind: CheckKind, now = Date.now()): Promise<LimitResult> {
  const bucket = bucketOf(kind);
  const max = caller.limit[bucket];
  const local = (): LimitResult => {
    const r = rateLimit(`mcp:${bucket}:${caller.id}`, max, WINDOW_MS);
    return r.ok ? { ok: true } : { ok: false, retryAfter: r.retryAfter, reason: "rate" };
  };
  if (!redis) return local();

  const start = Math.floor(now / WINDOW_MS) * WINDOW_MS;
  const rl = `mh:mcp:rl:${bucket}:${caller.id}:${start}`;
  const month = monthOf(now);
  const usage = [usageHash("all", month), ...(caller.keyId ? [usageHash(caller.keyId, month)] : [])];
  const cmds: RedisCmd[] = [["INCR", rl], ["PEXPIRE", rl, WINDOW_MS + 60_000]];
  for (const h of usage) cmds.push(["HINCRBY", h, kind, 1], ["EXPIRE", h, USAGE_TTL_S]);
  // The quota covers the whole bucket, so deep checks also read the message count and vice versa.
  const quota = caller.quota?.[bucket] ?? 0;
  if (caller.keyId && quota && bucket === "deep") cmds.push(["HGET", usageHash(caller.keyId, month), kind === "deep" ? "message" : "deep"]);

  let out: unknown[];
  try {
    out = await redis(cmds);
  } catch (e) {
    console.error("mcp limits: redis failed, using the local limiter", e);
    return local();
  }
  const count = Number(out[0]);
  const used = caller.keyId ? Number(out[4]) + (bucket === "deep" && quota ? Number(out[6] ?? 0) : 0) : 0;
  const refused: LimitResult | null = Number.isFinite(count) && count > max
    ? { ok: false, retryAfter: Math.max(1, Math.ceil((start + WINDOW_MS - now) / 1000)), reason: "rate" }
    : quota && used > quota
      ? { ok: false, retryAfter: secondsToMonthEnd(now), reason: "quota" }
      : null;
  if (!refused) return { ok: true };
  try {
    await redis(usage.map((h) => ["HINCRBY", h, kind, -1]));
  } catch {
    // Usage is then one too high; not worth failing the call over.
  }
  return refused;
}
