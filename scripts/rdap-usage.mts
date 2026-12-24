// Prints the sums of the registration (RDAP) queries of the last seven days from Redis (same variables as the app).
//   npm run rdap:usage [-- YYYY-MM-DD]      the seven days up to that day
import { rdapCallerLimit, rdapDailyLimit, rdapStatsKey } from "../src/lib/rdap";
import { dayUsage, linksOf, reports, withoutAnswer, type DayUsage } from "../src/lib/rdap-usage";
import { redisConfig, redisPipeline } from "../src/lib/redis";

if (!redisConfig()) {
  console.error("No Redis configured (KV_REST_API_URL/KV_REST_API_TOKEN or UPSTASH_REDIS_REST_URL/_TOKEN).");
  process.exit(1);
}
const last = process.argv[2] ? Date.parse(`${process.argv[2]}T00:00:00Z`) : Date.now();
if (!Number.isFinite(last) || (process.argv[2] && !/^\d{4}-\d{2}-\d{2}$/.test(process.argv[2]))) {
  console.error("Day as YYYY-MM-DD.");
  process.exit(1);
}
const days = Array.from({ length: 7 }, (_, i) => new Date(last - (6 - i) * 86_400_000).toISOString().slice(0, 10));
const raw = await redisPipeline(days.map((d) => ["HGETALL", rdapStatsKey(d)]));
const limit = rdapDailyLimit();
console.log(`RDAP_DAILY_LIMIT here ${limit}, per caller ${rdapCallerLimit(limit)}. Links on .com and .net, days in UTC, quarters of six hours.`);
const week: DayUsage[] = [];
days.forEach((day, i) => {
  const d = dayUsage(day, raw[i]);
  if (!d) return console.log(`${day}: nothing counted`);
  week.push(d);
  const quarters = d.quarters.map((q) => `${q.asked}/${withoutAnswer(q)}`).join(" ");
  console.log(`${day}: ${linksOf(d)} links, queried ${d.asked}, cached ${d.cached}, without an answer ${withoutAnswer(d)} (caller's share ${d.share}, quarter used up ${d.quarter}, day used up ${d.day}, stopped ${d.stopped}, failed ${d.failed}); queried/without per quarter ${quarters}; first used up ${d.emptied ?? "never"}`);
});
for (const r of reports(week)) console.log(`REPORT ${r}`);
