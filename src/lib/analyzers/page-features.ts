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

  const noComments = html.replace(RE_COMMENT, " ");
  const scripts = [...noComments.matchAll(RE_SCRIPT)].map((m) => [attrsOf(m[1]), m[2]] as const);
  const code = scripts
    .filter(([a]) => !("src" in a))
    .map(([, c]) => c)
    .join("\n");
  const markup = noComments.replace(RE_SCRIPT, " ").replace(RE_STYLE, " ");
  const tm = RE_TITLE.exec(markup);
  const title = tm ? trim(tm[1].replace(RE_SPACES, " ")) : "";
  const text = trim(markup.replace(RE_DROP, " ").replace(RE_ANY_TAG, " ").replace(RE_SPACES, " "));
  const textL = text.toLowerCase();

  let forms = 0, inputs = 0, hiddenInputs = 0, password = 0, email = 0, card = 0, otp = 0, phone = 0;
  let formExt = 0, formPhp = 0, formBlank = 0, formMailto = 0, submits = 0;
  let links = 0, linkNull = 0, linkExt = 0, linkInt = 0;
  const extDomains = new Set<string>();
  let resources = 0, resExt = 0, stylesheets = 0, images = 0, iframes = 0, hiddenIframes = 0;
  let meta = 0, metaDesc = 0, og = 0, canonical = 0, hreflang = 0, manifest = 0, nav = 0, headings = 0, paragraphs = 0;
  let favicon = 0, faviconExt = 0, refresh = 0, refreshExt = 0;

  for (const m of markup.matchAll(RE_TAG)) {
    if (m[1] === "/") continue;
    const name = m[2].toLowerCase();
    const a = m[3] ? attrsOf(m[3]) : {};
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

  const b64 = RE_B64.exec(html);
  const b64Blob = b64 && !/data:image|data:font|woff/i.test(html.slice(Math.max(0, b64.index - 40), b64.index)) ? 1 : 0;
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
    TECH_AUTOFILL.test(code) ? 1 : 0,
    b64Blob,
    jsRedirect,
    jsRedirect && textLen < 80 ? 1 : 0,
  ];
  if (f.length !== PAGE_FEATURE_NAMES.length) throw new Error("page feature count");
  return f;
}
