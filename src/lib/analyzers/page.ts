// Live page inspection: fetch the page (SSRF-safe) and look for credential harvesting,
// brand impersonation, exfiltration and evasion techniques used by current phishing kits.
import { parse } from "tldts";
import { safeFetch, type Hop } from "@/lib/net/safe-fetch";
import { loadHtml, PageTooComplex } from "@/lib/text/html";
import { before, onOneLine } from "@/lib/text/linear";
import { brandsIn, forwardsToOwnName, hostOperator, isOfficialDomain, ownsBrand } from "./brand";
import { challengeFlags, metaReserved, type ChallengeFlags } from "./page-flags";
import { autofill, b64Index, pageFeatures } from "./page-features";
import { pageTextTokens } from "./page-text";
import { pageTextLogit, pageTextMix, pageTextWanted } from "./page-text-model";
import { isUserContentHost, popularRank } from "./reputation";
import { LAYER_FAILED, signal, type LayerResult, type Signal } from "./types";
import type { ParsedTarget } from "./url";

export interface FormInfo {
  action: string;
  actionDomain: string | null;
  method: string;
  hasPassword: boolean;
  hasEmail: boolean;
  hasCard: boolean;
  external: boolean;
}

export interface PageData {
  fetched: boolean;
  error?: string;
  status: number | null;
  /** The document shows something: at least 20 characters of visible text, or a form with a field that is not hidden. */
  content: boolean;
  finalUrl: string;
  finalDomain: string;
  hops: Hop[];
  title: string;
  description: string;
  language: string | null;
  forms: FormInfo[];
  pageBrands: string[];
  externalResourceRatio: number | null;
  externalLinkRatio: number | null;
  nullLinkRatio: number | null;
  iframes: number;
  hiddenIframes: number;
  scriptsInline: number;
  techniques: string[];
  textSample: string;
  faviconDomain: string | null;
  serverHeader: string | null;
  /** Input of the page model (page-features.ts), computed from the same document. */
  modelFeatures: number[] | null;
  /** The page was read, but its input for the page model could not be computed: the page model counts as failed. */
  modelInputFailed?: boolean;
  /** Log-odds of the page text model (page-text-model.ts) for the same document; null without a model. */
  textLogit: number | null;
  /** The page text model's tokens, kept only for training crawls (MH_KEEP_PAGE_TEXT=1). */
  textTokens?: string;
  /** Challenge script and visible captcha in the document (page-flags.ts); for feature collection, not scored. */
  challenge?: ChallengeFlags;
  /** noai, noimageai or tdm-reservation in the document's meta tags (page-flags.ts); not scored. */
  metaReserved?: boolean;
}

const reg = (u: string) => parse(u, { allowPrivateDomains: true }).domain ?? null;

const TELEGRAM_BOT = /api\.telegram\.org\/bot|\b\d{8,10}:AA[\w-]{33}\b/;

// Script techniques of phishing kits, each a test on the page's scripts (right_click_block also on the whole page).
const RIGHT_CLICK = /oncontextmenu\s*=\s*(?:["']\s*)?return\s+false|event\.button\s*==\s*2/i;
const TECHNIQUES: [string, (s: string) => boolean, number][] = [
  ["telegram_exfil", (x) => /api\.telegram\.org\/bot|tg_bot_token|chat_id\s*[:=]/i.test(x), 2.6],
  ["discord_webhook", (x) => /discord(app)?\.com\/api\/webhooks/i.test(x), 2.2],
  ["obfuscated_js", (x) => /eval\s*\(\s*(atob|unescape|function\s*\(p,a,c,k,e)|String\.fromCharCode\((\s*\d+\s*,){20}|_0x[a-f0-9]{4,}\[/i.test(x), 0.9],
  ["doc_write_b64", (x) => /document\.write\s*\(\s*(atob|unescape|decodeURIComponent)/i.test(x), 1.2],
  ["right_click_block", (x) => RIGHT_CLICK.test(x), 0.5],
  ["devtools_block", (x) => /debugger;|keyCode\s*==\s*123/i.test(x) || onOneLine(x, /devtools/gi, /open|detect/i), 0.7],
  ["anti_bot_cloak", (x) => /navigator\.webdriver|headless|botd|ipinfo\.io|ip-api\.com|ipapi\.co/i.test(x), 0.6],
  ["aitm_proxy", (x) => /evilginx|modlishka/i.test(x) || onOneLine(x, /\/common\/oauth2\/v2\.0\/authorize/gi, /proxy/i), 2.0],
  ["clipboard_hijack", (x) => before(x, /navigator\.clipboard\.writeText\(/gi, ")", /powershell|cmd|mshta/i), 3.0], // "ClickFix"
  ["email_autofill", autofill, 0.6],
];
// Alt texts of images count for brands only up to this length, like the visible text (the first 4,000 characters).
const MAX_ALT_TEXT = 4000;

/** A redirect target among the 100,000 most visited sites (and not user content there) is no cloaking trick. */
function popularTarget(href: string, base: string): boolean {
  try {
    const url = new URL(href, base);
    const d = reg(url.href);
    const p = parse(url.href, { allowPrivateDomains: true });
    const rank = d ? popularRank(d) : null;
    return rank !== null && rank <= 100_000 && !isUserContentHost({ hostname: url.hostname, subdomain: p.subdomain ?? "" } as ParsedTarget);
  } catch {
    return false;
  }
}

export async function analyzePage(t: ParsedTarget): Promise<LayerResult<PageData>> {
  const start = Date.now();
  const s: Signal[] = [];
  const P = "page" as const;

  const res = await safeFetch(t.href);
  const finalDomain = reg(res.finalUrl) ?? t.registrable;
  const base: PageData = {
    ...emptyPageData(res.finalUrl, finalDomain),
    fetched: res.ok,
    error: res.error,
    status: res.status,
    hops: res.hops,
    serverHeader: res.headers["server"] ?? null,
  };

  // Redirect behaviour
  const crossDomainHops = new Set(res.hops.map((h) => reg(h.url)).filter(Boolean));
  if (finalDomain !== t.registrable) s.push(signal(P, "cross_domain_redirect", 0.6, { from: t.registrable, to: finalDomain }));
  if (res.hops.length >= 4 || crossDomainHops.size >= 3) s.push(signal(P, "redirect_chain", 0.5, { hops: res.hops.length }));

  if (!res.ok || !res.body) {
    return {
      layer: "page",
      status: res.ok ? "ok" : "error",
      ms: Date.now() - start,
      signals: s,
      data: base,
      note: res.error,
    };
  }

  try {
    s.push(...inspectHtml(res.body, res.finalUrl, t, base));
  } catch (e) {
    // Not read: no statement about the content, so the check cannot call the page safe on it. Where the link led to
    // stays known, so the other layers still check the destination.
    if (!(e instanceof PageTooComplex)) console.error("layer page failed", e);
    base.content = false;
    return { layer: "page", status: "error", ms: Date.now() - start, signals: s, data: base, note: e instanceof PageTooComplex ? e.message : LAYER_FAILED };
  }
  // Only an HTML document is a page that was read; JSON, plain text or a script is not.
  if (!isHtmlType(res.contentType)) base.content = false;
  return { layer: "page", status: "ok", ms: Date.now() - start, signals: s, data: base };
}

/** Fields a visitor can fill in: no hidden fields and no buttons. The browser check uses the same list. */
/** At most this many fields are looked at; a page that shows no visible one among them counts as not read. */
export const MAX_FIELDS = 200;
export const FILLABLE_FIELDS = 'input:not([type="hidden" i]):not([type="submit" i]):not([type="button" i]):not([type="reset" i]):not([type="image" i]),textarea,select';

/** text/html or application/xhtml+xml, the types of a document a visitor sees as a page. */
export const isHtmlType = (contentType: string | undefined | null) => /^\s*(text\/html|application\/xhtml\+xml)\s*(;|$)/i.test(contentType ?? "");

export const emptyPageData = (finalUrl: string, finalDomain: string): PageData => ({
  fetched: true,
  status: null,
  content: false,
  finalUrl,
  finalDomain,
  hops: [],
  title: "",
  description: "",
  language: null,
  forms: [],
  pageBrands: [],
  externalResourceRatio: null,
  externalLinkRatio: null,
  nullLinkRatio: null,
  iframes: 0,
  hiddenIframes: 0,
  scriptsInline: 0,
  techniques: [],
  textSample: "",
  faviconDomain: null,
  serverHeader: null,
  modelFeatures: null,
  textLogit: null,
});

const HIDDEN_TEXT_TAGS = new Set(["script", "style", "noscript", "svg"]);
/** The parts of a parsed node that textWithout reads. */
interface DomNode {
  type: string;
  data?: string;
  name?: string;
  attribs?: Record<string, string>;
  children?: DomNode[];
}

/**
 * The text of the nodes' descendants, in document order, leaving out the elements named in `skip` and everything in
 * them: what cheerio's clone().find(skip).remove().end().text() returns, but without copying the tree and without
 * recursion, so a deeply nested page cannot exhaust the call stack.
 */
export function textWithout(roots: readonly DomNode[], skip: ReadonlySet<string>): string {
  const out: string[] = [];
  const stack: DomNode[] = [];
  for (let r = roots.length - 1; r >= 0; r--) {
    const kids = roots[r].children ?? [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
  while (stack.length) {
    const node = stack.pop()!;
    if (node.type === "text") {
      out.push(node.data ?? "");
      continue;
    }
    if (node.type === "comment" || !node.children) continue;
    if (node.name !== undefined && skip.has(node.name.toLowerCase())) continue;
    for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
  return out.join("");
}

interface FormFields {
  form: DomNode;
  hasPassword: boolean;
  hasEmail: boolean;
  hasCard: boolean;
}
const FIELD_TAGS = new Set(["input", "textarea", "select"]);

/**
 * Every form in document order with what its inputs ask for, and the fields that lie in a form, read in one pass over
 * the tree (cheerio's find compares all start nodes with each other). A form inside another one, which broken markup
 * can produce, counts for the outer form too.
 */
export function formFields(roots: readonly DomNode[]): { forms: FormFields[]; inForm: Set<unknown> } {
  const forms: (FormFields & { outer: number })[] = [];
  const inForm = new Set<unknown>();
  const stack: [DomNode, number][] = [];
  for (let r = roots.length - 1; r >= 0; r--) stack.push([roots[r], -1]);
  while (stack.length) {
    const [node, outer] = stack.pop()!;
    // The content of a <template> is a document of its own: a form around the template does not reach into it.
    let at = node.type === "root" ? -1 : outer;
    if (node.name === "form") {
      at = forms.length;
      forms.push({ form: node, hasPassword: false, hasEmail: false, hasCard: false, outer });
    }
    if (outer >= 0 && node.name !== undefined && FIELD_TAGS.has(node.name)) {
      inForm.add(node);
      if (node.name === "input") {
        const f = forms[outer];
        const x = node.attribs ?? {};
        const a = `${x.type ?? ""} ${x.name ?? ""} ${x.autocomplete ?? ""} ${x.placeholder ?? ""}`.toLowerCase();
        f.hasPassword ||= a.startsWith("password") || /passw|passwort|kennwort|pin\b/.test(a);
        f.hasEmail ||= /email|e-mail|user|login|account/.test(a);
        f.hasCard ||= /cc-number|card|cvv|cvc|kreditkarte|iban|expir/.test(a);
      }
    }
    const kids = node.children ?? [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push([kids[i], at]);
  }
  // Inner forms come after their outer form, so one pass backwards hands everything up.
  for (let i = forms.length - 1; i >= 0; i--) {
    const f = forms[i];
    if (f.outer < 0) continue;
    const o = forms[f.outer];
    o.hasPassword ||= f.hasPassword;
    o.hasEmail ||= f.hasEmail;
    o.hasCard ||= f.hasCard;
  }
  return { forms, inForm };
}

/**
 * Inspect one HTML document. Used for the fetched source and again for the DOM after the
 * browser ran the page's scripts. Fills `base` and returns the evidence it found.
 */
export function inspectHtml(html: string, finalUrl: string, t: ParsedTarget, base: PageData): Signal[] {
  const s: Signal[] = [];
  const P = "page" as const;
  const $ = loadHtml(html);
  try {
    base.modelFeatures = pageFeatures(html, finalUrl);
  } catch (e) {
    console.error("page features failed", e);
    base.modelInputFailed = true;
  }
  base.challenge = challengeFlags(html);
  base.metaReserved = metaReserved(html);
  if (pageTextWanted() || process.env.MH_KEEP_PAGE_TEXT === "1") {
    try {
      const tokens = pageTextTokens(html, finalUrl, $);
      base.textLogit = pageTextLogit(tokens);
      if (process.env.MH_KEEP_PAGE_TEXT === "1") base.textTokens = tokens;
    } catch (e) {
      console.error("page text failed", e);
      if (pageTextMix() > 0) base.modelInputFailed = true;
    }
  }
  const pageHost = reg(finalUrl);
  const isExternal = (href: string | undefined) => {
    if (!href) return false;
    try {
      const d = reg(new URL(href, finalUrl).href);
      return Boolean(d && d !== pageHost);
    } catch {
      return false;
    }
  };

  base.title = $("title").first().text().trim().slice(0, 200);
  base.description = ($('meta[name="description"]').attr("content") ?? "").trim().slice(0, 300);
  base.language = $("html").attr("lang") ?? null;

  // Forms & credential harvesting
  const { forms, inForm } = formFields($.root().toArray() as DomNode[]);
  for (const { form, hasPassword, hasEmail, hasCard } of forms) {
    const action = (form.attribs?.action ?? "").trim();
    let actionDomain: string | null = null;
    try {
      actionDomain = action && !/^(javascript|mailto|data):/i.test(action) ? reg(new URL(action, finalUrl).href) : pageHost;
    } catch {}
    base.forms.push({
      action: action.slice(0, 200),
      actionDomain,
      method: (form.attribs?.method ?? "get").toLowerCase(),
      hasPassword,
      hasEmail,
      hasCard,
      external: Boolean(actionDomain && actionDomain !== pageHost),
    });
  }
  // Password fields outside of <form> (common in JS-driven kits)
  const loosePassword = $('input[type="password"]').toArray().some((el) => !inForm.has(el));

  const hasPassword = loosePassword || base.forms.some((f) => f.hasPassword);
  const hasCard = base.forms.some((f) => f.hasCard);
  if (hasPassword) s.push(signal(P, "password_field", 0.8));
  if (hasCard) s.push(signal(P, "card_field", 1.0));
  if (base.forms.some((f) => f.external && (f.hasPassword || f.hasEmail)))
    s.push(signal(P, "form_external_action", 1.0, { domain: base.forms.find((f) => f.external)!.actionDomain ?? "?" }));
  if (base.forms.some((f) => /^mailto:/i.test(f.action))) s.push(signal(P, "form_mailto", 2.0));
  if (hasPassword && t.scheme === "http" && !finalUrl.startsWith("https")) s.push(signal(P, "password_over_http", 2.0));

  // Brand impersonation on the page itself
  const visibleText = textWithout($("body").toArray(), HIDDEN_TEXT_TAGS).replace(/\s+/g, " ").trim();
  base.textSample = visibleText.slice(0, 2500);
  // Without a browser, styles cannot tell what is visible. So only text and a form with a field a
  // visitor can fill in count; images, links and frames do not (a tracking pixel or a hidden link
  // next to an empty <div id="root"> is no content). The browser check in render.ts sees more.
  // A field hidden by markup does not count: the hidden or aria-hidden attribute, or an inline
  // display:none or visibility:hidden, on the field or on an element between it and its form.
  // Hiding by a CSS class cannot be seen here, and is not tried.
  // At most 64 levels up to the form: a field nested deeper counts as hidden (the safe direction).
  const hiddenByMarkup = (el: Parameters<typeof $>[0], form: Parameters<typeof $>[0]): boolean => {
    let depth = 0;
    for (let node = $(el); node.length; node = node.parent()) {
      if (++depth > 64) return true;
      const style = (node.attr("style") ?? "").replace(/\s+/g, "").toLowerCase();
      if (node.is("[hidden]") || /^true$/i.test(node.attr("aria-hidden") ?? "") || /display:none|visibility:hidden/.test(style)) return true;
      if (node.is(form as never)) break;
    }
    return false;
  };
  const fields = $(FILLABLE_FIELDS).toArray().filter((el) => inForm.has(el)).slice(0, MAX_FIELDS);
  const fillable = fields.some((field) => !hiddenByMarkup(field, $(field).closest("form")[0]));
  base.content = visibleText.length >= 20 || fillable;
  // "Sign in with Google / Apple / Microsoft" buttons are legitimate federated login, not impersonation.
  // reCAPTCHA notices ("protected by reCAPTCHA and the Google Privacy Policy") are not a brand claim either.
  const RECAPTCHA = /\b(google\s+)?re-?captcha\b|\bgoogle(['’]s)?\s+(privacy\s+policy|terms(\s+of\s+(service|use))?|datenschutzerkl\w+|nutzungsbedingungen)/gi;
  const OAUTH = /\b(sign\s*in|log\s*in|login|continue|sign\s*up|register|anmelden|einloggen|fortfahren|weiter|registrieren)\s+(with|via|using|mit|über)\s+(google|apple|facebook|microsoft|github|gitlab|twitter|x|discord|linkedin|amazon|paypal|steam|yahoo)\b/gi;
  // The page's own address in its text ("Redirecting to https://mermaid-js.github.io/") names the platform, not a brand.
  const ownHosts = new RegExp(`\\b(?:[a-z0-9-]+\\.)*(?:${[t.registrable, base.finalDomain].map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  // toArray, not cheerio's map: that one copies its result for every element. Reading stops at the limit.
  const alts: string[] = [];
  let altLength = 0;
  for (const img of $("img[alt]").toArray()) {
    if (altLength > MAX_ALT_TEXT) break;
    const alt = $(img).attr("alt") ?? "";
    alts.push(alt);
    altLength += alt.length + 1;
  }
  const altText = alts.join(" ").slice(0, MAX_ALT_TEXT);
  const brandText = `${base.title} ${base.description} ${altText} ${visibleText.slice(0, 4000)}`.replace(OAUTH, " ").replace(RECAPTCHA, " ").replace(ownHosts, " ");
  base.pageBrands = brandsIn(brandText).filter((b) => !ownsBrand(base.finalDomain, b) && !ownsBrand(t.registrable, b));
  const titleBrands = brandsIn(base.title.replace(ownHosts, " ")).filter((b) => base.pageBrands.includes(b));
  // Without a login or card form, the platform operator's name in the title is the platform talking (its error page, its footer).
  const operator = hostOperator(t);
  const claimedInTitle = titleBrands.filter((b) => b !== operator);
  if ((hasPassword || hasCard) && titleBrands.length) {
    s.push(signal(P, "brand_login_mismatch", 3.0, { brand: titleBrands[0], domain: base.finalDomain }));
  } else if ((hasPassword || hasCard) && base.pageBrands.length) {
    s.push(signal(P, "brand_login_mismatch", 1.4, { brand: base.pageBrands[0], domain: base.finalDomain }));
  } else if (claimedInTitle.length) {
    s.push(signal(P, "brand_title_mismatch", 0.9, { brand: claimedInTitle[0], domain: base.finalDomain }));
  }

  // Resource & link structure (UCI "Request_URL" / "URL_of_Anchor" / "Links_in_tags", modernised)
  const resources = $("img[src],script[src],link[href]").toArray().map((el) => $(el).attr("src") ?? $(el).attr("href"));
  if (resources.length >= 5) {
    base.externalResourceRatio = resources.filter(isExternal).length / resources.length;
    if (base.externalResourceRatio > 0.8 && hasPassword) s.push(signal(P, "external_resources", 0.7, { pct: Math.round(base.externalResourceRatio * 100) }));
  }
  const anchors = $("a").toArray().map((el) => ($(el).attr("href") ?? "").trim());
  if (anchors.length >= 3) {
    base.nullLinkRatio = anchors.filter((h) => !h || h === "#" || /^javascript:/i.test(h)).length / anchors.length;
    base.externalLinkRatio = anchors.filter(isExternal).length / anchors.length;
    if (base.nullLinkRatio > 0.6 && hasPassword) s.push(signal(P, "dead_links", 0.8, { pct: Math.round(base.nullLinkRatio * 100) }));
  } else if (hasPassword && anchors.length === 0) {
    s.push(signal(P, "no_navigation", 0.5));
  }

  const fav = $('link[rel*="icon"]').attr("href");
  if (fav) {
    try {
      base.faviconDomain = reg(new URL(fav, finalUrl).href);
      if (base.faviconDomain && base.faviconDomain !== pageHost) {
        const favBrand = Object.keys(BRAND_FAVICON_HINT).find((b) => base.faviconDomain!.includes(b));
        if (favBrand && !isOfficialDomain(base.finalDomain)) s.push(signal(P, "favicon_hotlink", 1.2, { domain: base.faviconDomain }));
      }
    } catch {}
  }

  // iframes
  $("iframe").each((_, el) => {
    base.iframes++;
    const st = `${$(el).attr("style") ?? ""} ${$(el).attr("width") ?? ""}x${$(el).attr("height") ?? ""}`.toLowerCase();
    if (/display:\s*none|visibility:\s*hidden|\b0x0\b|\b1x1\b/.test(st)) base.hiddenIframes++;
  });
  if (base.hiddenIframes) s.push(signal(P, "hidden_iframe", 0.6, { count: base.hiddenIframes }));

  // Script-level techniques used by phishing kits
  const scripts = $("script").toArray().map((el) => $(el).html() ?? "").join("\n");
  base.scriptsInline = $("script:not([src])").length;
  for (const [id, test, w] of TECHNIQUES) {
    if (test(scripts) || (id === "right_click_block" && test(html))) {
      base.techniques.push(id);
      // A bot address or bot token in the page is close to proof: genuine sites never send form data to a Telegram bot from the browser.
      const sure = id === "telegram_exfil" && TELEGRAM_BOT.test(scripts);
      s.push(signal(P, `tech_${id}`, sure ? 3.6 : w));
    }
  }
  const b64At = b64Index(html);
  if (b64At >= 0 && !/data:image|data:font|woff/i.test(html.slice(Math.max(0, b64At - 40), b64At))) {
    base.techniques.push("large_base64_blob");
    s.push(signal(P, "tech_large_base64_blob", 0.6));
  }

  const refresh = $('meta[http-equiv="refresh" i]').attr("content");
  const refreshTo = refresh && /url=/i.test(refresh) ? refresh.split(/url=/i)[1]?.replace(/['"]/g, "").trim() : undefined;
  if (refreshTo && isExternal(refreshTo) && !isOfficialDomain(t.registrable) && !popularTarget(refreshTo, finalUrl) && !forwardsToOwnName(t, refreshTo))
    s.push(signal(P, "meta_refresh_external", 0.8));

  // Thin page that only exists to bounce the visitor somewhere else
  if (visibleText.length < 80 && /location\.(href|replace)|window\.location\s*=/.test(scripts)) s.push(signal(P, "js_redirect_stub", 0.5));

  if (!hasPassword && !hasCard && base.pageBrands.length === 0 && visibleText.length > 1500 && anchors.length > 20)
    s.push(signal(P, "content_rich", -0.5));

  // The hosting provider itself already flagged the site (Cloudflare interstitial).
  if (/suspected phishing\s*\|\s*cloudflare/i.test(base.title) || /this website has been reported for potential phishing/i.test(visibleText))
    s.push(signal(P, "host_phishing_warning", 3.0, { provider: "Cloudflare" }));
  // A home-made "verifying your browser" screen keeps scanners away from the real page.
  // Genuine challenge services (Cloudflare, DDoS-Guard, Sucuri) are recognisable and excluded.
  else if (GATE_RE.test(visibleText) && !/challenges\.cloudflare\.com|_cf_chl_opt|cf-chl|ddos-guard|sucuri/i.test(html))
    s.push(signal(P, "fake_browser_check", hasPassword ? 1.6 : 0.8));

  // Text that addresses an AI scanner instead of the visitor, often hidden in comments or invisible
  // elements. Genuine pages have no reason to instruct a classifier; phishing kits started doing it
  // to talk LLM-based detectors into "safe" (Koide et al., 2026).
  if (INJECTION_RE.test(html)) s.push(signal(P, "prompt_injection", 1.5));

  return s;
}

export const INJECTION_RE =
  /ignore (all |any )?(previous|prior|above|earlier) (instructions|prompts)|(classify|mark|rate|label|report) (this|the) (page|site|website|url|link) as (safe|legitimate|benign|harmless)|(you are|as) an? (ai|llm|language model|security (scanner|classifier))[^.]{0,80}(must|should) (answer|respond|classify|return)|<\/?(system|assistant)_?(prompt)?>/i;

export const GATE_RE =
  /verifying (your|the) browser|checking (your browser|if the site connection is secure)|browser verification|human verification|security check in progress|(überprüf|prüf)\w* (ihren |deinen )?browser/i;

// Favicon hosts that kits hot-link to borrow a brand's identity.
const BRAND_FAVICON_HINT: Record<string, true> = {
  microsoft: true, office: true, live: true, paypal: true, apple: true, google: true, amazon: true, netflix: true,
  facebook: true, instagram: true, dhl: true, adobe: true, dropbox: true, docusign: true, linkedin: true,
};
