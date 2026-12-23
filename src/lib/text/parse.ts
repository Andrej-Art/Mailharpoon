// Turns a pasted message (raw email source, plain email body, SMS or chat text)
// into structured data: sender, auth results, readable body and every link it contains.
import type * as cheerio from "cheerio";
import { parse as parseDomain } from "tldts";
import { unwrapUrl } from "@/lib/analyzers/unwrap";
import { angleAddress, anyOf, before, either, isSpace, stripEdges } from "./linear";
import { loadHtml, PageTooComplex } from "./html";

const QUOTE_OR_SPACE = either(anyOf("\"'"), isSpace);
const TRAILING_PUNCT = anyOf(".,;:!?…");

export interface Address {
  name: string;
  address: string;
  domain: string;
}

export interface LinkRef {
  url: string;
  /** Visible anchor text in HTML mails, when it differs from the target. */
  text?: string;
}

export interface ParsedMessage {
  kind: "email" | "text";
  /** Not all of the message was read (HTML that could not be parsed, more text than is kept, more links than MAX_LINKS); it is never "safe" then. */
  incomplete?: boolean;
  hasHeaders: boolean;
  subject: string | null;
  from: Address | null;
  replyTo: Address | null;
  returnPath: string | null;
  auth: { spf: string | null; dkim: string | null; dmarc: string | null };
  body: string;
  /** The HTML part of an email as text, when it says anything that the plain text part, which is `body`, does not. */
  alternative?: string;
  /** Only the sentences of `alternative` that `body` does not have. */
  beyond?: string;
  /** Every link of both forms, at most MAX_COLLECTED. */
  links: LinkRef[];
}

/** More links than this make a message incomplete: only a few are checked in depth. */
const MAX_LINKS = 10;
/** Links that are collected at all; the caller picks the ones to check. */
const MAX_COLLECTED = 100;
// The part of a message that is kept and read. URL extraction scans no more than that either, which caps the regex work
// regardless of the 100 KB input limit. A longer message counts as incomplete.
const MAX_SCAN_CHARS = 20_000;

function decodeEncodedWords(s: string): string {
  return s.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_, charset: string, enc: string, data: string) => {
    try {
      const bytes =
        enc.toUpperCase() === "B"
          ? Buffer.from(data, "base64")
          : Buffer.from(data.replace(/_/g, " ").replace(/=([0-9A-F]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))), "latin1");
      return new TextDecoder(charset.toLowerCase().includes("8859") ? "latin1" : "utf-8").decode(bytes);
    } catch {
      return data;
    }
  });
}

function decodeQuotedPrintable(s: string): string {
  const bytes = Buffer.from(s.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))), "latin1");
  return bytes.toString("utf8");
}

export function parseAddress(raw: string | undefined): Address | null {
  if (!raw) return null;
  const v = decodeEncodedWords(raw).trim();
  const m = angleAddress(v) ?? v.match(/^()([^\s<>]+@[^\s<>]+)/)?.slice(1);
  if (!m) return null;
  const address = m[1].toLowerCase().replace(/^mailto:/, "");
  return { name: stripEdges(m[0], QUOTE_OR_SPACE, QUOTE_OR_SPACE), address, domain: address.split("@")[1] ?? "" };
}

/** Split "Header: value" lines (with folded continuations) from the body. */
function splitHeaders(raw: string): { headers: Map<string, string[]>; body: string } | null {
  const text = raw.replace(/\r\n/g, "\n");
  const end = text.search(/\n\s*\n/);
  if (end < 0) return null;
  const block = text.slice(0, end);
  const lines = block.split("\n");
  if (!/^[A-Za-z][\w-]*:\s/.test(lines[0] ?? "")) return null;
  const headers = new Map<string, string[]>();
  let current = "";
  for (const line of lines) {
    if (/^\s/.test(line) && current) {
      const arr = headers.get(current)!;
      arr[arr.length - 1] += " " + line.trim();
    } else {
      const m = line.match(/^([A-Za-z][\w-]*):\s?(.*)$/);
      if (!m) return null;
      current = m[1].toLowerCase();
      headers.set(current, [...(headers.get(current) ?? []), m[2]]);
    }
  }
  const looksLikeMail = headers.has("from") && (headers.has("subject") || headers.has("received") || headers.has("date") || headers.has("to"));
  return looksLikeMail ? { headers, body: text.slice(end).trim() } : null;
}

/** The readable parts of a (possibly multipart) MIME body: all plain text parts together, and all HTML parts together. */
function mimeBody(headers: Map<string, string[]>, body: string): { text: string; html: string | null } {
  const ctype = headers.get("content-type")?.[0] ?? "text/plain";
  const cte = (headers.get("content-transfer-encoding")?.[0] ?? "").toLowerCase();
  const decode = (s: string, enc: string) =>
    enc.includes("base64") ? Buffer.from(s.replace(/\s+/g, ""), "base64").toString("utf8") : enc.includes("quoted-printable") ? decodeQuotedPrintable(s) : s;

  const boundary = ctype.match(/boundary="?([^";]+)"?/i)?.[1];
  if (boundary) {
    const texts: string[] = [];
    const htmls: string[] = [];
    for (const part of body.split(`--${boundary}`)) {
      const sp = splitPart(part);
      if (!sp) continue;
      const pt = sp.headers.get("content-type")?.[0] ?? "";
      const pe = (sp.headers.get("content-transfer-encoding")?.[0] ?? "").toLowerCase();
      if (/multipart\//i.test(pt)) {
        const nested = mimeBody(sp.headers, sp.body);
        texts.push(nested.text);
        htmls.push(nested.html ?? "");
      } else if (/message\/rfc822/i.test(pt)) {
        const forwarded = splitPart(sp.body);
        const nested = forwarded && mimeBody(forwarded.headers, forwarded.body);
        texts.push(nested?.text ?? sp.body);
        htmls.push(nested?.html ?? "");
      } else if (/text\/plain/i.test(pt)) texts.push(decode(sp.body, pe));
      else if (/text\/html/i.test(pt)) htmls.push(decode(sp.body, pe));
    }
    return { text: texts.filter((x) => x.trim()).join("\n\n"), html: htmls.filter((x) => x.trim()).join("\n") || null };
  }
  const decoded = decode(body, cte);
  return /text\/html/i.test(ctype) ? { text: "", html: decoded } : { text: decoded, html: null };
}

const lettersOnly = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** The sentences of the HTML text that the plain text does not have; spaces and punctuation do not matter. Usually none. */
function beyond(html: string, plain: string): string {
  const known = lettersOnly(plain);
  return html
    .split(/(?<=[.!?…])\s|\n+/)
    .filter((x) => {
      const letters = lettersOnly(x);
      return letters && !known.includes(letters);
    })
    .join("\n");
}

function splitPart(part: string): { headers: Map<string, string[]>; body: string } | null {
  const p = part.replace(/^\s*\n/, "");
  const end = p.search(/\n\s*\n/);
  if (end < 0) return null;
  const headers = new Map<string, string[]>();
  // A header may go on in the next line, which then starts with a space.
  for (const line of p.slice(0, end).replace(/\n[ \t]+/g, " ").split("\n")) {
    const m = line.match(/^([A-Za-z][\w-]*):\s?(.*)$/);
    if (m) headers.set(m[1].toLowerCase(), [m[2]]);
  }
  return { headers, body: p.slice(end).trim() };
}

// Each label is length-bounded ({1,63}, the DNS limit) and the number of labels is bounded
// ({0,15}), so there is no unbounded nested quantifier: a long run of hyphens or dots cannot
// drive catastrophic backtracking (was O(n^2); a 100 KB message blocked the event loop ~40 s).
const URL_RE =
  /\b(?:h[tx]{2}ps?:\/\/|www\.)[^\s<>"'()\]]+|\b[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,15}\.[a-z]{2,24}\/[^\s<>"'()]*|\b[a-z0-9-]{1,63}(?:(?:\[\.\]|\.)[a-z0-9-]{1,63}){0,15}(?:\[\.\]|\.)(?:com|net|org|de|info|top|xyz|online|site|shop|app|dev|io|cc|me|link|click|help|live|co|eu|at|ch|ru|cn)\b/gi;

/** Find URLs in free text, including defanged ones (hxxp://evil[.]com) and bare domains with a path. */
export function extractUrls(raw: string): string[] {
  // Re-fang defanged indicators first: hxxp://, evil[.]com, evil(.)com, evil{.}com
  const text = raw.slice(0, MAX_SCAN_CHARS).replace(/\[\.\]|\(\.\)|\{\.\}/g, ".").replace(/\bhxxp/gi, "http");
  const out = new Set<string>();
  for (const m of text.matchAll(URL_RE)) {
    let u = stripEdges(m[0], null, TRAILING_PUNCT);
    if (!/^https?:\/\//i.test(u)) u = `http://${u}`;
    try {
      const host = new URL(u).hostname;
      const p = parseDomain(host);
      if (!p.isIp && !p.publicSuffix) continue;
      if (!p.isIp && !p.domain) continue;
      // Skip email domains that only appeared as part of an address ("max@firma.de").
      const idx = m.index ?? 0;
      if (text[idx - 1] === "@") continue;
      out.add(u);
    } catch {}
    if (out.size >= MAX_COLLECTED) break;
  }
  return [...out];
}

function htmlToText(html: string): { text: string; links: LinkRef[]; incomplete?: boolean } {
  let $: cheerio.CheerioAPI;
  try {
    $ = loadHtml(html);
  } catch (e) {
    if (!(e instanceof PageTooComplex)) throw e;
    // Not parsed: the addresses and the source as text are still checked, but the check counts as incomplete.
    return { text: html, links: extractUrls(html).map((url) => ({ url })), incomplete: true };
  }
  const links: LinkRef[] = [];
  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") ?? "").trim();
    if (/^https?:\/\//i.test(href)) links.push({ url: href, text: $(el).text().replace(/\s+/g, " ").trim().slice(0, 200) });
  });
  $("script,style,head").remove();
  // Paragraphs, cells and lines stand apart on screen, so they do in the text.
  $("br,p,div,li,tr,td,th,table,h1,h2,h3,h4,h5,h6,blockquote,section,article,header,footer").after("\n");
  return { text: $("body").text().replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim() || $.text().trim(), links };
}

function authResult(h: Map<string, string[]>, key: "spf" | "dkim" | "dmarc"): string | null {
  const all = [...(h.get("authentication-results") ?? []), ...(h.get("arc-authentication-results") ?? [])].join(" ");
  const m = all.match(new RegExp(`\\b${key}=(pass|fail|softfail|neutral|none|temperror|permerror|bestguesspass)`, "i"));
  if (m) return m[1].toLowerCase();
  if (key === "spf") return h.get("received-spf")?.[0]?.match(/^\s*(\w+)/)?.[1]?.toLowerCase() ?? null;
  return null;
}

/** Replace gateway-wrapped links (Safe Links, Proofpoint ...) by their real destination. */
function unwrapLinks(links: LinkRef[]): LinkRef[] {
  const seen = new Set<string>();
  return links
    .map((l) => ({ ...l, url: unwrapUrl(l.url).url }))
    .filter((l) => (seen.has(l.url) ? false : (seen.add(l.url), true)));
}

export function parseMessage(raw: string): ParsedMessage {
  const input = raw.replace(/\u0000/g, "").trim();
  const split = splitHeaders(input);

  if (split) {
    const h = split.headers;
    const { text, html } = mimeBody(h, split.body);
    const fromHtml = html ? htmlToText(html) : null;
    const body = (text || fromHtml?.text || split.body).trim();
    // Usually both say the same. Only what the HTML adds makes it a text of its own.
    const added = text && fromHtml ? beyond(fromHtml.text.slice(0, MAX_SCAN_CHARS), body) : "";
    const alternative = text && fromHtml && (added || fromHtml.text.length > MAX_SCAN_CHARS) ? fromHtml.text : "";
    const linkMap = new Map<string, LinkRef>();
    for (const l of fromHtml?.links ?? []) if (!linkMap.has(l.url)) linkMap.set(l.url, l);
    for (const u of [...extractUrls(body), ...extractUrls(alternative)]) if (!linkMap.has(u)) linkMap.set(u, { url: u });
    const links = unwrapLinks([...linkMap.values()]);
    return {
      kind: "email",
      hasHeaders: true,
      subject: h.get("subject") ? decodeEncodedWords(h.get("subject")![0]).trim() : null,
      from: parseAddress(h.get("from")?.[0]),
      replyTo: parseAddress(h.get("reply-to")?.[0]),
      returnPath: parseAddress(h.get("return-path")?.[0])?.domain ?? null,
      auth: { spf: authResult(h, "spf"), dkim: authResult(h, "dkim"), dmarc: authResult(h, "dmarc") },
      body: body.slice(0, MAX_SCAN_CHARS),
      ...(alternative ? { alternative: alternative.slice(0, MAX_SCAN_CHARS), beyond: added } : {}),
      links: links.slice(0, MAX_COLLECTED),
      ...(fromHtml?.incomplete || Math.max(body.length, alternative.length) > MAX_SCAN_CHARS || links.length > MAX_LINKS ? { incomplete: true } : {}),
    };
  }

  // Pasted HTML without headers
  if (before(input, /<a\s/gi, ">", /href=/i)) {
    const { text, links, incomplete } = htmlToText(input);
    const extra = extractUrls(text).filter((u) => !links.some((l) => l.url === u)).map((url) => ({ url }));
    return { ...emptyText(text, [...links, ...extra]), ...(incomplete ? { incomplete } : {}) };
  }

  // A plain email body often starts with "Von: ..." / "From: ..." lines copied from a mail client.
  const fromLine = input.match(/^(?:From|Von|Absender)\s*:\s*(.+)$/im)?.[1];
  const subjectLine = input.match(/^(?:Subject|Betreff)\s*:\s*(.+)$/im)?.[1];
  const res = emptyText(input, extractUrls(input).map((url) => ({ url })));
  if (fromLine) {
    res.kind = "email";
    res.from = parseAddress(fromLine);
  }
  if (subjectLine) res.subject = subjectLine.trim();
  return res;
}

function emptyText(body: string, found: LinkRef[]): ParsedMessage {
  const links = unwrapLinks(found);
  return {
    kind: "text",
    hasHeaders: false,
    subject: null,
    from: null,
    replyTo: null,
    returnPath: null,
    auth: { spf: null, dkim: null, dmarc: null },
    body: body.slice(0, MAX_SCAN_CHARS),
    links: links.slice(0, MAX_COLLECTED),
    ...(body.length > MAX_SCAN_CHARS || links.length > MAX_LINKS ? { incomplete: true } : {}),
  };
}
