// Visitor statistics without cookies and without recognising anyone.
//
// Off by default. NEXT_PUBLIC_ANALYTICS selects the provider at build time:
//   vercel     Vercel Web Analytics (same origin, no new recipient; counts a visitor by a daily
//              salted hash of IP and browser, no cookie, no cross-site tracking)
//   plausible  Plausible (EU-hosted, open source, no cookie); the script host is
//              NEXT_PUBLIC_PLAUSIBLE_HOST (default https://plausible.io) and the site is counted
//              under the host name of NEXT_PUBLIC_SITE_URL
// Anything else, or no value, keeps the site without statistics. The privacy policy, the privacy
// notice and the Content-Security-Policy read the same setting, so they stay truthful together.

export type AnalyticsProvider = "vercel" | "plausible" | null;

const PLAUSIBLE_DEFAULT_HOST = "https://plausible.io";

export function parseAnalyticsProvider(value: string | undefined): AnalyticsProvider {
  const v = (value ?? "").trim().toLowerCase();
  return v === "vercel" || v === "plausible" ? v : null;
}

/** Normalises a host setting to an origin, e.g. "plausible.io/" → "https://plausible.io". */
export function normaliseHost(value: string | undefined, fallback: string): string {
  const raw = (value ?? "").trim().replace(/\/+$/, "");
  if (!raw) return fallback;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return fallback;
  }
}

export const analyticsProvider = (): AnalyticsProvider => parseAnalyticsProvider(process.env.NEXT_PUBLIC_ANALYTICS);

/** Origin of the Plausible script and its collection endpoint. */
export const analyticsHost = (): string => normaliseHost(process.env.NEXT_PUBLIC_PLAUSIBLE_HOST, PLAUSIBLE_DEFAULT_HOST);

/** Extra Content-Security-Policy sources the chosen provider needs (Vercel is same-origin). */
export function analyticsCspSources(provider: AnalyticsProvider, host: string): { script: string[]; connect: string[] } {
  if (provider === "plausible") return { script: [host], connect: [host] };
  return { script: [], connect: [] };
}

/** One sentence for the privacy notice while statistics are on; empty otherwise. */
export function statsNoticeSentence(locale: "de" | "en"): string {
  if (!analyticsProvider()) return "";
  return locale === "de" ? " Besuche zählen wir ohne Cookies und ohne Wiedererkennung." : " We count visits without cookies and without recognising anyone.";
}
