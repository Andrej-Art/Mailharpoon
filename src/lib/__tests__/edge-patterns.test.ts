import * as cheerio from "cheerio";
import { describe, expect, it } from "vitest";
import { angleAddress, anyOf, before, either, isSpace, onOneLine, stripEdges, withoutHosts } from "@/lib/text/linear";
import { parseMessage } from "@/lib/text/parse";
import { emptyPageData, FILLABLE_FIELDS, formFields, inspectHtml } from "@/lib/analyzers/page";
import { pageFeatures } from "@/lib/analyzers/page-features";
import { parseTarget } from "@/lib/analyzers/url";

// Random text from the pieces the expressions care about, with a fixed seed so a failure can be replayed.
const PIECES = [" ", "\t", "\n", "\r", "\f", "\u00a0", "\u2028", ".", "..", "'", '"', "<", ">", ":", ",", "!", "…", "a", "b c", "x",
  "devtools", "open", "detect", "/common/oauth2/v2.0/authorize", "proxy", "navigator.clipboard.writeText(", "cmd", "powershell",
  ")", "(", "oncontextmenu", "=", "return", " false", "return false", "event.button==2", "#e=", "@", "&", "location.hash", "atob"];
function rng(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x80000000;
  };
}
const inputs = (n: number, seed: number) => {
  const r = rng(seed);
  return Array.from({ length: n }, () => Array.from({ length: Math.floor(r() * 30) }, () => PIECES[Math.floor(r() * PIECES.length)]).join(""));
};
const cases = inputs(4000, 13);

describe("edges stripped without a regular expression", () => {
  it("give what the expressions gave", () => {
    const ws = anyOf(" \t\n\r\f");
    const dot = anyOf(".");
    const open = either(anyOf("\"'<"), isSpace);
    const close = either(anyOf("\"'>"), isSpace);
    const quote = either(anyOf("\"'"), isSpace);
    for (const s of cases) {
      expect(stripEdges(s, ws, ws), s).toBe(s.replace(/^[ \t\n\r\f]+|[ \t\n\r\f]+$/g, ""));
      expect(stripEdges(s, dot, dot), s).toBe(s.replace(/^\.+|\.+$/g, ""));
      expect(stripEdges(s, open, close), s).toBe(s.replace(/^["'<\s]+|["'>\s]+$/g, ""));
      expect(stripEdges(s, quote, quote), s).toBe(s.replace(/^["'\s]+|["'\s]+$/g, ""));
      expect(stripEdges(s, null, anyOf(".,;:!?…")), s).toBe(s.replace(/[.,;:!?…]+$/, ""));
      expect(stripEdges(s, null, either(isSpace, anyOf(":"))), s).toBe(s.replace(/[\s:]+$/, ""));
    }
  });
});

describe("script techniques in linear time", () => {
  it("give what the expressions gave", () => {
    const oldAnti = /oncontextmenu\s*=\s*["']?\s*return\s+false|event\.button\s*==\s*2/i;
    const newAnti = /oncontextmenu\s*=\s*(?:["']\s*)?return\s+false|event\.button\s*==\s*2/i;
    const oldFeat = /oncontextmenu[ \t\n\r\f]*=[ \t\n\r\f]*["']?[ \t\n\r\f]*return[ \t\n\r\f]+false/i;
    const newFeat = /oncontextmenu[ \t\n\r\f]*=[ \t\n\r\f]*(?:["'][ \t\n\r\f]*)?return[ \t\n\r\f]+false/i;
    for (const s of cases) {
      expect(newAnti.test(s), s).toBe(oldAnti.test(s));
      expect(newFeat.test(s), s).toBe(oldFeat.test(s));
      expect(onOneLine(s, /devtools/gi, /open|detect/i), s).toBe(/devtools.*(open|detect)/i.test(s));
      expect(onOneLine(s, /\/common\/oauth2\/v2\.0\/authorize/gi, /proxy/i), s).toBe(/\/common\/oauth2\/v2\.0\/authorize.*proxy/i.test(s));
      expect(before(s, /navigator\.clipboard\.writeText\(/gi, ")", /powershell|cmd|mshta/i), s).toBe(/navigator\.clipboard\.writeText\([^)]*(powershell|cmd|mshta)/i.test(s));
    }
  });

  it("forms and their fields are read as cheerio's find reads them", () => {
    const r = rng(17);
    const parts = ["<form>", '<form action="/x">', "</form>", '<input type="password">', "<input type=PASSWORD>", '<input name="user">', '<input placeholder="Card number">',
      '<input autocomplete="cc-number">', '<input type="hidden" name="pin">', "<textarea></textarea>", "<select><option>o</select>", "<div>", "</div>", "<table>", "<tr>", "<td>",
      "</table>", "<svg>", "</svg>", "<template>", "</template>", "<p>x</p>"];
    let nested = 0;
    let templates = 0;
    for (let n = 0; n < 3000; n++) {
      const html = Array.from({ length: Math.floor(r() * 20) }, () => parts[Math.floor(r() * parts.length)]).join("");
      const $ = cheerio.load(html);
      // cheerio's find is not consistent for templates in templates and forms in templates (never shown to a visitor).
      const copy = cheerio.load(html); // html() of a template changes its tree
      const inTemplates = copy("template").toArray().map((x) => copy(x).html() ?? "");
      if (inTemplates.some((x) => /<(form|template)/.test(x))) continue;
      if (inTemplates.length) templates++;
      const got = formFields($.root().toArray() as never);
      const want = $("form").toArray().map((el) => {
        const attrs = $(el).find("input").toArray().map((i) => `${$(i).attr("type") ?? ""} ${$(i).attr("name") ?? ""} ${$(i).attr("autocomplete") ?? ""} ${$(i).attr("placeholder") ?? ""}`.toLowerCase());
        return [
          attrs.some((a) => a.startsWith("password") || /passw|passwort|kennwort|pin\b/.test(a)),
          attrs.some((a) => /email|e-mail|user|login|account/.test(a)),
          attrs.some((a) => /cc-number|card|cvv|cvc|kreditkarte|iban|expir/.test(a)),
        ];
      });
      expect(got.forms.map((f) => [f.hasPassword, f.hasEmail, f.hasCard]), html).toEqual(want);
      const pw = $('input[type="password"]').toArray();
      expect(pw.some((el) => !got.inForm.has(el)), html).toBe(pw.some((el) => $(el).closest("form").length === 0));
      const fields = $(FILLABLE_FIELDS).toArray().filter((el) => got.inForm.has(el));
      const old = new Set($("form").toArray().flatMap((f) => $(f).find(FILLABLE_FIELDS).toArray()));
      expect(fields.length === old.size && fields.every((el) => old.has(el)), html).toBe(true);
      if ($("form form").length) nested++;
    }
    expect(nested).toBeGreaterThan(20);
    expect(templates).toBeGreaterThan(100);
  });
});

describe("own host names in the text of a page", () => {
  it("are removed as the expression removed them", () => {
    const r = rng(37);
    const parts = ["shop.example", "SHOP.example", "a.b.example", "www", "paypal", ".", ".", "-", "_", " ", "x", "ü", "/", "1", "example", "shop"];
    const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join(" ");
    let changed = 0;
    for (let n = 0; n < 20_000; n++) {
      const s = Array.from({ length: Math.floor(r() * 12) }, () => parts[Math.floor(r() * parts.length)]).join("");
      const want = s.replace(/\b(?:[a-z0-9-]+\.)*(?:shop\.example|b\.example)\b/gi, " ");
      expect(words(withoutHosts(s, ["shop.example", "b.example"])), s).toBe(words(want));
      if (want !== s) changed++;
    }
    expect(changed).toBeGreaterThan(3_000);
    expect(withoutHosts("PayPal at a.shop.example", [""])).toBe("PayPal at a.shop.example");
  });

  it("a brand in an alt text counts after any number of other pictures", () => {
    const t = parseTarget("https://small-shop.example/");
    for (const filler of ['<img alt="a nice picture">'.repeat(191), `<img alt="${"nice picture ".repeat(200)}">`.repeat(300)]) {
      const page = emptyPageData(t.href, t.registrable);
      const ids = inspectHtml(`${filler}<img alt="PayPal"><form><input type="password"></form>`, t.href, t, page).map((x) => x.id);
      expect(page.pageBrands).toContain("paypal");
      expect(ids).toContain("brand_login_mismatch");
    }
  });
});

describe("senders and links of a message", () => {
  it("give what the expressions gave", () => {
    const r = rng(23);
    const parts = ["<", "<", ">", ">", " ", "\t", "\n", "@", "@", "a", "b.example", '"', "Bank", "<a ", "href=", "\u00a0", "<a@b.example", "<\ta@b", "a@b >"];
    let found = 0;
    for (let n = 0; n < 8000; n++) {
      const s = Array.from({ length: Math.floor(r() * 14) }, () => parts[Math.floor(r() * parts.length)]).join("");
      const m = s.match(/^(.*?)<\s*([^>\s]+@[^>\s]+)\s*>/);
      expect(angleAddress(s), JSON.stringify(s)).toEqual(m ? [m[1], m[2]] : null);
      expect(before(s, /<a\s/gi, ">", /href=/i), JSON.stringify(s)).toBe(/<a\s[^>]*href=/i.test(s));
      if (m) found++;
    }
    expect(found).toBeGreaterThan(300);
  });
});

describe("long input", () => {
  const N = 1_500_000;
  const fill = (unit: string) => unit.repeat(Math.ceil(N / unit.length)).slice(0, N);
  const t = parseTarget("https://small-shop.example/");
  const within = (ms: number, f: () => unknown) => {
    const start = Date.now();
    f();
    return Date.now() - start < ms;
  };

  it("edges and addresses stay under two seconds at 1.5 million characters", () => {
    expect(within(2000, () => stripEdges(`x${" ".repeat(N)}x`, anyOf(" "), anyOf(" ")))).toBe(true);
    expect(within(2000, () => expect(() => parseTarget(`x${" ".repeat(N)}x`)).toThrow())).toBe(true);
    expect(within(2000, () => pageFeatures(`<a href="x${" ".repeat(N)}x">a</a>`, `https://a${".".repeat(N)}b.example/`))).toBe(true);
  });

  it("page inspection takes a small multiple of the parser at 1.5 million characters", () => {
    const pages = [
      `<script>${fill("devtools ")}</script>`,
      `<script>${fill("navigator.clipboard.writeText(")}</script>`,
      `<script>${fill("/common/oauth2/v2.0/authorize ")}</script>`,
      `<script>${fill("location.hash ")}</script>`,
      `<script>${fill("oncontextmenu=    ")}</script>`,
      fill('<img alt="a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a">'),
      `<img alt="${fill("a.")}">`,
      `<img alt="${fill("small-shop.example.")}">`,
      fill('<input type="password">'),
      `<form>${fill('<input type="password">')}`,
      fill("<form><input></form>"),
      fill("<div></div>"),
      fill("<p>text "),
      fill("<a href=x>y</a>"),
      fill(`${"A".repeat(2999)} `),
    ];
    // Measured against parsing the same page on the same machine, so a slow or busy one does not matter. The multiple is
    // 2 to 8; with one search per element or per start it was 27 to 180, and grew with the page.
    for (const html of pages) {
      let start = performance.now();
      cheerio.load(html);
      const parse = performance.now() - start;
      start = performance.now();
      inspectHtml(html, t.href, t, emptyPageData(t.href, t.registrable));
      const all = performance.now() - start;
      expect(all / Math.max(parse, 50), `${html.slice(0, 30)}: ${Math.round(all)} ms, parser ${Math.round(parse)} ms`).toBeLessThan(20);
    }
  }, 60_000);

  it("messages stay under two seconds at 1.5 million characters", () => {
    for (const raw of [`From: ${fill("<a")}\nSubject: x\n\nhi`, fill("<a "), `https://x.example/${fill(".")}x`]) {
      expect(within(2000, () => parseMessage(raw)), raw.slice(0, 20)).toBe(true);
    }
  });
});
