// Reputation layer: popularity (Chrome UX Report), domain age (RDAP) and certificate history (CT logs).
// Newly registered domains with freshly issued certificates are among the strongest
// predictors of phishing in recent measurement studies.
import { platformOwner } from "./platform";
import popular from "@/lib/data/crux-popular.json";
import lexicon from "@/lib/data/lexicon.json";
import { getJson } from "@/lib/net/safe-fetch";
import { registration } from "@/lib/rdap";
import { signal, type LayerResult, type Signal } from "./types";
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

export interface ReputationData {
  /** CrUX rank bucket (upper bound) of the registrable domain, or null outside the first 100,000. */
  popularRank: number | null;
  userContentPlatform: boolean;
  registeredAt: string | null;
  expiresAt: string | null;
  ageDays: number | null;
  registrar: string | null;
  rdapStatus: string[];
  firstCertAt: string | null;
  certCount: number | null;
  /** Why registration data may be missing: some registries (e.g. DENIC for .de) never publish dates. */
  rdapNote: "ok" | "no_dates" | "failed" | "not_applicable" | "not_queried";
  ctNote: "ok" | "skipped_popular" | "failed" | "not_applicable" | "not_queried";
}

/** MH_CT: unset or empty looks up certificate history at crt.sh; "off" (or any other value) does not. */
export function ctMode(env: Record<string, string | undefined> = process.env): "on" | "off" {
  const v = env.MH_CT;
  return v === undefined || v === "" || v === "on" ? "on" : "off";
}

const DAY = 86_400_000;

const UA = { "user-agent": "Mailharpoon/0.1-beta (+https://github.com/Andrej-Art/Mailharpoon)", accept: "application/rdap+json" };
async function firstCertificate(domain: string): Promise<{ first: string | null; count: number } | null> {
  const rows = await getJson<{ not_before: string }[]>(
    `https://crt.sh/?q=${encodeURIComponent(domain)}&output=json&deduplicate=Y`,
    { headers: { "user-agent": UA["user-agent"] } },
    6000,
  );
  if (!rows) return null;
  const first = rows.reduce<string | null>((min, r) => (!min || r.not_before < min ? r.not_before : min), null);
  return { first: first ? `${first}Z` : null, count: rows.length };
}

const SHORTENERS = new Set(lexicon.shorteners);

/** The part of the reputation layer that needs no network: popularity rank and user-content hosting. */
export function localReputation(t: ParsedTarget): { signals: Signal[]; rank: number | null; userContent: boolean } {
  const s: Signal[] = [];
  const R = "reputation" as const;
  const userContent = isUserContentHost(t);

  const shortener = SHORTENERS.has(t.registrable);
  const rank = t.isIp ? null : popularRankOfHost(t);
  if (rank && shortener) {
    // A popular shortener says nothing about where it points; the redirect layer judges the target.
  } else if (rank) {
    // Popular platforms that host user content (Google Sites/Forms, Notion, Dropbox ...) are
    // abused heavily, so their popularity says little about the specific page.
    const w = userContent ? -0.4 : rank <= 1_000 ? -3.5 : rank <= 10_000 ? -2.8 : -1.8;
    s.push(signal(R, "tranco_rank", w, { rank }));
  }
  // A brand's own platform page (microsoft.github.io) is not anonymous user content.
  if (userContent && !platformOwner(t.registrable)) s.push(signal(R, "user_content_platform", 0.4, { host: t.hostname }));
  return { signals: s, rank, userContent };
}

export async function analyzeReputation(t: ParsedTarget): Promise<LayerResult<ReputationData>> {
  const start = Date.now();
  const R = "reputation" as const;
  const local = localReputation(t);
  const s: Signal[] = local.signals;
  const { rank, userContent } = local;

  const data: ReputationData = {
    popularRank: rank,
    userContentPlatform: userContent,
    registeredAt: null,
    expiresAt: null,
    ageDays: null,
    registrar: null,
    rdapStatus: [],
    firstCertAt: null,
    certCount: null,
    rdapNote: "not_applicable",
    ctNote: "not_applicable",
  };

  // Registration data only exists for registrable, non-private domains. RDAP is a single cheap
  // request, so it always runs. The certificate history (crt.sh) can return tens of thousands of
  // rows for big sites, so it is only fetched for domains outside the popularity list.
  if (!t.isIp && !t.isPrivateSuffix) {
    // Registration data only where the registry's terms allow it (src/lib/rdap.ts).
    // MH_CT=off (batch evaluations): no crt.sh request, reported as not queried rather than failed.
    const ctOff = ctMode() === "off";
    const [reg0, ct] = await Promise.all([registration(t.icannDomain), rank || ctOff ? Promise.resolve(null) : firstCertificate(t.icannDomain)]);
    data.ctNote = rank ? "skipped_popular" : ctOff ? "not_queried" : ct ? "ok" : "failed";
    const r = reg0.data;
    data.rdapNote = reg0.note !== "queried" ? reg0.note : !r ? "failed" : r.registeredAt ? "ok" : "no_dates";

    if (r) {
      const reg = r.registeredAt;
      const exp = r.expiresAt;
      data.registeredAt = reg;
      data.expiresAt = exp;
      data.rdapStatus = r.status;
      data.registrar = r.registrar;
      // On a user-content platform the registration belongs to the platform, not to the page on it.
      if (reg && !userContent) {
        const age = Math.floor((Date.now() - Date.parse(reg)) / DAY);
        data.ageDays = age;
        if (age < 7) s.push(signal(R, "domain_age", 2.6, { days: age }));
        else if (age < 30) s.push(signal(R, "domain_age", 1.9, { days: age }));
        else if (age < 180) s.push(signal(R, "domain_age", 1.0, { days: age }));
        else if (age < 365) s.push(signal(R, "domain_age", 0.3, { days: age }));
        else if (age > 5 * 365) s.push(signal(R, "domain_age_old", -1.0, { years: Math.floor(age / 365) }));
        else s.push(signal(R, "domain_age_old", -0.4, { years: Math.floor(age / 365) }));
      }
      if (exp && reg && Date.parse(exp) - Date.parse(reg) <= 400 * DAY && (data.ageDays ?? 999) < 365)
        s.push(signal(R, "short_registration", 0.3));
      if (data.rdapStatus.some((x) => /hold|suspend/i.test(x))) s.push(signal(R, "registry_hold", 2.0));
    }

    if (ct) {
      data.firstCertAt = ct.first;
      data.certCount = ct.count;
      if (ct.first) {
        const certAge = Math.floor((Date.now() - Date.parse(ct.first)) / DAY);
        if (certAge < 14) s.push(signal(R, "fresh_certificate", 1.2, { days: certAge }));
        else if (certAge < 60) s.push(signal(R, "fresh_certificate", 0.5, { days: certAge }));
      }
    }
  }

  return { layer: "reputation", status: "ok", ms: Date.now() - start, signals: s, data };
}
