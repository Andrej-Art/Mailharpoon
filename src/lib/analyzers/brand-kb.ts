// Lookup into the Wikidata brand knowledge base (scripts/build-brand-kb.mts):
// which domains does an organisation officially use, and whose official site is a domain.
import kb from "@/lib/data/brand-kb.json";

const LEGAL =
  /\b(ag|gmbh|mbh|se|inc|ltd|llc|plc|co|kg|kgaa|eg|ev|corp|corporation|company|sa|nv|bv|ab|asa|spa|holding|holdings|group|gruppe|the|und|and)\b/g;

/** Comparable form of an organisation name: no accents, legal form or punctuation. */
export function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(LEGAL, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Org = [id: string, names: string[], domains: string[]];
const ORGS = (kb as unknown as { orgs: Org[] }).orgs;

// The knowledge base holds about 100,000 names. Normalising all of them took about 300 ms, paid
// by the first page check of a process even though a check looks up only a few domains. So the
// index by domain holds organisations, and their names are normalised when first asked for.
const orgNames: (string[] | undefined)[] = [];
function namesOf(i: number): string[] {
  return (orgNames[i] ??= [...new Set(ORGS[i][1].map(normName).filter((n) => n.length >= 2))]);
}

let byDomain: Map<string, number[]> | null = null;
function domainIndex() {
  if (byDomain) return byDomain;
  byDomain = new Map();
  ORGS.forEach(([, , domains], i) => {
    for (const d of domains) {
      const orgs = byDomain!.get(d);
      if (orgs) orgs.push(i);
      else byDomain!.set(d, [i]);
    }
  });
  return byDomain;
}

let byName: Map<string, Set<string>> | null = null;
function nameIndex() {
  if (byName) return byName;
  byName = new Map();
  ORGS.forEach(([, , domains], i) => {
    for (const n of namesOf(i)) {
      const set = byName!.get(n) ?? new Set();
      for (const d of domains) set.add(d);
      byName!.set(n, set);
    }
  });
  return byName;
}

/** Official domains of an organisation with exactly this (normalised) name or alias. */
export function kbDomainsFor(brand: string): Set<string> {
  return nameIndex().get(normName(brand)) ?? new Set();
}

/** Normalised names of the organisations whose official website is this domain. */
export function kbOrgsAt(domain: string): string[] {
  return (domainIndex().get(domain) ?? []).flatMap(namesOf);
}

const words = (s: string) => ` ${s} `;

/**
 * Does the domain belong to an organisation carrying this brand name? Covers groups with
 * many members: "Sparkasse" matches the official site of "Sparkasse KölnBonn".
 */
export function kbBrandAt(brand: string, domain: string): boolean {
  const b = normName(brand);
  if (b.length < 3) return false;
  return kbOrgsAt(domain).some((n) => n === b || (b.length >= 4 && words(n).includes(words(b))) || (n.length >= 6 && words(b).includes(words(n))));
}
