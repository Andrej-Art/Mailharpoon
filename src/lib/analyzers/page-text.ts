// The page as a sequence of building blocks, for the page text model (ml/train_page_text.py).
// Idea from PhishLang (Roy & Nilizadeh, 2024): read the page's structure as text (title, headings,
// links, forms, fields, buttons, scripts) instead of hand-made features. This is our own
// representation and code. Differences on purpose:
//  - no URLs: links, forms, scripts and frames only say where they point relative to the page
//    (same site, other site, nowhere, mail), so the model cannot learn hostnames of one dataset
//    and the training rows carry no addresses;
//  - hidden elements are left out (hidden attribute, display:none, visibility:hidden), the
//    hardening PhishLang added against padded pages; hidden inputs stay, as a marker only;
//  - words in every language (Unicode letters), lower case, so German pages read as well as English.
// Output: space-separated tokens. Training and the scanner both use this one implementation
// (training runs it over the dataset's HTML), so the two cannot drift apart.
import type * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { parse } from "tldts";
import { loadHtml } from "@/lib/text/html";

/** Upper bound of tokens per page; phishing pages are short, long real pages lose only their tail. */
export const PAGE_TEXT_MAX_TOKENS = 2000;
const WORDS_PER_BLOCK = 40;
const SCRIPT_WORDS = 30;

const WORD = /[\p{L}\p{N}_]{2,30}/gu;
const words = (s: string | undefined, max = WORDS_PER_BLOCK) => (s ? (s.toLowerCase().match(WORD) ?? []).slice(0, max) : []);

const HIDDEN_STYLE = /display\s*:\s*none|visibility\s*:\s*hidden/i;
// Machine tokens without meaning for a reader: verification codes, trial tokens.
const NOISE_META = /verification|validate|origin-trial|csrf|token|nonce|^fb:|^al:|^apple-itunes/;

function registrable(url: string): string | null {
  try {
    const h = new URL(url).hostname;
    return parse(h, { allowPrivateDomains: true }).domain ?? h;
  } catch {
    return null;
  }
}

/** Where a link, form action or resource points, as one word. */
function relation(raw: string | undefined, base: string, site: string | null): string {
  const v = (raw ?? "").trim();
  if (!v || v === "#" || /^#/.test(v)) return "none";
  if (/^javascript:/i.test(v)) return "js";
  if (/^mailto:/i.test(v)) return "mail";
  if (/^tel:/i.test(v)) return "tel";
  if (/^data:/i.test(v)) return "data";
  try {
    const u = new URL(v, base);
    if (!/^https?:$/.test(u.protocol)) return "other";
    const d = registrable(u.href);
    const kind = d && site && d === site ? "self" : "ext";
    return /\.php(\?|$)/i.test(u.pathname + u.search) ? `${kind}_php` : kind;
  } catch {
    return "bad";
  }
}

const BLOCKS = "title,h1,h2,h3,h4,p,a,li,label,button,form,input,select,textarea,iframe,script,meta,img,footer";

/** Tokens of an HTML document, for the page text model. */
export function pageTextTokens(html: string, finalUrl: string, $?: cheerio.CheerioAPI): string {
  const doc = $ ?? loadHtml(html);
  const site = registrable(finalUrl);
  const out: string[] = [];
  const push = (...t: string[]) => {
    for (const x of t) if (x && out.length < PAGE_TEXT_MAX_TOKENS) out.push(x);
  };
  const hidden = (el: Element) => {
    for (let n: AnyNode | null = el; n && n.type === "tag"; n = n.parent) {
      const e = n as Element;
      if (e.attribs.hidden !== undefined || HIDDEN_STYLE.test(e.attribs.style ?? "")) return true;
    }
    return false;
  };
  doc(BLOCKS).each((_, node) => {
    if (out.length >= PAGE_TEXT_MAX_TOKENS) return false;
    const el = node as Element;
    const name = el.tagName.toLowerCase();
    const a = el.attribs;
    if (name === "input" && (a.type ?? "").toLowerCase() === "hidden") return void push("_input_hidden");
    if (name !== "meta" && name !== "script" && hidden(el)) return;
    const own = () => doc(el).text();
    switch (name) {
      case "a":
        return void push(`_a_${relation(a.href, finalUrl, site)}`, ...words(own(), 12));
      case "form":
        return void push(`_form_${relation(a.action, finalUrl, site)}`, `_form_${(a.method ?? "get").toLowerCase() === "post" ? "post" : "get"}`);
      case "input": {
        const type = (a.type ?? "text").toLowerCase().replace(/[^a-z-]/g, "").slice(0, 16) || "text";
        return void push(`_input_${type}`, ...words(`${a.name ?? ""} ${a.id ?? ""} ${a.placeholder ?? ""} ${a.autocomplete ?? ""} ${a["aria-label"] ?? ""}`, 12));
      }
      case "select":
      case "textarea":
        return void push(`_${name}`, ...words(`${a.name ?? ""} ${a.placeholder ?? ""}`, 8));
      case "iframe":
        return void push(`_iframe_${relation(a.src, finalUrl, site)}`);
      case "img":
        return void push("_img", ...words(a.alt, 8));
      case "meta": {
        const key = (a.name ?? a.property ?? a["http-equiv"] ?? "").toLowerCase();
        if (!key || NOISE_META.test(key)) return;
        if (key === "refresh") return void push("_meta_refresh", /url\s*=/i.test(a.content ?? "") ? "_meta_refresh_url" : "");
        // Addresses (og:url, og:image, …) would only teach the model hostnames.
        return void push(`_meta`, ...words(key, 3), ...(/^\s*(https?:|\/\/)/i.test(a.content ?? "") ? ["_meta_url"] : words(a.content, 15)));
      }
      case "script": {
        if (a.src) return void push(`_script_${relation(a.src, finalUrl, site)}`);
        const code = own();
        const marks = [/\batob\s*\(/.test(code) && "_js_atob", /\beval\s*\(/.test(code) && "_js_eval", /api\.telegram\.org|\/bot\d+:/i.test(code) && "_js_telegram",
          /document\.write\s*\(\s*(unescape|decodeURIComponent)/.test(code) && "_js_write_decoded"].filter(Boolean) as string[];
        return void push("_script", ...marks, ...words(code, SCRIPT_WORDS));
      }
      case "footer":
        return void push("_footer");
      default: {
        // Text blocks: only the element's own text, so nested blocks are not read twice.
        const text = doc(el).contents().filter((_, c) => c.type === "text").text();
        const w = words(text);
        if (name === "title" || w.length) push(`_${name}`, ...w);
      }
    }
  });
  return out.join(" ");
}
