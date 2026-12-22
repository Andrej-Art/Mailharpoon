// Facts about a loaded page that the scan itself does not score: reservations against text and data mining in its
// headers or meta tags, and whether it carries a challenge script or a visible captcha. Batch runs that collect
// features read them; the live scan does not use them. Pure functions on the answer, tested without a browser.

const SCAN = 200_000;
const NOAI = /\b(noai|noimageai)\b/i;
const META = /<meta\b[^>]{0,1000}>/gi;
const NAMED = new Set(["robots", "mailharpoon", "mailharpoon-collector", "ccbot", "gptbot", "google-extended"]);
// An attribute value with double, single or no quotes (minified HTML often drops them).
const attr = (tag: string, name: string) => {
  const m = tag.match(new RegExp(`\\b${name}[ \\t\\n\\r]*=[ \\t\\n\\r]*(?:"([^"]{0,500})"|'([^']{0,500})'|([^\\s"'>]{1,500}))`, "i"));
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : "";
};

/** noai, noimageai in X-Robots-Tag or "tdm-reservation: 1" in the headers of an answer, whatever its type. */
export function headersReserved(headers: Record<string, string | undefined>): boolean {
  const get = (k: string) => Object.entries(headers).find(([h]) => h.toLowerCase() === k)?.[1] ?? "";
  return NOAI.test(get("x-robots-tag")) || /^[ \t]*1\b/.test(get("tdm-reservation"));
}

/** noai, noimageai in a robots meta tag (or one for our and the AI crawlers' tokens), or meta tdm-reservation = 1. */
export function metaReserved(html: string): boolean {
  for (const m of html.slice(0, SCAN).match(META) ?? []) {
    const name = attr(m, "name").toLowerCase();
    const content = attr(m, "content");
    if (NAMED.has(name) && NOAI.test(content)) return true;
    if (name === "tdm-reservation" && /^[ \t]*1\b/.test(content)) return true;
  }
  return false;
}

const CHALLENGE_SCRIPT =
  /<(?:script|iframe)\b[^>]{0,1000}\bsrc[ \t]*=[ \t]*["']?[^"'\s>]{0,300}(?:google\.com\/recaptcha|recaptcha\.net|hcaptcha\.com|challenges\.cloudflare\.com|\/cdn-cgi\/challenge-platform|arkoselabs\.com|funcaptcha\.com)/i;
const CF_CHALLENGE_OBJECT = /window\._cf_chl_opt\b/;
const CAPTCHA_WIDGET = /\bclass[ \t]*=[ \t]*["']?[^"'>]{0,200}\b(?:g-recaptcha|h-captcha|cf-turnstile)\b/i;

export interface ChallengeFlags {
  /** A captcha or challenge script or frame (reCAPTCHA, hCaptcha, Turnstile, Cloudflare's challenge platform). */
  script: boolean;
  /** A visible captcha widget in the document (reCAPTCHA v2, hCaptcha, Turnstile). */
  visibleCaptcha: boolean;
}

// Paywall markers that do not depend on wording: structured data saying the content is not free, and the scripts of
// the common metering services. HTTP 402 is up to the caller, who knows the status.
const PAYWALL = [
  /"isAccessibleForFree"[ \t]*:[ \t]*"?false\b/i,
  /<script\b[^>]{0,1000}\bsrc[ \t]*=[ \t]*["']?[^"'\s>]{0,300}(?:tinypass\.com|cdn\.piano\.io)/i,
];
export function paywallFlag(html: string): boolean {
  const h = html.slice(0, SCAN);
  return PAYWALL.some((re) => re.test(h));
}

export function challengeFlags(html: string): ChallengeFlags {
  const h = html.slice(0, SCAN);
  return { script: CHALLENGE_SCRIPT.test(h) || CF_CHALLENGE_OBJECT.test(h), visibleCaptcha: CAPTCHA_WIDGET.test(h) };
}
