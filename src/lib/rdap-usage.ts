// Reads the daily sums of the registration queries (src/lib/rdap.ts) and says when too many links went
// without an answer. Sums only: no domain and no caller is in them. Used by scripts/rdap-usage.mts.
import { USAGE_SUMS as WHAT, type UsageSum } from "@/lib/rdap";

type Sums = Record<UsageSum, number>;

export interface DayUsage extends Sums {
  /** YYYY-MM-DD */
  date: string;
  /** The same per quarter of the UTC day. */
  quarters: Sums[];
  /** When the released part was first used up, HH:MM (UTC). */
  emptied: string | null;
}

/** One day from the flat list HGETALL returns; null without a sum. */
export function dayUsage(day: string, raw: unknown): DayUsage | null {
  const list = Array.isArray(raw) ? raw.map(String) : [];
  if (!list.length) return null;
  const h = new Map<string, string>();
  for (let i = 0; i + 1 < list.length; i += 2) h.set(list[i], list[i + 1]);
  const quarters = [1, 2, 3, 4].map((q) => Object.fromEntries(WHAT.map((w) => [w, Number(h.get(`q${q}:${w}`) ?? 0)])) as Sums);
  const sum = Object.fromEntries(WHAT.map((w) => [w, quarters.reduce((a, q) => a + q[w], 0)])) as Sums;
  return { date: day, ...sum, quarters, emptied: h.get("emptied") ?? null };
}

/** Links on .com and .net, and those of them that got no answer, for whatever reason. */
export const linksOf = (d: Sums) => d.asked + d.cached + d.quarter + d.day + d.share + d.stopped;
export const withoutAnswer = (d: Sums) => d.failed + d.quarter + d.day + d.share + d.stopped;

/** What has to be reported. `week`: the last seven days, those without a sum left out. */
export function reports(week: DayUsage[]): string[] {
  const out = week
    .filter((d) => withoutAnswer(d) >= 20 && withoutAnswer(d) > 0.3 * linksOf(d))
    .map((d) => `${d.date}: ${withoutAnswer(d)} of ${linksOf(d)} links without an answer (more than 30 %)`);
  const many = week.filter((d) => withoutAnswer(d) > 0.1 * linksOf(d));
  if (many.length >= 3 && week.reduce((a, d) => a + linksOf(d), 0) >= 20)
    out.push(`more than 10 % of the links without an answer on ${many.length} of 7 days (${many.map((d) => d.date).join(", ")})`);
  return out;
}
