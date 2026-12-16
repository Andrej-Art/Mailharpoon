// Whether a link may only forward to another address that it carries itself: in a query
// parameter, in the fragment or in the path. Used where a well-known domain would vouch for a
// page that was never read (fusion.ts): on such a domain an open redirect sends the visitor on.
//
// Rules of the security architect (mailharpoon-hq#22): recognise generously, because a false hit
// only turns "no risk found" into "no verdict possible" for a page we could not read, while a
// missed one lets an open redirect pass as safe. No list of parameter names: it is never complete.
import { parse } from "tldts";

const MAX_CANDIDATES = 200;
const MAX_LENGTH = 4096;

const registrable = (host: string): string | null => parse(host, { allowPrivateDomains: false }).domain ?? null;

/** Decoded up to twice, so that %252F%252F reads as //. Each step is kept. */
function decodings(value: string): string[] {
  const out = [value];
  let v = value;
  for (let i = 0; i < 2; i++) {
    try {
      const next = decodeURIComponent(v.replace(/\+/g, " "));
      if (next === v) break;
      out.push(next);
      v = next;
    } catch {
      break;
    }
  }
  return out;
}

/** A host with at least two labels and a real public ending (not just "has a dot"). The reserved
 *  endings example, test and invalid count too: they never resolve, and tests and reports use them. */
function hostOf(text: string): string | null {
  const m = text.match(/^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)\.?(?=$|[/?#:\\])/i);
  if (!m) return null;
  const p = parse(m[1], { allowPrivateDomains: false });
  return p.domain && (p.isIcann || /\.(example|test|invalid)$/i.test(m[1])) ? m[1].toLowerCase() : null;
}

/** The host a value points to, if it is an address: with a scheme, starting with //, or without a scheme. */
function addressHost(raw: string): string | null {
  // Blanks and backslashes are ignored the way browsers do (https:\/\/host, " //host").
  const v = raw.trim().replace(/\\/g, "/").replace(/^\s+/, "");
  const withScheme = v.match(/^https?:\s*\/*\s*(.*)$/i);
  if (withScheme) return hostOf(withScheme[1].replace(/^[^@/?#]*@/, ""));
  if (v.startsWith("//")) return hostOf(v.replace(/^\/+/, "").replace(/^[^@/?#]*@/, ""));
  // A relative path (/dashboard) is no address; "evil.example/login" is.
  if (v.startsWith("/")) return null;
  return hostOf(v);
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

/** The values of a link that may carry another address: parameters, fragment parts and path segments. */
function candidates(u: URL): string[] {
  const out: string[] = [];
  for (const v of u.searchParams.values()) out.push(v);
  const fragment = u.hash.replace(/^#/, "");
  if (fragment) {
    out.push(fragment);
    // #url=…, #/redirect?to=…
    for (const part of fragment.split(/[?&]/)) out.push(part.includes("=") ? part.slice(part.indexOf("=") + 1) : part);
  }
  // Every segment, and every rest of the path from a segment on, so /redirect/https://host/x is seen whole.
  const segments = u.pathname.split("/").filter(Boolean);
  segments.forEach((s, i) => {
    out.push(s);
    out.push(segments.slice(i).join("/"));
    if (/^https?:$/i.test(s)) out.push(`${s}//${segments.slice(i + 1).join("/")}`);
  });
  return out.slice(0, MAX_CANDIDATES);
}

/**
 * True when the link carries an address of another site. Relative paths and addresses on the same
 * registrable domain (an internal redirect such as accounts.google.com on google.com) do not count.
 */
export function forwardsElsewhere(url: string | undefined): boolean {
  if (!url || url.length > MAX_LENGTH) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (/aHR0c/.test(u.search + u.hash + u.pathname)) return true; // base64 of "http" in any value
  const own = registrable(u.hostname);
  for (const candidate of candidates(u)) {
    for (const value of decodings(candidate)) {
      const host = addressHost(value) ?? base64Host(value);
      if (!host) continue;
      const theirs = registrable(host);
      if (!own || !theirs || theirs !== own) return true;
    }
  }
  return false;
}
