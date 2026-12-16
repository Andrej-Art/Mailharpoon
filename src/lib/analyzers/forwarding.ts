// Whether a link may only forward to another address that it carries itself: in a query
// parameter, in the fragment or in the path. Used where a well-known domain would vouch for a
// page that was never read (fusion.ts): on such a domain an open redirect sends the visitor on.
//
// Rules of the security architect (mailharpoon-hq#22): recognise generously, because a false hit
// only turns "no risk found" into "no verdict possible" for a page we could not read, while a
// missed one lets an open redirect pass as safe. Wherever this check cannot look at a link in
// full (too long, too many parts, still encoded), it answers "forwards". No list of parameter
// names: it is never complete.
import { parse } from "tldts";

const MAX_CANDIDATES = 200;
const MAX_LENGTH = 4096;
const MAX_DECODINGS = 5;
// The usual campaign tags name the site a visitor came from (utm_source=news.ycombinator.com),
// never a target. Only these names: any other utm_… parameter is read like the rest.
const TRACKING_PARAM = /^utm_(source|medium|campaign|term|content|id)$/i;
// Endings of country domains that are also common file endings. In the last part of a path,
// "README.md" is a file; there such a name counts only with a further host part in front
// (www.evil.md). With a scheme or // any host counts as before.
const FILE_LIKE_ENDING = /^[^.]+\.(md|py|sh|rs)$/i;

/** The registrable domain, with platforms (github.io, vercel.app) as their own endings. */
const registrable = (host: string): string | null => parse(host, { allowPrivateDomains: true }).domain ?? null;

/** Every decoding step until the value no longer changes; `settled` is false when it still would. */
function decodings(value: string): { steps: string[]; settled: boolean } {
  const steps = [value];
  let v = value;
  for (let i = 0; i < MAX_DECODINGS; i++) {
    let next: string;
    try {
      next = decodeURIComponent(v.replace(/\+/g, " "));
    } catch {
      return { steps, settled: true }; // a lone % is no encoding
    }
    if (next === v) return { steps, settled: true };
    steps.push(next);
    v = next;
  }
  let changes = false;
  try {
    changes = decodeURIComponent(v) !== v;
  } catch {}
  return { steps, settled: !changes };
}

/** A host without a scheme: two labels or more and a real public ending (not just "has a dot").
 *  The reserved endings example, test and invalid count too: they never resolve, tests use them. */
function bareHost(text: string): string | null {
  const m = text.match(/^([\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?)+)\.?(?=$|[/?#:\\])/u);
  if (!m) return null;
  let host: string;
  try {
    host = new URL(`https://${m[1]}/`).hostname;
  } catch {
    return null;
  }
  const p = parse(host, { allowPrivateDomains: false });
  return p.domain && (p.isIcann || /\.(example|test|invalid)$/i.test(host)) ? host : null;
}

/** The host a value points to; "" when it is an address whose host cannot be named. null: no address. */
function addressHost(raw: string): string | null {
  // Blanks and backslashes are read the way browsers do (https:\/\/host, " //host").
  const v = raw.trim().replace(/\\/g, "/");
  if (/^https?:/i.test(v) || v.startsWith("//")) {
    // With a scheme or //, any host counts: names, IP addresses in every notation, international names.
    try {
      return new URL(v.startsWith("//") ? `https:${v}` : v).hostname;
    } catch {
      return "";
    }
  }
  // A relative path (/dashboard) is no address; "evil.example/login" is.
  if (v.startsWith("/")) return null;
  // Without a scheme, an @ makes the part behind it the host once a redirect puts a scheme in front.
  if (/^[^/?#\s]*@[^/?#\s]+/.test(v)) return "";
  return bareHost(v);
}

/** Base64 or Base64url of an address. */
function base64Host(value: string): string | null {
  const v = value.trim();
  if (v.length < 12 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(v)) return null;
  try {
    const text = Buffer.from(v.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    return /^[\x20-\x7e]+$/.test(text) ? addressHost(text) : null;
  } catch {
    return null;
  }
}

/**
 * The values of a link that may carry another address: parameters, fragment parts and path
 * segments. null as soon as there are more than MAX_CANDIDATES: the link is not read in full then,
 * and the work stays bounded however many parts it has.
 */
function candidates(u: URL): { value: string; lastSegment?: boolean }[] | null {
  const out: { value: string; lastSegment?: boolean }[] = [];
  const push = (value: string, lastSegment = false) => {
    out.push({ value, lastSegment });
    return out.length <= MAX_CANDIDATES;
  };
  for (const [k, v] of u.searchParams) if (!TRACKING_PARAM.test(k) && !push(v)) return null;
  const fragment = u.hash.replace(/^#/, "");
  if (fragment) {
    if (!push(fragment)) return null;
    // #url=…, #/redirect?to=…
    for (const part of fragment.split(/[?&]/)) if (!push(part.includes("=") ? part.slice(part.indexOf("=") + 1) : part)) return null;
  }
  // Every segment, and every rest of the path from a segment on, so /redirect/https://host/x is seen whole.
  const segments = u.pathname.split("/").filter(Boolean);
  if (segments.length > MAX_CANDIDATES) return null;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const last = i === segments.length - 1;
    if (!push(s, last)) return null;
    if (!last && !push(segments.slice(i).join("/"))) return null;
    if (/^https?:$/i.test(s) && !push(`${s}//${segments.slice(i + 1).join("/")}`)) return null;
  }
  return out;
}

/**
 * True when the link carries an address of another site, or cannot be looked at in full. Relative
 * paths and addresses on the same registrable domain (an internal redirect such as
 * accounts.google.com on google.com) do not count.
 */
export function forwardsElsewhere(url: string | undefined): boolean {
  if (!url) return false;
  if (url.length > MAX_LENGTH) return true;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (/aHR0c/.test(u.search + u.hash + u.pathname)) return true; // base64 of "http" in any value
  const all = candidates(u);
  if (!all) return true;
  const own = registrable(u.hostname);
  for (const candidate of all) {
    const { steps, settled } = decodings(candidate.value);
    if (!settled) return true;
    for (const raw of steps) {
      // Invisible format characters (bidi marks, zero width) and control characters do not hide an address.
      const value = raw.replace(/[\p{Cf}\u0000-\u001f\u007f]/gu, "");
      if (candidate.lastSegment && FILE_LIKE_ENDING.test(value.trim())) continue;
      const host = addressHost(value) ?? base64Host(value);
      if (host === null) continue;
      const theirs = host ? registrable(host) : null;
      if (!own || !theirs || theirs !== own) return true;
    }
  }
  return false;
}
