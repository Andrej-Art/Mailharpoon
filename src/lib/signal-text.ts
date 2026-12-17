// The sentence shown for one piece of evidence, in the reader's language. Shared by the report
// in the browser and the MCP server, so an agent reads the same explanation as a person.
//
// The sentences are fixed templates. A placeholder takes only a checked value of its kind: a
// number, a host name, or an entry of a fixed list. Anything else is replaced by a fixed text,
// not shortened, so no text from a checked page, certificate or model reaches the answer.
import type { Dict } from "@/i18n";
import { fill } from "@/i18n";
import type { Signal } from "@/lib/analyzers/types";
import { brandName } from "@/lib/data/brand-display";
import BRANDS from "@/lib/data/brands.json";
import PLATFORM_OWNERS from "@/lib/data/platform-owners.json";

export type SlotKind = "number" | "host" | "certHost" | "brand" | "code" | "terms" | "scripts" | "provider" | "issuer";

/** The kind of every placeholder in the signal texts and in report.aiBrand. A test keeps it complete. */
export const SLOT_KINDS: Record<string, SlotKind> = {
  risk: "number", port: "number", count: "number", length: "number", p: "number", pct: "number",
  hops: "number", days: "number", years: "number", rank: "number", score: "number",
  host: "host", domain: "host", from: "host", to: "host", shown: "host", real: "host", replyTo: "host",
  unicode: "host", suffix: "host", subdomain: "host", label: "host",
  subject: "certHost",
  brand: "brand",
  error: "code", type: "code", threat: "code", spf: "code", dkim: "code",
  words: "terms",
  scripts: "scripts",
  provider: "provider",
  issuer: "issuer",
};

const HOST = /^[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})*$/;
const CERT_HOST = /^[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})+$/;
// Letters, digits and marks of any script, dots and hyphens: what a host name can show in Unicode.
// No blanks, no control or format characters.
const HOST_CHARS = /^[\p{L}\p{N}\p{M}.-]+$/u;
const CODE = /^[A-Za-z0-9_-]{1,40}$/;
const TERM = /^[\p{Ll}\p{Nd}]+(?:[ -][\p{Ll}\p{Nd}]+){0,2}-?$/u;
const SCRIPTS = new Set(["Latin", "Cyrillic", "Greek", "Other"]);
const PROVIDERS = new Set(["Cloudflare"]);
// Certificate authorities as they name themselves in the issuer field; others are not shown.
const ISSUERS = new Set([
  "Let's Encrypt", "DigiCert Inc", "DigiCert, Inc.", "Google Trust Services", "Google Trust Services LLC", "Sectigo Limited",
  "GlobalSign nv-sa", "Amazon", "Cloudflare, Inc.", "ZeroSSL", "GoDaddy.com, Inc.", "Starfield Technologies, Inc.",
  "Microsoft Corporation", "Entrust, Inc.", "Apple Inc.", "IdenTrust", "Buypass AS-983163327", "Certum", "Unizeto Technologies S.A.",
  "Deutsche Telekom Security GmbH", "D-Trust GmbH", "SSL Corporation", "Actalis S.p.A.", "GEANT Vereniging", "SwissSign AG",
  "QuoVadis Limited", "Thawte, Inc.", "COMODO CA Limited", "Network Solutions L.L.C.", "Gandi", "HARICA", "TrustAsia Technologies, Inc.",
]);

const brandsJson = BRANDS as Record<string, string[]>;
// Brand keys, the name part of each official domain ("ebay"), and the owners of brand pages on platforms.
const BRAND_LIST = new Set([
  ...Object.keys(brandsJson),
  ...Object.values(brandsJson).flatMap((domains) => domains.map((d) => d.split(".")[0])),
  ...Object.values((PLATFORM_OWNERS as { hosts: Record<string, string> }).hosts),
]);

const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const BRAND_BY_NAME = new Map<string, string>();
for (const key of Object.keys(brandsJson)) {
  BRAND_BY_NAME.set(compact(key), key);
  BRAND_BY_NAME.set(compact(brandName(key)), key);
}

/** The key of the listed brand with exactly this name ("PayPal", "paypal"), or null. */
export function listedBrand(name: string | null | undefined): string | null {
  if (!name || name.length > 80) return null;
  return BRAND_BY_NAME.get(compact(name)) ?? null;
}

function hostValue(v: string): string | null {
  if (v.length > 253) return null;
  if (/^\[[0-9a-f:.]{2,45}\]$/i.test(v)) return v;
  if (!HOST_CHARS.test(v)) return null;
  try {
    return HOST.test(new URL(`https://${v}`).hostname) ? v : null;
  } catch {
    return null;
  }
}

/** A certificate's name as a host name: without a leading "*.", normalised (IDN as punycode). */
function certHostValue(v: string): string | null {
  const name = v.replace(/^\*\./, "");
  if (name.length > 253 || !HOST_CHARS.test(name)) return null;
  try {
    const host = new URL(`https://${name}`).hostname;
    return host.length <= 253 && CERT_HOST.test(host) ? host : null;
  } catch {
    return null;
  }
}

/** The value as it may appear in an answer text, or null when it is not a checked value of its kind. */
export function slotValue(kind: SlotKind, value: unknown): string | null {
  if (kind === "number") return typeof value === "number" && Number.isFinite(value) ? String(value) : null;
  if (typeof value !== "string" || value === "") return null;
  switch (kind) {
    case "host":
      return hostValue(value);
    case "certHost":
      return certHostValue(value);
    case "brand":
      return BRAND_LIST.has(value) ? brandName(value) : null;
    case "code":
      return CODE.test(value) ? value : null;
    case "terms": {
      const terms = value.split(", ");
      return terms.length <= 6 && terms.every((w) => w.length <= 60 && TERM.test(w)) ? value : null;
    }
    case "scripts":
      return value.split(" + ").every((s) => SCRIPTS.has(s)) ? value : null;
    case "provider":
      return PROVIDERS.has(value) ? value : null;
    case "issuer":
      return ISSUERS.has(value) ? value : null;
  }
}

/** The fixed text for a value that did not pass, in brackets unless the template already has them. */
export function withheld(t: Dict, tpl: string, name: string): string {
  const kind = SLOT_KINDS[name];
  const text = kind === "host" || kind === "certHost" ? t.report.slotNotHost : t.report.slotWithheld;
  return tpl.includes(`({${name}})`) ? text : `(${text})`;
}

function checkedParams(t: Dict, tpl: string, params: Signal["params"]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(params ?? {})) {
    const kind = SLOT_KINDS[name];
    out[name] = (kind ? slotValue(kind, value) : null) ?? withheld(t, tpl, name);
  }
  return out;
}

/** Answer texts of the MCP endpoint hold at most 300 characters, as its schema says. */
export const MAX_TEXT = 300;
export function clipText(text: string): string {
  return text.length <= MAX_TEXT ? text : `${text.slice(0, MAX_TEXT - 1)}…`;
}

export function signalText(t: Dict, s: Signal): string {
  const tpl = t.signals[s.id] ?? s.id;
  const params = checkedParams(t, tpl, s.params);
  const text = fill(tpl, params);
  // The AI layer names a brand only when it is on the list; otherwise the sentence is left out.
  const aiBrand = s.id.startsWith("ai_") ? slotValue("brand", s.params?.brand) : null;
  return aiBrand ? `${text} ${fill(t.report.aiBrand, { brand: aiBrand })}` : text;
}
