// Sources of the weekly evaluation (scripts/eval-weekly.mts) that can be tested without a network.
import { parse } from "tldts";

/**
 * Origins of one rank bucket of a CrUX top list (columns "origin" and "rank", as published by
 * github.com/zakird/crux-top-lists), one per registrable domain, without domains `skip` names (the
 * bundled popularity list).
 */
export function cruxOrigins(csv: string, bucket: string, skip: (domain: string) => boolean): string[] {
  const [head, ...lines] = csv.split("\n");
  const cols = (head ?? "").split(",").map((c) => c.trim().toLowerCase());
  const oi = cols.indexOf("origin");
  const ri = cols.indexOf("rank");
  if (oi < 0 || ri < 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of lines) {
    const f = line.split(",");
    const origin = f[oi]?.trim() ?? "";
    if (f[ri]?.trim() !== bucket || !/^https?:\/\/[^/]+$/i.test(origin)) continue;
    const d = parse(origin).domain;
    if (!d || seen.has(d) || skip(d)) continue;
    seen.add(d);
    out.push(origin);
  }
  return out;
}
