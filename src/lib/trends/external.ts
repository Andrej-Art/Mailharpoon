// How often other services currently report a domain, counted per registrable domain to show which
// campaigns are active right now. No source is in use at the moment: OpenPhish and URLhaus are no
// longer counted (legal review, December 2026); permitted lists (CERT Polska, the phishunt API
// without OpenPhish or Google flags) follow in a separate change. The counts flow
// into the "currently circulating" list next to the checks made with Mailharpoon.
import { parseTarget } from "@/lib/analyzers/url";

export interface ExternalCounts {
  /** Reported links per registrable domain, per service. */
  bySource: Record<string, Map<string, number>>;
}


/** Registrable domain of a link; IP addresses are skipped, they mean nothing to readers. */
export function domainOf(link: string): string | null {
  if (!/^https?:\/\//i.test(link)) return null;
  try {
    const t = parseTarget(link);
    return t.isIp || !t.registrable.includes(".") ? null : t.registrable;
  } catch {
    return null;
  }
}

export function countDomains(links: string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of links) {
    const d = domainOf(l);
    if (d) out.set(d, (out.get(d) ?? 0) + 1);
  }
  return out;
}

/** Never throws: a failing service simply contributes nothing. */
export async function externalCounts(): Promise<ExternalCounts> {
  return { bySource: {} };
}
