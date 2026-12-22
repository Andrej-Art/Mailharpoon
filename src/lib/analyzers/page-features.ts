// TypeScript twin of ml/page_features.py – keep both files in sync.
// The parity test in src/lib/__tests__/page-parity.test.ts fails if they drift apart.
// No HTML parser on purpose: the regular expressions below use only ASCII classes and no \s, so
// they match exactly like their Python counterparts (re.ASCII). Lengths count code points.
import { parse } from "tldts";
import { BRANDS } from "./lexical-features";

export const PAGE_FEATURE_NAMES = [
  "html_len_log",
  "text_len_log",
  "text_html_ratio",
  "title_len",
  "title_empty",
  "forms",
  "inputs",
  "hidden_inputs",
  "password_inputs",
  "email_inputs",
  "card_inputs",
  "otp_inputs",
  "phone_inputs",
  "form_external",
  "form_php",
  "form_blank_action",
  "form_mailto",
  "submit_buttons",
  "links",
  "link_null_ratio",
  "link_external_ratio",
  "link_internal_ratio",
  "link_external_domains_log",
  "resources",
  "resource_external_ratio",
  "scripts_external",
  "scripts_inline",
  "script_code_log",
  "script_external_domains",
  "stylesheets",
  "images",
  "iframes",
  "hidden_iframes",
  "meta_tags",
  "meta_description",
  "og_tags",
  "canonical",
  "hreflang",
  "manifest",
  "json_ld",
  "nav_tags",
  "headings",
  "paragraphs",
  "favicon",
  "favicon_external",
  "meta_refresh",
  "meta_refresh_external",
  "copyright",
  "sld_in_title",
  "sld_in_text_log",
  "brand_in_title_foreign",
  "brands_in_text_foreign",
  "login_words",
  "urgency_words",
  "site_words",
  "tech_exfil",
  "tech_obfuscation",
  "tech_anti_analysis",
  "tech_anti_bot",
  "tech_email_autofill",
  "base64_blob",
  "js_redirect",
  "js_redirect_stub",
] as const;

const WS = "[ \\t\\n\\r\\f]";
const re = (src: string, flags = "i") => new RegExp(src, flags);

// The reference expressions (mirrored literally in Python); pageFeatures runs the linear scanners below, which return
// the same matches.
const RE_COMMENT = /<!--[\s\S]*?-->/gi;
const RE_SCRIPT = re(`<script\\b([^>]*)>([\\s\\S]*?)</script${WS}*>`, "gi");
const RE_STYLE = re(`<style\\b[^>]*>[\\s\\S]*?</style${WS}*>`, "gi");
const RE_DROP = re(`<(noscript|svg|template|head)\\b[^>]*>[\\s\\S]*?</\\1${WS}*>`, "gi");
const RE_TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const RE_ANY_TAG = /<[^>]*>/gi;
const RE_ATTR = re(`([^ \\t\\n\\r\\f"'>/=]+)(?:${WS}*=${WS}*(?:"([^"]*)"|'([^']*)'|([^ \\t\\n\\r\\f>]+)))?`, "gi");
const RE_SPACES = re(`${WS}+`, "gi");
const RE_TITLE = re(`<title\\b[^>]*>([\\s\\S]*?)</title${WS}*>`, "i");
const RE_HOST = /^(?:https?:)?\/\/([^/?#\\]+)/i;
const RE_B64 = /[A-Za-z0-9+/=]{3000,}/i;

const EMAIL_HINT = /email|e-mail|user|login|account|mail/i;
const CARD_HINT = /cc-|card|cvv|cvc|kreditkarte|iban|expir|ccnum/i;
const OTP_HINT = /otp|one-time|onetime|smscode|sms-code|verification|tan\b/i;
const PHONE_HINT = /\btel\b|phone|mobile|handy|telefon/i;
const HIDDEN_STYLE = re(`display:${WS}*none|visibility:${WS}*hidden`);

const LOGIN_WORDS =
  /sign in|signin|log in|login|log on|password|passwort|kennwort|anmelden|einloggen|verify|verification|verifizier|bestätig|confirm your|your account|ihr konto|dein konto|unlock|entsperr/gi;
const URGENCY_WORDS =
  /suspend|gesperrt|locked|unusual activity|ungewöhnliche aktivität|update your|aktualisieren sie|within 24|innerhalb von 24|immediately|sofort|expired|abgelaufen|limited|eingeschränkt|security alert|sicherheitswarnung/gi;
const SITE_WORDS = /impressum|privacy|datenschutz|cookie|terms of|agb|kontakt|contact|about us|über uns|careers|karriere|blog|newsletter|faq/gi;

const TECH_EXFIL = re(`api\\.telegram\\.org/bot|tg_bot_token|chat_id${WS}*[:=]|discord(app)?\\.com/api/webhooks`);
const TECH_OBF = re(
  `eval${WS}*\\(${WS}*(atob|unescape|function${WS}*\\(p,a,c,k,e)|String\\.fromCharCode\\((${WS}*\\d+${WS}*,){20}|_0x[a-f0-9]{4,}\\[|document\\.write${WS}*\\(${WS}*(atob|unescape|decodeURIComponent)`,
);
const TECH_ANTI = re(`oncontextmenu${WS}*=${WS}*["']?${WS}*return${WS}+false|event\\.button${WS}*==${WS}*2|debugger;|keyCode${WS}*==${WS}*123`);
const TECH_BOT = /navigator\.webdriver|headless|botd|ipinfo\.io|ip-api\.com|ipapi\.co|api\.ipify/i;
const TECH_AUTOFILL = /[#?&](email|e|u|login)=[^&]*@|location\.hash.*atob/i;
const JS_REDIRECT = re(`location\\.(href|replace)|window\\.location${WS}*=`);

// --- linear scanners -------------------------------------------------------------------------------
// Each one returns exactly the matches of the regular expression named in its comment (global scan, left to right,
// no overlap), but stops where the expression could no longer match anywhere further on. A plain regular expression
// searches to the end of the input again from every start that fails (a tag without its end, a comment without
// "-->"), which grows with the square of the input. Mirrored in ml/page_features.py; the expressions above stay the
// reference, and a test compares both on random input.

const isWord = (c: number) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isLetter = (c: number) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isWs = (c: number) => c === 32 || c === 9 || c === 10 || c === 13 || c === 12;
/** s at i starts with word (lower-case ASCII), ASCII letters compared without case. */
function startsCI(s: string, i: number, word: string): boolean {
  if (i + word.length > s.length) return false;
  for (let k = 0; k < word.length; k++) {
    const c = s.charCodeAt(i + k);
    const w = word.charCodeAt(k);
    if (c !== w && !(isLetter(w) && (c | 32) === w && isLetter(c))) return false;
  }
  return true;
}

interface Span {
  start: number;
  end: number;
}

/** RE_COMMENT. */
function commentSpans(s: string): Span[] {
  const out: Span[] = [];
  for (let pos = 0; ; ) {
    const i = s.indexOf("<!--", pos);
    if (i < 0) break;
    const j = s.indexOf("-->", i + 4);
    if (j < 0) break; // no later comment can end either
    out.push({ start: i, end: j + 3 });
    pos = j + 3;
  }
  return out;
}

interface Block extends Span {
  name: string;
  attrs: string;
  body: string;
}

/** <NAME\b[^>]*>BODY</NAME WS*> for each name (RE_SCRIPT, RE_STYLE, RE_DROP, RE_TITLE); at most limit matches. */
function blockSpans(s: string, names: readonly string[], limit = Infinity): Block[] {
  const out: Block[] = [];
  // A start that fails for a name has no ">" after it or no end tag after that; no later start of that name can match.
  const dead = new Set<string>();
  for (let pos = 0; out.length < limit; ) {
    const i = s.indexOf("<", pos);
    if (i < 0 || dead.size === names.length) break;
    pos = i + 1;
    const name = names.find((n) => !dead.has(n) && startsCI(s, i + 1, n) && !isWord(s.charCodeAt(i + 1 + n.length)));
    if (!name) continue;
    const gt = s.indexOf(">", i + 1 + name.length);
    if (gt < 0) {
      dead.add(name);
      continue;
    }
    let close = -1;
    let end = -1;
    for (let p = s.indexOf("</", gt + 1); p >= 0; p = s.indexOf("</", p + 1)) {
      if (!startsCI(s, p + 2, name)) continue;
      let q = p + 2 + name.length;
      while (q < s.length && isWs(s.charCodeAt(q))) q++;
      if (s.charCodeAt(q) === 62) {
        close = p;
        end = q + 1;
        break;
      }
    }
    if (close < 0) {
      dead.add(name);
      continue;
    }
    out.push({ start: i, end, name: s.slice(i + 1, i + 1 + name.length), attrs: s.slice(i + 1 + name.length, gt), body: s.slice(gt + 1, close) });
    pos = end;
  }
  return out;
}

/** RE_ANY_TAG. */
function anyTagSpans(s: string): Span[] {
  const out: Span[] = [];
  for (let pos = 0; ; ) {
    const i = s.indexOf("<", pos);
    if (i < 0) break;
    const j = s.indexOf(">", i + 1);
    if (j < 0) break; // no later "<" has a ">" after it either
    out.push({ start: i, end: j + 1 });
    pos = j + 1;
  }
  return out;
}

/** RE_TAG: [closing, name, attributes] of each tag. */
function tags(s: string): [boolean, string, string][] {
  const out: [boolean, string, string][] = [];
  // ends[p]: where a tag's attribute part that starts at p ends (the index after its ">"), -1 if it never does. The
  // part is the same whatever tag it belongs to, so each position is walked once.
  const ends = new Int32Array(s.length + 1).fill(-2);
  const walk = (from: number): number => {
    const path: number[] = [];
    let p = from;
    let r: number;
    for (;;) {
      if (ends[p] !== -2) {
        r = ends[p];
        break;
      }
      path.push(p);
      if (p >= s.length) {
        r = -1;
        break;
      }
      const c = s.charCodeAt(p);
      if (c === 62) {
        r = p + 1;
        break;
      }
      if (c === 34 || c === 39) {
        const q = s.indexOf(c === 34 ? '"' : "'", p + 1);
        if (q < 0) {
          r = -1;
          break;
        }
        p = q + 1;
      } else p++;
    }
    for (const x of path) ends[x] = r;
    return r;
  };
  for (let pos = 0; ; ) {
    const i = s.indexOf("<", pos);
    if (i < 0) break;
    pos = i + 1;
    let k = i + 1;
    const closing = s.charCodeAt(k) === 47;
    if (closing) k++;
    if (!isLetter(s.charCodeAt(k))) continue;
    let e = k + 1;
    for (let c = s.charCodeAt(e); isLetter(c) || (c >= 48 && c <= 57) || c === 45; c = s.charCodeAt(++e));
    const end = walk(e);
    if (end < 0) continue;
    out.push([closing, s.slice(k, e), s.slice(e, end - 1)]);
    pos = end;
  }
  return out;
}

/** Replaces each span with one space. */
function blank(s: string, spans: Span[]): string {
  let out = "";
  let pos = 0;
  for (const m of spans) {
    out += s.slice(pos, m.start) + " ";
    pos = m.end;
  }
  return out + s.slice(pos);
}

/** RE_B64: the index of the first run of at least 3000 base64 characters, or -1. */
function b64Index(s: string): number {
  let run = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (isLetter(c) || (c >= 48 && c <= 57) || c === 43 || c === 47 || c === 61) {
      if (++run >= 3000) return i - 2999;
    } else run = 0;
  }
  return -1;
}

const AUTOFILL_KEY = /[#?&](?:email|e|u|login)=/gi;
const LOCATION_HASH = /location\.hash/gi;
const LINE_END = /[\n\r\u2028\u2029]/g; // where "." of a regular expression stops
/** TECH_AUTOFILL.test(s): a key followed by "@" before the next "&", or "location.hash" and later "atob" on one line. */
function autofill(s: string): boolean {
  let at = -2;
  let amp = -2;
  for (const m of s.matchAll(AUTOFILL_KEY)) {
    const j = m.index + m[0].length;
    if (at !== -1 && at < j) at = s.indexOf("@", j);
    if (at < 0) break; // no "@" further on
    if (amp !== -1 && amp < j) amp = s.indexOf("&", j);
    if (amp < 0 || at < amp) return true;
  }
  for (let pos = 0; ; ) {
    LOCATION_HASH.lastIndex = pos;
    const m = LOCATION_HASH.exec(s);
    if (!m) return false;
    LINE_END.lastIndex = m.index + m[0].length;
    const e = LINE_END.exec(s);
    const lineEnd = e ? e.index : s.length;
    if (/atob/i.test(s.slice(m.index + m[0].length, lineEnd))) return true;
    if (!e) return false;
    pos = lineEnd + 1;
  }
}

// Elements that hold no children, and elements whose end tag may be left out (the parser closes them on its own).
const VOID_OR_IMPLIED = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr", "keygen",
  "p", "li", "dt", "dd", "option", "optgroup", "tr", "td", "th", "thead", "tbody", "tfoot", "colgroup", "caption", "rb",
  "rt", "rtc", "rp", "html", "head", "body",
]);

/**
 * How deeply the markup nests (comments, scripts and styles left out), in time linear in the input: open tags minus
 * end tags, without void elements and elements whose end tag may be left out. An estimate for a limit before the page
 * is parsed (the HTML parser's work grows with the square of the depth); it stops counting above `stopAt`.
 */
export function nestingDepth(html: string, stopAt = Infinity): number {
  const noComments = blank(html, commentSpans(html));
  const noScripts = blank(noComments, blockSpans(noComments, ["script"]));
  const markup = blank(noScripts, blockSpans(noScripts, ["style"]));
  let depth = 0;
  let max = 0;
  for (const [closing, name, raw] of tags(markup)) {
    const n = name.toLowerCase();
    if (VOID_OR_IMPLIED.has(n)) continue;
    if (closing) depth = Math.max(0, depth - 1);
    else if (!raw.trimEnd().endsWith("/")) {
      depth++;
      if (depth > max && (max = depth) > stopAt) break;
    }
  }
  return max;
}

/** The scanners and their reference expressions, for the test that compares them. */
export const scanners = { commentSpans, blockSpans, anyTagSpans, tags, b64Index, autofill };
export const referenceExpressions = { RE_COMMENT, RE_SCRIPT, RE_STYLE, RE_DROP, RE_TAG, RE_ANY_TAG, RE_TITLE, RE_B64, TECH_AUTOFILL };

/** Length in code points, like Python's len. */
export function cpLen(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0xdc00 || c > 0xdfff) n++;
  }
  return n;
}

/** First n code points, like Python's s[:n]. */
function cpSlice(s: string, n: number): string {
  let count = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0xdc00 || c > 0xdfff) {
      if (count === n) return s.slice(0, i);
      count++;
    }
  }
  return s;
}

const trim = (s: string) => s.replace(/^[ \t\n\r\f]+|[ \t\n\r\f]+$/g, "");

export function registrableOf(host: string): string {
  let h = host.toLowerCase().replace(/^\.+|\.+$/g, "");
  if (h.includes("@")) h = h.slice(h.lastIndexOf("@") + 1);
  h = h.split(":")[0];
  const p = parse(h, { allowPrivateDomains: true });
  return p.domain && p.publicSuffix && p.domain !== p.publicSuffix ? p.domain : h;
}

function sldOf(host: string): string {
  const p = parse(host.toLowerCase().replace(/^\.+|\.+$/g, ""), { allowPrivateDomains: true });
  return p.domain && p.publicSuffix ? (p.domainWithoutSuffix ?? "") : "";
}

function hostOf(url: string): string | null {
  const m = RE_HOST.exec(trim(url));
  return m ? m[1].toLowerCase() : null;
}

function attrsOf(s: string): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  for (const m of s.matchAll(RE_ATTR)) {
    const name = m[1].toLowerCase();
    if (!(name in out)) out[name] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return out;
}

function brandsIn(text: string): string[] {
  const lower = text.toLowerCase();
  const tokens = new Set(lower.split(/[^a-z0-9]+/).filter(Boolean));
  return Object.keys(BRANDS).filter((brand) => {
    const compact = brand.replace(/-/g, "");
    return tokens.has(brand) || tokens.has(compact) || (compact.length >= 6 && lower.includes(compact));
  });
}

const log1p = (x: number) => Math.round(Math.log1p(x) * 1e6) / 1e6;
const ratio = (a: number, b: number) => (b ? Math.round((a / b) * 1e6) / 1e6 : -1);
const count = (re: RegExp, s: string) => (s.match(re) ?? []).length;
const get = (a: Record<string, string>, k: string, d = "") => (k in a ? a[k] : d);

export function pageFeatures(html: string, finalUrl: string): number[] {
  const pageHost = hostOf(finalUrl) ?? "";
  const pageDom = pageHost ? registrableOf(pageHost) : "";
  const sld = pageHost ? sldOf(pageHost) : "";

  /** 1 other site, 0 same site or relative, -1 not a link (empty, #, javascript:). */
  const external = (href: string): number => {
    const h = trim(href);
    if (!h || h.startsWith("#") || /^javascript:/i.test(h)) return -1;
    const host = hostOf(h);
    if (host === null) return 0;
    return registrableOf(host) === pageDom ? 0 : 1;
  };

  const noComments = blank(html, commentSpans(html));
  const scriptBlocks = blockSpans(noComments, ["script"]);
  const scripts = scriptBlocks.map((m) => [attrsOf(m.attrs), m.body] as const);
  const code = scripts
    .filter(([a]) => !("src" in a))
    .map(([, c]) => c)
    .join("\n");
  const noScripts = blank(noComments, scriptBlocks);
  const markup = blank(noScripts, blockSpans(noScripts, ["style"]));
  const tm = blockSpans(markup, ["title"], 1)[0];
  const title = tm ? trim(tm.body.replace(RE_SPACES, " ")) : "";
  const noDrop = blank(markup, blockSpans(markup, ["noscript", "svg", "template", "head"]));
  const text = trim(blank(noDrop, anyTagSpans(noDrop)).replace(RE_SPACES, " "));
  const textL = text.toLowerCase();

  let forms = 0, inputs = 0, hiddenInputs = 0, password = 0, email = 0, card = 0, otp = 0, phone = 0;
  let formExt = 0, formPhp = 0, formBlank = 0, formMailto = 0, submits = 0;
  let links = 0, linkNull = 0, linkExt = 0, linkInt = 0;
  const extDomains = new Set<string>();
  let resources = 0, resExt = 0, stylesheets = 0, images = 0, iframes = 0, hiddenIframes = 0;
  let meta = 0, metaDesc = 0, og = 0, canonical = 0, hreflang = 0, manifest = 0, nav = 0, headings = 0, paragraphs = 0;
  let favicon = 0, faviconExt = 0, refresh = 0, refreshExt = 0;

  for (const [closing, tagName, raw] of tags(markup)) {
    if (closing) continue;
    const name = tagName.toLowerCase();
    const a = raw ? attrsOf(raw) : {};
    if (name === "form") {
      forms++;
      const action = trim(get(a, "action"));
      if (/^mailto:/i.test(action)) formMailto++;
      else if (!action || action.startsWith("#") || /^javascript:/i.test(action)) formBlank++;
      else if (external(action) === 1) formExt++;
      if (/\.php\b/i.test(action)) formPhp++;
    } else if (name === "input") {
      const typ = trim(get(a, "type", "text")).toLowerCase();
      if (typ === "hidden") {
        hiddenInputs++;
        continue;
      }
      if (typ === "submit" || typ === "image") {
        submits++;
        continue;
      }
      if (["checkbox", "radio", "button", "reset", "file", "range", "color"].includes(typ)) continue;
      inputs++;
      const hint = ["name", "id", "autocomplete", "placeholder", "aria-label"].map((k) => get(a, k)).join(" ");
      if (typ === "password") password++;
      else if (typ === "email" || EMAIL_HINT.test(hint)) email++;
      if (CARD_HINT.test(hint)) card++;
      if (OTP_HINT.test(hint)) otp++;
      if (typ === "tel" || PHONE_HINT.test(hint)) phone++;
    } else if (name === "button") {
      if (trim(get(a, "type", "submit")).toLowerCase() === "submit") submits++;
    } else if (name === "a") {
      if (!("href" in a)) continue;
      links++;
      const e = external(a.href);
      if (e === -1) linkNull++;
      else if (e === 1) {
        linkExt++;
        extDomains.add(registrableOf(hostOf(trim(a.href)) ?? ""));
      } else linkInt++;
    } else if (name === "img" || name === "link") {
      const src = name === "img" ? a.src : a.href;
      if (name === "img") images++;
      const rel = get(a, "rel").toLowerCase();
      if (name === "link") {
        if (rel.includes("stylesheet")) stylesheets++;
        if (rel === "canonical") canonical = 1;
        if ("hreflang" in a) hreflang = 1;
        if (rel.includes("manifest")) manifest = 1;
        if (rel.includes("icon") && src) {
          favicon = 1;
          if (external(src) === 1) faviconExt = 1;
        }
      }
      if (src) {
        resources++;
        if (external(src) === 1) resExt++;
      }
    } else if (name === "iframe") {
      iframes++;
      const size = `${get(a, "width")}x${get(a, "height")}`;
      if (HIDDEN_STYLE.test(get(a, "style")) || ["0x0", "1x1", "0x1", "1x0"].includes(size)) hiddenIframes++;
    } else if (name === "meta") {
      meta++;
      const nm = get(a, "name").toLowerCase();
      const prop = get(a, "property").toLowerCase();
      if (nm === "description" && trim(get(a, "content"))) metaDesc = 1;
      if (prop.startsWith("og:")) og++;
      if (get(a, "http-equiv").toLowerCase() === "refresh") {
        refresh = 1;
        const r = re(`url${WS}*=${WS}*['"]?([^'"]+)`).exec(get(a, "content"));
        if (r && external(r[1]) === 1) refreshExt = 1;
      }
    } else if (name === "nav") nav++;
    else if (name === "h1" || name === "h2" || name === "h3") headings++;
    else if (name === "p") paragraphs++;
  }

  let scriptsExt = 0;
  let jsonLd = 0;
  const scriptDomains = new Set<string>();
  for (const [a] of scripts) {
    if ("src" in a) {
      resources++;
      if (external(a.src) === 1) {
        scriptsExt++;
        resExt++;
      }
      const h = hostOf(trim(a.src));
      if (h && registrableOf(h) !== pageDom) scriptDomains.add(registrableOf(h));
    }
    if (get(a, "type").toLowerCase() === "application/ld+json") jsonLd = 1;
  }
  const scriptsInline = scripts.filter(([a]) => !("src" in a) && get(a, "type").toLowerCase() !== "application/ld+json").length;

  const titleL = title.toLowerCase();
  const sldInTitle = sld.length >= 3 && (titleL.includes(sld) || titleL.replace(/ /g, "").includes(sld.replace(/-/g, ""))) ? 1 : 0;
  const sldInText = sld.length >= 3 ? textL.split(sld).length - 1 : 0;
  const owned = (b: string) => (BRANDS[b] ?? []).includes(pageDom);
  const titleBrands = brandsIn(title).filter((b) => !owned(b));
  const textBrands = brandsIn(cpSlice(text, 4000)).filter((b) => !owned(b));

  const b64 = b64Index(html);
  const b64Blob = b64 >= 0 && !/data:image|data:font|woff/i.test(html.slice(Math.max(0, b64 - 40), b64)) ? 1 : 0;
  const jsRedirect = JS_REDIRECT.test(code) ? 1 : 0;

  const htmlLen = cpLen(html);
  const textLen = cpLen(text);
  const f = [
    log1p(htmlLen),
    log1p(textLen),
    ratio(textLen, htmlLen),
    Math.min(cpLen(title), 200),
    title ? 0 : 1,
    forms,
    inputs,
    hiddenInputs,
    password,
    email,
    card,
    otp,
    phone,
    formExt,
    formPhp,
    formBlank,
    formMailto,
    submits,
    links,
    ratio(linkNull, links),
    ratio(linkExt, links),
    ratio(linkInt, links),
    log1p(extDomains.size),
    resources,
    ratio(resExt, resources),
    scriptsExt,
    scriptsInline,
    log1p(cpLen(code)),
    scriptDomains.size,
    stylesheets,
    images,
    iframes,
    hiddenIframes,
    meta,
    metaDesc,
    og,
    canonical,
    hreflang,
    manifest,
    jsonLd,
    nav,
    headings,
    paragraphs,
    favicon,
    faviconExt,
    refresh,
    refreshExt,
    text.includes("©") || textL.includes("&copy;") || textL.includes("copyright") ? 1 : 0,
    sldInTitle,
    log1p(sldInText),
    titleBrands.length ? 1 : 0,
    textBrands.length,
    count(LOGIN_WORDS, textL),
    count(URGENCY_WORDS, textL),
    count(SITE_WORDS, textL),
    TECH_EXFIL.test(code) ? 1 : 0,
    TECH_OBF.test(code) ? 1 : 0,
    TECH_ANTI.test(code) || TECH_ANTI.test(markup) ? 1 : 0,
    TECH_BOT.test(code) ? 1 : 0,
    autofill(code) ? 1 : 0,
    b64Blob,
    jsRedirect,
    jsRedirect && textLen < 80 ? 1 : 0,
  ];
  if (f.length !== PAGE_FEATURE_NAMES.length) throw new Error("page feature count");
  return f;
}
