// Prints today's and yesterday's Google Web Risk counters from Redis (same variables as the app):
// lookups asked for, the daily limit, and how many checks a limit refused.
//   npm run webrisk:usage [-- YYYY-MM-DD]
import { redisConfig, redisPipeline } from "../src/lib/redis";
import { callerLimit, dailyLimit, dayOf, usageKeys } from "../src/lib/webrisk-budget";

if (!redisConfig()) {
  console.error("No Redis configured (KV_REST_API_URL/KV_REST_API_TOKEN or UPSTASH_REDIS_REST_URL/_TOKEN).");
  process.exit(1);
}
const arg = process.argv[2];
if (arg && !/^\d{4}-\d{2}-\d{2}$/.test(arg)) {
  console.error("Day as YYYY-MM-DD.");
  process.exit(1);
}
const days = arg ? [arg] : [dayOf(Date.now()), dayOf(Date.now() - 86_400_000)];
const limit = dailyLimit();
console.log(`WEBRISK_DAILY_LIMIT ${limit}, per caller ${callerLimit(limit)}`);
for (const day of days) {
  const k = usageKeys(day);
  const [total, limitHit, callerHit] = await redisPipeline([["GET", k.total], ["GET", k.limitHit], ["GET", k.callerHit]]);
  const n = (v: unknown) => Number(v ?? 0);
  console.log(`${day}: lookups asked for ${n(total)}, refused by the daily limit ${n(limitHit)}, refused by a caller's share ${n(callerHit)}`);
}
