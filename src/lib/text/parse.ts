// Turns a pasted message (raw email source, plain email body, SMS or chat text)
// into structured data: sender, auth results, readable body and every link it contains.
import type * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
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
  /** Not all of the message was read (HTML that could not be parsed, a part of another kind, more text than is kept, more links than MAX_LINKS); it is never "safe" then. */
  incomplete?: boolean;
  hasHeaders: boolean;
  subject: string | null;
  from: Address | null;
  replyTo: Address | null;
  /** The domains of all addresses an answer goes to, at most MAX_ANSWER_DOMAINS. */
  replyDomains: string[];
  /** An answer goes to an address that could not be read, or to too many. */
  replyUnread?: true;
  /** The name before such an address shows one at another domain. */
  replyAside?: true;
  returnPath: string | null;
  auth: { spf: string | null; dkim: string | null; dmarc: string | null };
  body: string;
  /** The HTML of an email as text, when `body` is its plain text. */
  alternative?: string;
  /** Only the sentences of `alternative` that `body` does not have. */
  beyond?: string;
  /** Every link of both forms and the addresses inside them, at most MAX_LINKS each. */
  links: LinkRef[];
}

/** More links than this make a message incomplete. Up to here every address is rated (scan-message.ts). */
const MAX_LINKS = 100;
// The part of a message that is kept and read. URL extraction scans no more than that either, which caps the regex work
// regardless of the 100 KB input limit. A longer message counts as incomplete.
const MAX_SCAN_CHARS = 20_000;

/** Bytes in the given character set as text; null when the set is unknown. */
function decodeBytes(bytes: Buffer, charset: string): string | null {
  try {
    return new TextDecoder(charset).decode(bytes).replace(/\0/g, "");
  } catch {
    return null;
  }
}

/** Base64 as mail programs read it: block by block, since padding can also stand between two blocks. */
function fromBase64(s: string): { bytes: Buffer; clean: boolean } {
  const data = s.replace(/\s+/g, "");
  const known = data.replace(/[^A-Za-z0-9+/=]+/g, "");
  return { bytes: Buffer.concat((known.match(/[^=]+/g) ?? []).map((block) => Buffer.from(block, "base64"))), clean: known === data };
}

const HEX = /=([0-9A-F]{2})/gi;
const quotedPrintable = (s: string) => Buffer.from(s.replace(HEX, (_m, h) => String.fromCharCode(parseInt(h, 16))), "latin1");

function decodeEncodedWords(s: string): string {
  return s.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_, charset: string, enc: string, data: string) => {
    const bytes = enc.toUpperCase() === "B" ? fromBase64(data).bytes : quotedPrintable(data.replace(/_/g, " "));
    return decodeBytes(bytes, charset.split("*")[0]) ?? data;
  });
}

/** Characters that are not shown: they part no word and change no address. */
const invisible = /\p{Cf}/gu;

/** A domain as programs look it up, for every address of an email: wide, encoded or accented letters, capitals, a dot at the end. Null when it is none. */
function cleanDomain(domain: string): string | null {
  try {
    return stripEdges(new URL(`https://${domain.replace(invisible, "")}`).hostname, null, anyOf(".")) || null;
  } catch {
    return null;
  }
}

export function parseAddress(raw: string | undefined): Address | null {
  if (!raw) return null;
  const v = decodeEncodedWords(raw).trim();
  const m = angleAddress(v) ?? v.match(/^()([^\s<>,;]+@[^\s<>,;]+)/)?.slice(1);
  if (!m) return null;
  const address = m[1].toLowerCase().replace(/^mailto:/, "");
  return { name: stripEdges(m[0], QUOTE_OR_SPACE, QUOTE_OR_SPACE), address, domain: cleanDomain(address.split("@")[1] ?? "") ?? address.split("@")[1] ?? "" };
}

interface Answers {
  /** The domains of all addresses. */
  domains: string[];
  /** An entry has no address that can be read, or there are too many to look at. */
  unread: boolean;
  /** A name shows an address at another domain than the one behind it. */
  aside: boolean;
}

/** More different domains than this are not looked at: each is compared with all known companies. */
const MAX_ANSWER_DOMAINS = 20;

/** The entries of an address header, parted at commas and semicolons. Not at those in a quoted name or a comment. `open`: one of these has no end. */
function addressEntries(header: string): { entries: { text: string; plain: string }[]; open: boolean } {
  const entries: { text: string; plain: string }[] = [];
  let text = "";
  let plain = ""; // without quoted names and comments
  let quoted = false;
  let comment = 0;
  for (let i = 0; i < header.length; i++) {
    const c = header[i];
    if (c === "\\" && (quoted || comment)) text += c + (header[++i] ?? "");
    else if (!quoted && !comment && (c === "," || c === ";")) {
      entries.push({ text, plain });
      text = plain = "";
    } else {
      if (c === '"' && !comment) quoted = !quoted;
      else if (c === "(" && !quoted) comment++;
      else if (!quoted && !comment) plain += c;
      else if (c === ")" && comment) comment--;
      text += c;
    }
  }
  return { entries: [...entries, { text, plain }], open: quoted || comment > 0 };
}

/** Several addresses in a line, in a group ("Team: a@example.com;") and in several headers are all read. */
function answerAddresses(headers: string[]): Answers {
  const domains = new Set<string>();
  let unread = false;
  let aside = false;
  const site = (domain: string) => parseDomain(domain, { allowPrivateDomains: true }).domain ?? domain;
  const domainsIn = (text: string) => [...text.matchAll(/@([^\s<>"'(),;:@[\]]+)/g)].map((m) => cleanDomain(m[1])).filter((x): x is string => x !== null && x.includes("."));
  for (const header of headers) {
    if (header.length > 2000 || domains.size > MAX_ANSWER_DOMAINS) {
      unread = true;
      continue;
    }
    const shown = decodeEncodedWords(header).replace(invisible, "");
    // An empty line, or a group without anybody in it ("undisclosed-recipients:;"): nobody is named.
    if (/^\s*(?:[^@<>,;:]*:\s*;\s*)?$/.test(shown)) continue;
    // The header is parted before it is decoded, since an encoded name may hold a comma.
    const parted = addressEntries(header.replace(invisible, ""));
    if (parted.open) unread = true;
    const entries = parted.entries.map((x) => ({
      text: decodeEncodedWords(x.text).replace(invisible, "").replace(/^[^@<"(]*:/, "").trim(),
      plain: decodeEncodedWords(x.plain).replace(invisible, "").replace(/^[^@<]*:/, "").trim(),
    }));
    if (!entries.some((x) => x.plain || x.text.includes("@"))) unread = true;
    entries.forEach(({ text, plain }, i) => {
      // An address that stands only in quotes or in a comment: programs differ in what they make of it.
      if (/[@＠﹫]/.test(text) && !/[@＠﹫]/.test(plain)) unread = true;
      if (!plain) return;
      const brackets = [...plain.matchAll(/<([^<>]*)>?/g)].map((m) => m[1]);
      const found = domainsIn(brackets.length ? brackets.join(" ") : plain);
      found.forEach((x) => domains.add(x));
      if (brackets.length && domainsIn(text).some((x) => !found.some((y) => site(x) === site(y)))) aside = true;
      // "Miller, Max, Dr. <max@example.com>": parts of a name that lacks its quotes.
      const next = entries.slice(i).find((x) => /[@<]/.test(x.plain));
      const partOfName = !/[@<]/.test(plain) && next?.plain.includes("<");
      if (!found.length && !partOfName) unread = true;
    });
  }
  if (domains.size > MAX_ANSWER_DOMAINS) unread = true;
  return { domains: [...domains].slice(0, MAX_ANSWER_DOMAINS), unread, aside };
}

/** "Header: value" lines, also those that go on in the next line, by lower-case name; and the lines that are no header. */
function readHeaders(block: string): { headers: Map<string, string[]>; others: string[] } {
  const headers = new Map<string, string[]>();
  const others: string[] = [];
  for (const line of block.replace(/\n[ \t]+/g, " ").split("\n")) {
    const m = line.match(/^([^\s:]+)[ \t]*:\s?(.*)$/);
    if (!m) {
      others.push(line);
      continue;
    }
    const name = m[1].toLowerCase();
    const known = headers.get(name);
    if (known) known.push(m[2]);
    else headers.set(name, [m[2]]);
  }
  return { headers, others };
}

// Programs that export mailboxes put such a line before each email.
const MBOX_LINE = /^>?From [^\n]*\n/;

/** Split the headers of an email from the body. */
function splitHeaders(raw: string): { headers: Map<string, string[]>; others: string[]; body: string } | null {
  const text = raw.replace(/\r\n/g, "\n").replace(MBOX_LINE, "");
  const end = text.search(/\n\s*\n/);
  if (end < 0) return null;
  if (!/^[^\s:]+[ \t]*:/.test(text)) return null;
  const { headers, others } = readHeaders(text.slice(0, end));
  const looksLikeMail = headers.has("from") && (headers.has("subject") || headers.has("received") || headers.has("date") || headers.has("to"));
  return looksLikeMail ? { headers, others, body: text.slice(end).trim() } : null;
}

/** What an email says: its plain text and its HTML. `incomplete`: a part could not be read. */
interface Parts {
  texts: string[];
  /** `file`: opens in a browser, not in the mail program. */
  htmls: { html: string; file: boolean }[];
  incomplete: boolean;
}

const MAX_DEPTH = 10;
/** Files that open in a browser, whatever type the email states. */
const MARKUP_NAME = /\.(?:x?html?|xht|shtml?|svg)$/i;
/** The usual names of text files, or a name without an ending ("Invoice No. 5"). */
const TEXT_NAME = /\.(?:txt|text|log|md|csv|tsv|ics|ifb|vcf|asc)$|^(?!.*\.[^.\s]+$)/i;
/** Signatures of signed emails: mail programs check them and show no content of theirs. */
const SIGNATURES = new Set(["application/pkcs7-signature", "application/x-pkcs7-signature", "application/pgp-signature"]);

/**
 * Reads one part of an email and the parts inside it into `out`. Every part is read, or it makes the message incomplete;
 * only pictures, which stand under almost every email, and digital signatures are passed over.
 */
function readPart(headers: Map<string, string[]>, body: string, out: Parts, depth = 0): void {
  const [ctype = "", ...moreTypes] = headers.get("content-type") ?? [];
  const [encoding = "", ...moreEncodings] = (headers.get("content-transfer-encoding") ?? []).map((x) => x.trim().toLowerCase());
  // Programs differ in which of two headers they follow.
  if (moreTypes.length || moreEncodings.length) out.incomplete = true;
  // Without a (valid) type a part is plain text.
  const type = ctype.match(/^\s*([\w.+-]+\/[\w.+-]+)/)?.[1].toLowerCase() ?? "text/plain";
  if (type.startsWith("multipart/")) {
    const boundary = (ctype.match(/boundary="([^"]+)"/i) ?? ctype.match(/boundary=([^\s;"]+)/i))?.[1].trim();
    const pieces = boundary && depth < MAX_DEPTH ? splitParts(body, boundary) : null;
    if (!pieces) {
      out.texts.push(body);
      out.incomplete = true;
      return;
    }
    for (const piece of pieces.parts) readPiece(piece, out, depth + 1);
    out.texts.push(...pieces.around);
    return;
  }

  const names = fileNames(`${ctype}; ${(headers.get("content-disposition") ?? []).join("; ")}`);
  const named = (ending: RegExp) => names.some((x) => ending.test(x));
  // A picture or a signature that is one: an SVG is a document, and a name such as "a.html" says something else. A picture
  // may have a name without an ending.
  const allNamed = (ending: RegExp) => names.every((x) => ending.test(x));
  if (SIGNATURES.has(type) && allNamed(/\.(?:p7s|asc|sig)$/i)) return;
  if (type.startsWith("image/") && !type.startsWith("image/svg") && allNamed(/^[^.]*$|\.(?:png|jpe?g|jfif|gif|webp|bmp|tiff?|ico|heic|heif|avif)$/i)) return;
  const isEmail = type === "message/rfc822" || type === "message/global";
  // AMP is a form of HTML that some programs show instead of the usual one.
  const isBody = type === "text/html" || type === "text/x-amp-html";
  const isHtml = !isEmail && (isBody || ["application/xhtml+xml", "image/svg+xml"].includes(type) || named(MARKUP_NAME));
  if (!type.startsWith("text/") && !type.startsWith("message/") && !isHtml) {
    out.incomplete = true; // PDF, office files, archives and anything unknown
    return;
  }
  // The type and the name both say what a program does with the file. If one of them says anything but text, HTML or an
  // email, the part is read, but not only read. XML has more ways to write a link or a script than are read here.
  const fits = isEmail
    ? allNamed(/\.eml$/i)
    : (isHtml ? /^(?:text\/|application\/octet-stream$)/ : /^(?:text|message)\//).test(type) &&
      // The content of an external body lies elsewhere.
      type !== "message/external-body" &&
      !/^text\/.*(?:xml|script)/.test(type) &&
      names.every((x) => TEXT_NAME.test(x) || (MARKUP_NAME.test(x) && !/\.(?:xhtml?|xht|svg)$/i.test(x)));
  if (!fits) out.incomplete = true;
  const content = decodeBody(body, encoding, ctype.match(/charset\s*=\s*"?([^\s;"]+)/i)?.[1]);
  if (content.incomplete) out.incomplete = true;
  // Calendar entries break their lines anywhere.
  if (type === "text/calendar") content.text = content.text.replace(/\r?\n[ \t]/g, "").replace(/\\n/gi, "\n");
  if (isEmail) readPiece(content.text, out, depth + 1);
  else if (!isHtml) out.texts.push(content.text);
  // The text of the email itself is HTML without a name. When in doubt it is a file.
  else out.htmls.push({ html: content.text, file: !isBody || names.length > 0 || /attachment/i.test((headers.get("content-disposition") ?? []).join()) });
}

// Text that was not taken apart but names an encoding holds something that was not decoded.
const ENCODED = /^[ \t]*content-transfer-encoding[ \t]*:[ \t]*(?:base64|quoted-printable)/im;

/** Lines among the headers that are none: they are read, but what they mean for the part is open. */
function readOthers(lines: string[], out: Parts): void {
  const text = lines.filter((x) => x.trim()).join("\n");
  if (!text) return;
  out.texts.push(text);
  out.incomplete = true;
}

/** Every file name that the headers of a part give, decoded: name="…", filename="…", filename*=utf-8''…, and in pieces (name*0=…). */
function fileNames(parameters: string): string[] {
  const names: string[] = [];
  let pieces = "";
  for (const m of parameters.matchAll(/(?:^|[;\s])(?:file)?name(\*\d+)?(\*)?\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;]*))/gi)) {
    // In quotes, a backslash stands before a character that would end the name.
    let value = m[3] !== undefined ? m[3].replace(/\\(.)/g, "$1") : (m[4] ?? "").trim();
    if (m[2]) {
      try {
        value = decodeURIComponent(value.replace(/^[^']*'[^']*'/, ""));
      } catch {
        // kept as it stands
      }
    }
    if (m[1]) pieces += value;
    // Without quotes, programs differ in whether a space ends the name.
    else names.push(...[value, ...(m[3] === undefined ? value.split(/\s+/).filter((x) => x.includes(".")) : [])].map(decodeEncodedWords));
  }
  // Programs that save a file drop control characters, and dots and spaces at the end of its name.
  return (pieces ? [...names, pieces] : names).map((x) => stripEdges(x.replace(/[\p{Cc}\p{Cf}]/gu, ""), null, either(anyOf("."), isSpace)));
}

/** A part as it stands between two delimiters, or a forwarded email: headers, an empty line, the content. */
function readPiece(piece: string, out: Parts, depth: number): void {
  const text = piece.replace(/\r\n/g, "\n");
  if (depth > MAX_DEPTH) {
    out.texts.push(text);
    out.incomplete = true;
    return;
  }
  // An empty line at once: no headers.
  const end = /^[ \t]*\n/.test(text) ? 0 : text.search(/\n[ \t]*\n/);
  const { headers, others } = readHeaders(end > 0 ? text.slice(0, end) : "");
  if (end < 0 || (end > 0 && !headers.size)) {
    out.texts.push(text); // not divided as it should be: read as it is
    if (ENCODED.test(text)) out.incomplete = true;
    return;
  }
  readOthers(others, out);
  const subject = headers.get("subject")?.join("\n");
  if (subject) out.texts.push(decodeEncodedWords(subject));
  readPart(headers, text.slice(end).trim(), out, depth);
}

// What many programs put before the first part, for readers that do not know parts.
const MIME_NOTE = /^\s*this is a multi-?part message in mime format\.?\s*$/i;

/** The parts between the delimiter lines, and what stands before the first and after the last one. */
function splitParts(body: string, boundary: string): { parts: string[]; around: string[] } | null {
  const parts: string[] = [];
  const around: string[] = [];
  let current: string[] = [];
  let state: "before" | "in" | "after" = "before";
  const close = () => (state === "in" ? parts : around).push(current.join("\n"));
  for (const line of body.split("\n")) {
    const mark = line.trimEnd();
    if (mark === `--${boundary}` || mark === `--${boundary}--`) {
      close();
      current = [];
      state = mark.length === boundary.length + 2 ? "in" : "after";
    } else current.push(line);
  }
  close();
  return parts.length ? { parts, around: around.filter((x) => !MIME_NOTE.test(x)) } : null;
}

function decodeBody(body: string, encoding: string, charset = "utf-8"): { text: string; incomplete: boolean } {
  let bytes: Buffer;
  let clean = true;
  if (encoding === "base64") ({ bytes, clean } = fromBase64(body));
  else if (encoding === "quoted-printable") bytes = quotedPrintable(body.replace(/=[ \t]*\n/g, ""));
  // The message was pasted as text, so these are characters already.
  else return { text: body, incomplete: !["", "7bit", "8bit", "binary"].includes(encoding) };
  const text = decodeBytes(bytes, charset);
  return text === null ? { text: bytes.toString("utf8"), incomplete: true } : { text, incomplete: !clean };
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
    if (out.size > MAX_LINKS) break; // one more than is kept shows that there are more
  }
  return [...out];
}

/** Data about an order or a booking in the email; it is not run. */
const isData = (type: string | undefined) => type?.trim().toLowerCase() === "application/ld+json";

/** The address of <meta http-equiv="refresh" content="0; url=…">, if it has one. */
const refreshTarget = (content: string) => content.match(/^[\s\d.]*[;,]?\s*(?:url\s*=\s*)?["']?([^"']*)/i)?.[1].trim() || undefined;

/**
 * The text and the links of an HTML document. What appears only when a script runs cannot be read, so a script makes the
 * document incomplete. Mail programs run none; in a `file`, which opens in a browser, attributes such as onclick do as well.
 */
function htmlToText(html: string, file: boolean): { text: string; links: LinkRef[]; incomplete?: boolean } {
  let $: cheerio.CheerioAPI;
  try {
    $ = loadHtml(html, { scripts: false });
  } catch (e) {
    if (!(e instanceof PageTooComplex)) throw e;
    // Not parsed: the addresses and the source as text are still checked, but the check counts as incomplete.
    return { text: html, links: extractUrls(html).map((url) => ({ url })), incomplete: true };
  }
  const links: LinkRef[] = [];
  let incomplete = false;
  const base = $("base[href]").first().attr("href");
  $("a[href],area[href],form[action],[formaction]").each((_, el) => {
    for (const name of ["href", "action", "formaction"]) {
      const value = $(el).attr(name);
      if (value === undefined) continue;
      const target = linkTarget(value, base);
      if (target === null) incomplete = true;
      else if (target) links.push({ url: target, text: $(el).is("a") ? $(el).text().replace(/\s+/g, " ").trim().slice(0, 200) : undefined });
    }
  });
  const add = (value: string | undefined) => {
    const target = value === undefined || /^\s*about:blank\s*$/i.test(value) ? "" : linkTarget(value, base);
    if (target === null) incomplete = true;
    else if (target) links.push({ url: target });
  };
  $("meta[http-equiv]").each((_, el) => {
    if ($(el).attr("http-equiv")!.trim().toLowerCase() === "refresh") add(refreshTarget($(el).attr("content") ?? ""));
  });
  $("iframe[src],frame[src],embed[src],object[data]").each((_, el) => add($(el).attr($(el).is("object") ? "data" : "src")));
  $("script").each((_, el) => {
    if (!isData($(el).attr("type"))) incomplete = true;
  });
  if ($("[srcdoc]").length) incomplete = true;
  // A browser that runs scripts skips <noscript> and reads what follows it differently. A drawing can change its links.
  if (file && $("noscript,set,animate").length) incomplete = true;
  if (file) $("*").each((_, el) => void (incomplete ||= Object.keys((el as Element).attribs ?? {}).some((x) => x.startsWith("on"))));
  return { text: readableText($).replace(/[^\S\n]+/g, " ").replace(/ ?\n[ \n]*/g, "\n").trim(), links, ...(incomplete ? { incomplete } : {}) };
}

/**
 * Where a link leads, read the way browsers read it ("https:\\\\host", a line break in the middle). "" for a target that is no
 * website (an anchor, an email address, a phone number, a part of the email); null when it is not known where it leads.
 */
function linkTarget(value: string, base: string | undefined): string | "" | null {
  const v = value.trim();
  // With a base, an empty target or an anchor leads there as well.
  if (!base && (!v || v.startsWith("#"))) return "";
  try {
    const from = base ? new URL(base.trim()) : undefined;
    // Without a base, "//host" is still a website.
    const url = new URL(!from && /^[\\/]{2}/.test(v) ? `https:${v}` : v, from);
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
    return ["mailto:", "tel:", "cid:"].includes(url.protocol) ? "" : null;
  } catch {
    return null;
  }
}

const NOT_TEXT = new Set(["script", "style", "head"]);
const BLOCKS = new Set("br,p,div,li,tr,td,th,table,h1,h2,h3,h4,h5,h6,blockquote,section,article,header,footer,hr,dt,dd,pre".split(","));

/** The text of a document. Paragraphs, cells and lines stand apart on screen, so they do in the text. */
function readableText($: cheerio.CheerioAPI): string {
  const out: string[] = [];
  // A stack of its own: a document may nest deeper than calls can. A string is a break that is due at that place.
  const stack: (AnyNode | string)[] = [$.root()[0]];
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (typeof node === "string") out.push(node);
    // A line break in the source is a space on screen.
    else if (node.type === "text") out.push(node.data.replace(/\s+/g, " "));
    else if ("children" in node && !(("name" in node) && NOT_TEXT.has(node.name))) {
      if ("name" in node && BLOCKS.has(node.name)) {
        out.push("\n");
        stack.push("\n");
      }
      // Words that stand in an attribute: the label of a button, the text for a picture.
      const label = "attribs" in node ? (node.name === "img" ? node.attribs.alt : node.name === "input" && node.attribs.type?.toLowerCase() !== "hidden" ? node.attribs.value || node.attribs.alt : "") : "";
      if (label) out.push(` ${label} `);
      for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
    }
  }
  return out.join("");
}

/**
 * What the headers say about a sender check. Whoever writes the email can write such headers too, so a "pass" here is only
 * what the text says and confirms nothing (analyzers/message.ts). A failure counts wherever it stands, also behind a "pass",
 * in another header or in the results of a forwarder (ARC).
 */
function authResult(h: Map<string, string[]>, key: "spf" | "dkim" | "dmarc"): string | null {
  const all = (name: string) => [...(h.get(name) ?? []).join("\n").matchAll(new RegExp(`\\b${key}\\s*=\\s*(pass|fail|softfail|neutral|none|temperror|permerror|bestguesspass)\\b`, "gi"))].map((m) => m[1].toLowerCase());
  const own = all("authentication-results");
  if (key === "spf") own.push(...(h.get("received-spf") ?? []).flatMap((x) => x.match(/^\s*(\w+)/)?.[1].toLowerCase() ?? []));
  const found = [...own, ...all("arc-authentication-results")];
  return ["fail", "softfail"].find((x) => found.includes(x)) ?? own[0] ?? null;
}

/** Replace gateway-wrapped links (Safe Links, Proofpoint ...) by their real destination. */
function unwrapLinks(links: LinkRef[]): LinkRef[] {
  const seen = new Set<string>();
  return links
    .map((l) => ({ ...l, url: unwrapUrl(l.url).url }))
    .filter((l) => (seen.has(l.url) ? false : (seen.add(l.url), true)));
}

/** Addresses that stand inside another one, as the target of a redirect or a tracking link, also URL-encoded. */
export function innerTargets(url: string, depth = 3): string[] {
  const found: string[] = [];
  try {
    const u = new URL(url);
    const plain = (s: string) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    };
    const inPath = [u.pathname, u.hash].map((x) => plain(x).match(/https?:\/\/[^\s"'<>]+/i)?.[0]);
    for (const value of [...[...u.searchParams.values()].map((x) => (/^https?%3a/i.test(x) ? plain(x) : x).trim()), ...inPath]) {
      if (value && /^https?:\/\/[^/]/i.test(value) && URL.canParse(value)) found.push(new URL(value).href);
    }
  } catch {
    return [];
  }
  return depth > 1 ? found.flatMap((x) => [x, ...innerTargets(x, depth - 1)]) : found;
}

/** The links and the addresses inside them. More inner addresses than are kept make the message incomplete. */
function withTargets(all: LinkRef[]): { links: LinkRef[]; incomplete?: true } {
  const links = all.slice(0, MAX_LINKS);
  const known = new Set(links.map((l) => l.url));
  const inner = [...new Set(links.flatMap((l) => innerTargets(l.url)))].filter((x) => !known.has(x));
  return { links: [...links, ...inner.slice(0, MAX_LINKS).map((url) => ({ url }))], ...(inner.length > MAX_LINKS ? { incomplete: true } : {}) };
}

/** A tag of any name: browsers keep unknown ones. No address in angle brackets. */
const HTML_TAG = /<(?:!doctype|[a-z][\w.-]*)(?=[\s/>])/i;

export function parseMessage(raw: string): ParsedMessage {
  const input = raw.replace(/\u0000/g, "").trim();
  const split = splitHeaders(input);

  if (split) {
    const h = split.headers;
    const parts: Parts = { texts: [], htmls: [], incomplete: false };
    readPart(h, split.body, parts);
    readOthers(split.others, parts);
    const text = parts.texts.filter((x) => x.trim()).join("\n\n");
    // Each by itself, so that an unclosed element in one does not swallow the next.
    const htmls = parts.htmls.filter((x) => x.html.trim()).map((x) => htmlToText(x.html, x.file));
    const htmlText = htmls.map((x) => x.text).filter(Boolean).join("\n\n");
    const body = (text || htmlText || split.body).trim();
    const alternative = text ? htmlText : "";
    const linkMap = new Map<string, LinkRef>();
    const reply = answerAddresses(h.get("reply-to") ?? []);
    for (const l of htmls.flatMap((x) => x.links)) if (!linkMap.has(l.url)) linkMap.set(l.url, l);
    for (const u of [...extractUrls(body), ...extractUrls(alternative)]) if (!linkMap.has(u)) linkMap.set(u, { url: u });
    const links = unwrapLinks([...linkMap.values()]);
    return {
      kind: "email",
      hasHeaders: true,
      subject: h.get("subject") ? decodeEncodedWords(h.get("subject")![0]).trim() : null,
      from: parseAddress(h.get("from")?.[0]),
      replyTo: parseAddress(h.get("reply-to")?.[0]),
      replyDomains: reply.domains,
      ...(reply.unread ? { replyUnread: true as const } : {}),
      ...(reply.aside ? { replyAside: true as const } : {}),
      returnPath: parseAddress(h.get("return-path")?.[0])?.domain ?? null,
      auth: { spf: authResult(h, "spf"), dkim: authResult(h, "dkim"), dmarc: authResult(h, "dmarc") },
      body: body.slice(0, MAX_SCAN_CHARS),
      ...(alternative ? { alternative: alternative.slice(0, MAX_SCAN_CHARS), beyond: beyond(alternative.slice(0, MAX_SCAN_CHARS), body) } : {}),
      ...withTargets(links),
      ...(parts.incomplete || htmls.some((x) => x.incomplete) || Math.max(body.length, alternative.length) > MAX_SCAN_CHARS || links.length > MAX_LINKS ? { incomplete: true } : {}),
    };
  }

  // Pasted HTML without headers
  if (before(input, /<a\s/gi, ">", /href=/i)) {
    const { text, links, incomplete } = htmlToText(input, true);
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
  if (!HTML_TAG.test(input)) return res;
  // HTML without a link: read as text and as HTML, since nothing says which of them the reader sees.
  const { text, links, incomplete } = htmlToText(input, true);
  const all = unwrapLinks([...links, ...[...extractUrls(input), ...extractUrls(text)].map((url) => ({ url }))]);
  return {
    ...res,
    alternative: text.slice(0, MAX_SCAN_CHARS),
    beyond: beyond(text.slice(0, MAX_SCAN_CHARS), input),
    ...withTargets(all),
    ...(res.incomplete || incomplete || all.length > MAX_LINKS ? { incomplete: true } : {}),
  };
}

function emptyText(body: string, found: LinkRef[]): ParsedMessage {
  const links = unwrapLinks(found);
  return {
    kind: "text",
    hasHeaders: false,
    subject: null,
    from: null,
    replyTo: null,
    replyDomains: [],
    returnPath: null,
    auth: { spf: null, dkim: null, dmarc: null },
    body: body.slice(0, MAX_SCAN_CHARS),
    ...withTargets(links),
    ...(body.length > MAX_SCAN_CHARS || links.length > MAX_LINKS || ENCODED.test(body) ? { incomplete: true } : {}),
  };
}
