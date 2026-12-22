// Popularity and hosting lookups on the bundled lists, without any network access.
import popular from "@/lib/data/crux-popular.json";
import lexicon from "@/lib/data/lexicon.json";
import type { ParsedTarget } from "./url";

// Popularity from the Chrome UX Report (CrUX, by Google, CC BY 4.0; built by scripts/build-popular.mts,
// see NOTICE.md). CrUX publishes rank buckets, not ranks: the value is the bucket's upper bound (1,000,
// 5,000, 10,000, 50,000 or 100,000), so a rule "rank <= 10_000" keeps its meaning. Domains outside the
// first 100,000 are not listed.
let RANKS: Map<string, number> | null = null;
export function popularRank(domain: string): number | null {
  if (!RANKS) {
    RANKS = new Map();
    for (const [bucket, list] of Object.entries(popular.buckets as Record<string, string>)) {
      if (list) for (const d of list.split("\n")) RANKS.set(d, Number(bucket));
    }
  }
  return RANKS.get(domain) ?? null;
}

/**
 * Popularity of the host itself (security review of #77): beyond the first 10,000 only the
 * registrable domain or its www host inherit the domain's popularity, since phishing on other
 * people's subdomains of mid-sized domains is a common pattern.
 */
export function popularRankOfHost(t: Pick<ParsedTarget, "hostname" | "registrable">): number | null {
  const rank = popularRank(t.registrable);
  if (rank === null || rank <= 10_000) return rank;
  return t.hostname === t.registrable || t.hostname === `www.${t.registrable}` ? rank : null;
}

const USER_CONTENT = lexicon.user_content_hosts;
export function isUserContentHost(t: ParsedTarget): boolean {
  if (USER_CONTENT.some((h) => t.hostname === h || t.hostname.endsWith("." + h))) return true;
  // Machine-generated customer subdomains on a hoster ("cq796502.tw1.ru") don't inherit its reputation.
  return t.subdomain.split(".").some((l) => /\d{4,}/.test(l) || l.length >= 20);
}
