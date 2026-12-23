import { describe, expect, it, vi } from "vitest";
import { analyzeMessageContent } from "@/lib/analyzers/message";
import { chooseLinks, runMessageScan } from "@/lib/scan-message";
import { innerTargets, parseMessage } from "@/lib/text/parse";

/** An email is read in all its parts, and of many links the most suspicious ones are checked. */
const head = "From: Shop <service@shop.example>\nTo: a@example.com\nSubject: Your account\nMIME-Version: 1.0\n";
const part = (type: string, body: string, encoding = "7bit") => `--b1\nContent-Type: ${type}; charset=utf-8\nContent-Transfer-Encoding: ${encoding}\n\n${body}\n`;
const raw = (headers: string, body: string | Buffer) => `--b1\n${headers}${headers ? "\n" : ""}\n${typeof body === "string" ? body : body.toString("base64")}\n`;
const multipart = (kind: string, ...parts: string[]) => `${head}Content-Type: multipart/${kind}; boundary="b1"\n\n${parts.join("")}--b1--`;
const rules = (raw: string) => analyzeMessageContent(parseMessage(raw)).data!.rules;
const QUIET = "See you at the garden club on Monday.";
const FULL = "Your mailbox is full.";

describe("the parts of an email", () => {
  it.each([
    ["the plain text", multipart("alternative", part("text/plain", FULL), part("text/html", `<p>${QUIET}</p>`))],
    ["the HTML", multipart("alternative", part("text/plain", QUIET), part("text/html", `<p>${FULL}</p>`))],
    ["the HTML in base64", multipart("alternative", part("text/plain", QUIET), part("text/html", Buffer.from(`<p>${FULL}</p>`).toString("base64"), "base64"))],
    ["a second text part", multipart("mixed", part("text/plain", QUIET), part("text/plain", FULL))],
    ["a second HTML part", multipart("mixed", part("text/html", `<p>${QUIET}</p>`), part("text/html", `<p>${FULL}</p>`))],
    ["a forwarded email", multipart("mixed", part("text/plain", QUIET), part("message/rfc822", `Subject: Fwd\nContent-Type: text/plain\n\n${FULL}`))],
    ["a nested part whose header goes on in the next line", multipart("mixed", `--b1\nContent-Type: multipart/alternative;\n boundary="b2"\n\n--b2\nContent-Type: text/plain\nContent-Transfer-Encoding: base64\n\n${Buffer.from(FULL).toString("base64")}\n--b2--\n`)],
  ])("reads %s", (_, raw) => {
    expect(rules(raw)).toEqual(["msg_storage_full"]);
  });

  const quiet = part("text/plain", QUIET);
  const html = `<p>${FULL}</p>`;
  const utf16 = (s: string) => Buffer.from(s, "utf16le");

  it.each([
    ["a part without headers", raw("", FULL)],
    ["a part without a type", raw("Content-Disposition: inline", FULL)],
    ["another character set", raw("Content-Type: text/plain; charset=utf-16le\nContent-Transfer-Encoding: base64", utf16(FULL))],
    ["another character set in HTML", raw("Content-Type: text/html; charset=UTF-16LE\nContent-Transfer-Encoding: base64", utf16(html))],
    ["other kinds of text", raw("Content-Type: text/enriched", FULL)],
    ["an HTML file", raw('Content-Type: application/octet-stream\nContent-Disposition: attachment; filename="a.html"\nContent-Transfer-Encoding: base64', Buffer.from(html))],
    ["a calendar entry", raw("Content-Type: text/calendar", "BEGIN:VCALENDAR\nSUMMARY:Your mail\n box is full.")],
    ["an HTML part after one that is not closed", `${raw("Content-Type: text/html", `<p>${QUIET}</p><!-- `)}${raw("Content-Type: text/html", html)}`],
    ["a part with an unusual header name", raw("X.Y: 1\nContent-Type: text/plain\nContent-Transfer-Encoding: base64", Buffer.from(FULL))],
    ["a space before the colon", raw("Content-Type : text/html\nContent-Transfer-Encoding : base64", Buffer.from(html))],
    ["base64 in two blocks", raw("Content-Type: text/plain\nContent-Transfer-Encoding: base64", `${Buffer.from("Hello.\n").toString("base64")}\n${Buffer.from(FULL).toString("base64")}`)],
    ["the subject of a forwarded email", raw("Content-Type: message/rfc822", `Subject: ${FULL}\nContent-Type: text/plain\n\n${QUIET}`)],
    ["a plain text attachment", raw("Content-Type: text/plain\nContent-Disposition: attachment; filename=a.txt", FULL)],
  ])("reads %s", (_, second) => {
    const m = multipart("mixed", quiet, second);
    expect(rules(m)).toEqual(["msg_storage_full"]);
    expect(parseMessage(m)).not.toHaveProperty("incomplete");
  });

  it.each([
    ["text/plain; name=a.html", false],
    ["text/plain; name=a.htm", false],
    ["text/plain\nContent-Disposition: attachment; filename=a.shtml", false],
    ["x\nContent-Disposition: attachment; filename=a.HTML", false],
    ["application/octet-stream; name=a.html", false],
    ["text/csv; name=a.html", false],
    ["text/xml; name=a.html", true],
    ["image/png; name=a.html", true],
    ["text/plain; name=a.xhtml", true],
    ["text/xml; name=a.xhtml", true],
    ["text/plain; name=a.svg", true],
    ["application/xhtml+xml", true],
    ["image/svg+xml; name=a.svg", true],
  ])("reads %s as an HTML file (incomplete: %s)", (type, incomplete) => {
    const read = (body: string) => parseMessage(multipart("mixed", quiet, raw(`Content-Type: ${type}`, body)));
    const m = read("<p>Your <b>mail</b>box is full.</p><a href='https&#58;//shop.example/a'>a</a>");
    expect(analyzeMessageContent(m).data!.rules).toEqual(["msg_storage_full"]);
    expect(m.links.map((l) => l.url)).toEqual(["https://shop.example/a"]);
    expect(m.incomplete ?? false).toBe(incomplete);
    expect(read("<script>x()</script>").incomplete).toBe(true);
  });

  it.each(["text/plain; name=a.txt", "text/plain; name=Invoice No. 5", 'text/plain; name="Invoice"', "text/csv; name=a.csv", "text/calendar; name=a.ics", "text/vcard; name=a.vcf", "text/html; name=a.txt", "message/delivery-status"])("reads %s as text", (type) => {
    const m = multipart("mixed", quiet, raw(`Content-Type: ${type}`, FULL));
    expect(rules(m)).toEqual(["msg_storage_full"]);
    expect(parseMessage(m)).not.toHaveProperty("incomplete");
  });

  it.each([
    ...["js", "jse", "hta", "vbs", "wsf", "bat", "cmd", "ps1", "exe", "scr", "lnk", "url", "jar", "xml", "mht", "eml", "pdf", "txt.js"].flatMap((x) => [`text/plain; name=a.${x}`, `text/html; name=a.${x}`]),
    "text/plain; name=a.txt\nContent-Disposition: attachment; filename=a.js",
    "text/javascript",
    "text/xml",
    "message/rfc822; name=a.html",
    "message/rfc822; name=a.js",
  ])("does not take %s for text", (type) => {
    expect(parseMessage(multipart("mixed", quiet, raw(`Content-Type: ${type}`, QUIET))).incomplete).toBe(true);
  });

  it("reads AMP as the HTML of the email", () => {
    const read = (html: string) => parseMessage(multipart("alternative", quiet, raw("Content-Type: text/x-amp-html", html)));
    const m = read('<p title="x">Your <b>mail</b>box is full.</p><a href="https&#58;//shop.example/a">a</a><p onclick="x()">a</p>');
    expect(analyzeMessageContent(m).data!.rules).toEqual(["msg_storage_full"]);
    expect(m.links.map((l) => l.url)).toEqual(["https://shop.example/a"]);
    expect(m).not.toHaveProperty("incomplete");
    expect(read("<script>x()</script>").incomplete).toBe(true);
  });

  it.each(['name="a.ht\u0001ml"', "filename*=utf-8''a.ht%0Aml", "filename*=utf-8''a.html%0D%0A", "filename*=utf-8''a.html%E2%80%8B", "name*=utf-8''a.h%09tml"])("finds the ending of a name with control characters: %s", (name) => {
    const m = parseMessage(multipart("mixed", quiet, raw(`Content-Type: text/plain; ${name}`, "<script>x()</script>")));
    expect(m.incomplete).toBe(true);
    expect(parseMessage(multipart("mixed", quiet, raw(`Content-Type: image/png; ${name}`, "x"))).incomplete).toBe(true);
  });

  it("a part whose content lies elsewhere makes the message incomplete", () => {
    expect(parseMessage(multipart("mixed", quiet, raw('Content-Type: message/external-body; access-type=URL; URL="https://shop.example/a"', "Content-Type: text/plain\n\n"))).incomplete).toBe(true);
  });

  it("reads a forwarded email with its usual name", () => {
    const m = multipart("mixed", quiet, raw('Content-Type: message/rfc822; name="Your account.eml"', `Subject: Hello\nContent-Type: text/plain\n\n${FULL}`));
    expect(rules(m)).toEqual(["msg_storage_full"]);
    expect(parseMessage(m)).not.toHaveProperty("incomplete");
  });

  it.each([
    ["a PDF", raw("Content-Type: application/pdf\nContent-Transfer-Encoding: base64", Buffer.from("x"))],
    ["a file without a real type", raw('Content-Type: application/octet-stream; name="a.bin"', "x")],
    ["an unknown kind", raw("Content-Type: font/woff", "x")],
    ["an unknown character set", raw("Content-Type: text/plain; charset=x-none\nContent-Transfer-Encoding: base64", Buffer.from("x"))],
    ["an unknown encoding", raw("Content-Type: text/plain\nContent-Transfer-Encoding: x-none", "x")],
    ["two types for one part", raw("Content-Type: text/plain\nContent-Type: image/png", "x")],
    ["a line that is no header", raw("Content-Type: text/plain\nno header", QUIET)],
    ["base64 with other characters", raw("Content-Type: text/plain\nContent-Transfer-Encoding: base64", "SGVs*bG8=")],
    ["an SVG", raw("Content-Type: image/svg+xml", "<svg/>")],
    ["a picture named like a document", raw('Content-Type: image/png; name="a.html"', "x")],
    ["a picture whose file is an SVG", raw('Content-Type: image/png\nContent-Disposition: attachment; filename="a.svg"', "x")],
    ...[
      'image/png; name=a.png\nContent-Disposition: attachment; filename="a.html"',
      "image/png; name=a.png\nContent-Disposition: attachment; filename*=utf-8''a%2Ehtml",
      'image/png; name=a.png\nContent-Disposition: attachment; filename*0="a.h"; filename*1="tml"',
      'image/png; name="=?utf-8?B?YS5odG1s?="',
      "image/png; name=a.html",
      'image/png; name="a.html. "',
      "image/png; name=Invoice.pdf",
      'image/png; name="a\\"b.html"',
      "image/png; name=a.png .pdf",
      "image/png; name=a.html .png",
      "image/png; name=a.png\nContent-Disposition: attachment; filename=a.pdf",
      "application/pgp-signature; name=Invoice.pdf",
      "application/pkcs7-signature; name=smime.p7s\nContent-Disposition: attachment; filename=a.zip",
      "application/pkcs7-signature; name=smime",
    ].map((x): [string, string] => [`a part whose name does not fit: ${x.replace("\n", " ")}`, raw(`Content-Type: ${x}`, "x")]),
    ["parts without a delimiter", raw("Content-Type: multipart/mixed", "x")],
  ])("%s makes the message incomplete", (_, second) => {
    expect(parseMessage(multipart("mixed", quiet, second)).incomplete).toBe(true);
  });

  it("reads the headers of the whole email the same way", () => {
    const base64 = `Content-Type: text/plain\nContent-Transfer-Encoding: base64\n\n${Buffer.from(FULL).toString("base64")}`;
    const read = (top: string) => {
      const m = parseMessage(top);
      return [analyzeMessageContent(m).data!.rules, m.incomplete ?? false];
    };
    expect(read(`From club Thu Jan  1 00:00:00 2026\n${head}${base64}`)).toEqual([["msg_storage_full"], false]);
    expect(read(`>From club Thu Jan  1 00:00:00 2026\n${head}${base64}`)).toEqual([["msg_storage_full"], false]);
    expect(read(`${head.replace("Subject:", "Subject :")}X.Y: 1\n${base64}`)).toEqual([["msg_storage_full"], false]);
    expect(read(`${head}no header\n${base64}`)).toEqual([["msg_storage_full"], true]);
    // A line among the headers is read as well, and so is encoded text that was not taken apart noticed.
    expect(read(`${head}${FULL}\n\n${QUIET}`)).toEqual([["msg_storage_full"], true]);
    expect(read(`Hello,\n${base64}`)[1]).toBe(true);
  });

  it.each(["application/pkcs7-signature", "application/x-pkcs7-signature", "application/pgp-signature"])("passes over the signature of a signed email: %s", (type) => {
    expect(parseMessage(multipart("signed", quiet, raw(`Content-Type: ${type}; name="smime.p7s"`, "x")))).not.toHaveProperty("incomplete");
    expect(parseMessage(multipart("signed", quiet, raw(`Content-Type: ${type}; name="a.html"`, "x"))).incomplete).toBe(true);
  });

  it("an encrypted email is incomplete", () => {
    expect(parseMessage(`${head}Content-Type: application/pkcs7-mime\nContent-Transfer-Encoding: base64\n\neA==`).incomplete).toBe(true);
  });

  it("reads labels, and a line break in the source as a space", () => {
    const text = (html: string) => parseMessage(`${head}Content-Type: text/html\n\n${html}`).body;
    expect(text('<form><input type="submit" value="Open mailbox"><input type="hidden" value="x"></form><img alt="Our garden" src="cid:a">')).toBe("Open mailbox  Our garden".replace("  ", " "));
    expect(rules(`${head}Content-Type: text/html\n\n<p>Your\nmailbox is\nfull.</p>`)).toEqual(["msg_storage_full"]);
  });

  it.each(["image/png; name=a.png", 'image/jpeg; name="Our garden.JPG"', "image/gif; name=image001", "image/png; name=our garden.png", 'image/png; name="a\\"b.png"', "image/png; name=a.png.", "application/pgp-signature; name=signature.asc", "application/pkcs7-signature"])("passes over %s", (type) => {
    expect(parseMessage(multipart("mixed", quiet, raw(`Content-Type: ${type}`, "x")))).not.toHaveProperty("incomplete");
  });

  it("reads a very long file name quickly", () => {
    const t0 = performance.now();
    parseMessage(multipart("mixed", quiet, raw(`Content-Type: image/png; name="${" .".repeat(45_000)}x"`, "x")));
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it("passes over pictures", () => {
    expect(parseMessage(multipart("related", quiet, raw("Content-Type: image/png\nContent-Transfer-Encoding: base64", Buffer.from("x"))))).not.toHaveProperty("incomplete");
  });

  it("reads what stands around the parts, and a boundary that starts like another", () => {
    const inner = `Content-Type: multipart/alternative; boundary="b1-2"\n\n--b1-2\nContent-Type: text/plain\n\n${FULL}\n--b1-2--`;
    expect(rules(multipart("mixed", quiet, `--b1\n${inner}\n`))).toEqual(["msg_storage_full"]);
    expect(rules(`${multipart("mixed", quiet)}\n${FULL}`)).toEqual(["msg_storage_full"]);
    expect(parseMessage(multipart("mixed", quiet).replace("--b1\n", "This is a multi-part message in MIME format.\n--b1\n")).body).toBe(QUIET);
  });

  it("does not follow parts inside parts without end", () => {
    let deep = `Content-Type: text/plain\n\n${FULL}`;
    for (let i = 0; i < 40; i++) deep = `Content-Type: message/rfc822\n\n${deep}`;
    expect(parseMessage(multipart("mixed", quiet, `--b1\n${deep}\n`)).incomplete).toBe(true);
  });

  it.each([["br", "a<br>".repeat(1000)], ["p", "<p>a</p>".repeat(1000)], ["table rows", `<table>${"<tr><td>a</td></tr>".repeat(500)}</table>`]])("reads HTML with many elements: %s", (_, body) => {
    expect(parseMessage(`${head}Content-Type: text/html\n\n${body}`)).not.toHaveProperty("incomplete");
  });

  it("reads large HTML", () => {
    const t0 = performance.now();
    const m = parseMessage(`${head}Content-Type: text/html\n\n<table>${"<tr><td>a</td><td>b</td></tr>".repeat(3000)}</table>${"<div>c</div>".repeat(1000)}`);
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(m).not.toHaveProperty("incomplete");
    expect(m.body.startsWith("a\nb\na\nb")).toBe(true);
  });

  it("keeps paragraphs, lines and cells apart", () => {
    expect(parseMessage(`${head}Content-Type: text/html\n\n<p>One</p><p>Two<br>Three</p><table><tr><td>Four</td><td>Five</td></tr></table>`).body.split(/\s+/)).toEqual(["One", "Two", "Three", "Four", "Five"]);
  });

  it("counts a rule once when both forms say the same", () => {
    const m = parseMessage(multipart("alternative", part("text/plain", FULL), part("text/html", `<p>${FULL}</p>`)));
    expect(analyzeMessageContent(m).signals.map((s) => s.id)).toEqual(["msg_storage_full"]);
    expect(m).not.toHaveProperty("incomplete");
  });

  it("knows what the HTML adds", () => {
    const both = (html: string) => parseMessage(multipart("alternative", part("text/plain", `${QUIET}\nBring a chair!`), part("text/html", html)));
    expect(both("<p>See you at the <b>garden club</b> on Monday.</p><p>Bring a chair!</p>").beyond).toBe("");
    expect(both(`<p>${QUIET}</p><p>${FULL}</p>`).beyond).toBe(FULL);
  });

  it("the same long text in both forms is not too long", () => {
    const long = `${QUIET} `.repeat(400);
    const twice = (html: string) => parseMessage(multipart("alternative", part("text/plain", long), part("text/html", `<p>${html}</p>`)));
    expect(twice(long)).not.toHaveProperty("incomplete");
    expect(twice(long.repeat(2)).incomplete).toBe(true);
  });

  it("does not combine words of one form with words of the other", () => {
    expect(rules(multipart("alternative", part("text/plain", "Your mailbox"), part("text/html", "<p>is full.</p>")))).toEqual([]);
  });

  it("collects the links of both forms", () => {
    const m = parseMessage(multipart("alternative", part("text/plain", "https://shop.example/a"), part("text/html", '<a href="https://shop.example/b">b</a> https://shop.example/c')));
    expect(m.links.map((l) => l.url).sort()).toEqual(["https://shop.example/a", "https://shop.example/b", "https://shop.example/c"]);
  });
});

describe("where links lead", () => {
  const links = (html: string) => {
    const m = parseMessage(`${head}Content-Type: text/html\n\n${html}`);
    return [m.links.map((l) => l.url), m.incomplete ?? false];
  };

  it.each([
    ["https:\\\\shop.example\\a", "https://shop.example/a"],
    ["https:shop.example/a", "https://shop.example/a"],
    ["ht\ntps://shop.example/a", "https://shop.example/a"],
    ["//shop.example/a", "https://shop.example/a"],
  ])("reads %j as browsers do", (href, url) => {
    expect(links(`<a href="${href}">a</a>`)).toEqual([[url], false]);
  });

  it("reads relative targets with a base, forms and buttons", () => {
    expect(links('<base href="https://shop.example/x/"><a href="a">a</a>')).toEqual([["https://shop.example/x/a"], false]);
    expect(links('<form action="https://shop.example/send"><button formaction="https://shop.example/other">b</button></form>')).toEqual([["https://shop.example/send", "https://shop.example/other"], false]);
  });

  it.each(["#", "#x", ""])("an anchor leads to the base if there is one: %j", (href) => {
    const url = `https://shop.example/login${href}`;
    expect(links(`<base href="https://shop.example/login"><a href="${href}">a</a>`)).toEqual([[url], false]);
    expect(links(`<a href="${href}">a</a>`)).toEqual([[], false]);
  });

  it("is incomplete when it is not known where a link leads", () => {
    for (const href of ["a.html", "data:text/html,x", "ftp://shop.example/"]) expect(links(`<a href="${href}">a</a>`), href).toEqual([[], true]);
    for (const href of ["#top", "", "mailto:a@example.com", "tel:+490000", "cid:a"]) expect(links(`<a href="${href}">a</a>`), href).toEqual([[], false]);
  });

  it("collects the address inside another one", () => {
    const inner = "https://roses.example/a?b=1";
    const encoded = encodeURIComponent(inner);
    expect(innerTargets(`https://shop.example/go?to=${encoded}`)).toEqual([inner]);
    expect(innerTargets(`https://shop.example/go?to=${encodeURIComponent(encoded)}`)).toEqual([inner]);
    expect(innerTargets(`https://shop.example/go/${encoded}`)).toEqual([inner]);
    expect(innerTargets(`https://shop.example/go?to=${encodeURIComponent(`https://tulips.example/?u=${encoded}`)}`)).toEqual([`https://tulips.example/?u=${encoded}`, inner]);
    expect(innerTargets("https://shop.example/a?b=1&c=http")).toEqual([]);
    expect(links(`<a href="https://shop.example/go?to=${encoded}">a</a>`)).toEqual([[`https://shop.example/go?to=${encoded}`, inner], false]);
  });
});

describe("HTML that does something", () => {
  const body = (html: string) => parseMessage(multipart("mixed", part("text/plain", QUIET), raw("Content-Type: text/html", `<p>${QUIET}</p>${html}`)));
  const file = (headers: string, html: string) => parseMessage(multipart("mixed", part("text/plain", QUIET), raw(headers, `<p>${QUIET}</p>${html}`)));
  const NAMED = 'Content-Type: text/html; name="a.html"';

  it.each([
    ["a script", "<script>document.write(atob('eA=='))</script>"],
    ["a script in a drawing", "<svg><script>x()</script></svg>"],
    ["a script of another type", '<script type="application/ld+json; x">{}</script>'],
    ["a document in an attribute", '<iframe srcdoc="x"></iframe>'],
  ])("%s makes the message incomplete", (_, html) => {
    expect(body(html).incomplete).toBe(true);
    expect(file(NAMED, html).incomplete).toBe(true);
  });

  it("data about an order does not", () => {
    for (const type of ["application/ld+json", " Application/LD+JSON "]) {
      const html = `<script type="${type}">{"@type":"Order"}</script>`;
      expect(body(html)).not.toHaveProperty("incomplete");
      expect(file(NAMED, html)).not.toHaveProperty("incomplete");
    }
  });

  it("an attribute that runs something counts in a file, not in the email itself", () => {
    const html = '<p onclick="x()">a</p>';
    expect(body(html)).not.toHaveProperty("incomplete");
    for (const headers of [NAMED, "Content-Type: text/html\nContent-Disposition: attachment", "Content-Type: application/octet-stream; name=a.html", 'Content-Type: text/html\nContent-Disposition: inline; filename="a.html"']) {
      expect(file(headers, html).incomplete, headers).toBe(true);
      expect(file(headers, ""), headers).not.toHaveProperty("incomplete");
    }
  });

  it("collects where the document goes by itself", () => {
    const urls = (html: string) => [body(html).links.map((l) => l.url), body(html).incomplete ?? false];
    const url = "https://shop.example/a";
    for (const content of [`0; url=${url}`, `0;URL='${url}'`, `5 , ${url}`, `0;${url}`]) expect(urls(`<meta http-equiv="Refresh" content="${content}">`), content).toEqual([[url], false]);
    for (const html of [`<iframe src="${url}"></iframe>`, `<object data="${url}"></object>`, `<embed src="${url}">`]) expect(urls(html), html).toEqual([[url], false]);
    expect(parseMessage(`${head}Content-Type: text/html\n\n<html><frameset><frame src="${url}"></frameset></html>`).links.map((l) => l.url)).toEqual([url]);
    expect(urls('<base href="https://shop.example/"><iframe src="a"></iframe>')).toEqual([[url], false]);
    expect(urls('<iframe src="a"></iframe>')).toEqual([[], true]);
    expect(urls('<iframe src="about:blank"></iframe><meta http-equiv="refresh" content="30">')).toEqual([[], false]);
  });

  it("reads what stands in <noscript>, which mail programs show", async () => {
    const { checkMessage } = await import("@/lib/mcp/check");
    const inner = `<p>${FULL}</p><a href="https://shop.example/a">Open</a>`;
    const mail = (html: string) => `${head}Content-Type: text/html\n\n${html}`;
    for (const html of [`<noscript>${inner}</noscript>`, `<html><head><noscript>${inner}</noscript></head></html>`, `<p>Hello</p><noscript>${inner}</noscript>`]) {
      const m = parseMessage(mail(html));
      expect(m.links.map((l) => l.url), html).toEqual(["https://shop.example/a"]);
      expect(m, html).not.toHaveProperty("incomplete");
      const [a, b] = await Promise.all([html, html.replace(/<\/?noscript>/g, "")].map((x) => analyzeMessageContent(parseMessage(mail(x)))));
      expect(a.signals, html).toEqual(b.signals);
    }
    const strong = "<p>Your computer is infected with a virus, call us now: 0800 123 4567. Your account is locked.</p>";
    for (const html of [strong, `<noscript>${strong}</noscript>`]) expect((await checkMessage({ text: mail(html), locale: "en", ai: false })).decision).toBe("deny");
  });

  it("a file in which a browser may read something else is incomplete", () => {
    for (const html of ["<noscript>a</noscript>", '<svg><a><set attributeName="href" to="https://shop.example/"></set></a></svg>']) {
      expect(file(NAMED, html).incomplete, html).toBe(true);
      expect(body(html), html).not.toHaveProperty("incomplete");
    }
  });

  it("reads pasted HTML without a link as HTML as well", () => {
    for (const html of ["<!doctype html><script>x()</script>", "<html><script>x()</script></html>", "<body onload='x()'>", "<script>x()</script>", "<div><script>x()</script></div>", "<table onclick=x()></table>", `${QUIET}\n<script src=a.js></script>`, "<iframe srcdoc=x>", "<svg/onload=x()>", "<pre onclick=x()>a</pre>", "<x-y onclick=x()>a</x-y>", "<xyz\nonclick=x()>a"])
      expect(parseMessage(html).incomplete, html).toBe(true);
    const m = parseMessage(`<div>Your <b>mail</b>box is full.</div><form action="https://shop.example/a"></form>`);
    expect(analyzeMessageContent(m).data!.rules).toEqual(["msg_storage_full"]);
    expect(m.links.map((l) => l.url)).toEqual(["https://shop.example/a"]);
    expect(m).not.toHaveProperty("incomplete");
  });

  it("text with angle brackets stays text", () => {
    const text = "From: Shop <service@shop.example>\nHello <name>, 3 <b> 2, see <https://shop.example/a>";
    expect(parseMessage(text)).toMatchObject({ body: text, from: { address: "service@shop.example" }, links: [{ url: "https://shop.example/a" }] });
    expect(parseMessage(text)).not.toHaveProperty("incomplete");
  });

  it("pasted HTML with a script is never called safe", async () => {
    const { checkMessage } = await import("@/lib/mcp/check");
    expect(await checkMessage({ text: `<div>${QUIET}</div><script>x()</script>`, locale: "en", ai: false })).toMatchObject({ decision: "ask", complete: false });
  });

  it("a message with such a file is never called safe", async () => {
    const { checkMessage } = await import("@/lib/mcp/check");
    const text = multipart("mixed", part("text/plain", QUIET), raw(NAMED, "<script>document.write(atob('eA=='))</script>"));
    expect(await checkMessage({ text, locale: "en", ai: false })).toMatchObject({ decision: "ask", complete: false });
  });
});

describe("many links", () => {
  const url = (u: string) => ({ url: u });
  const known = Array.from({ length: 40 }, (_, i) => url(`https://www.google.com/page${i}`));
  const site = (i: number) => url(`https://${["", "roses", "tulips", "daisies"][i]}.example/`);
  const odd = (i: number) => url(`http://192.0.2.${i}/login`);

  it("checks one link per website first, the most suspicious ones, wherever they stand", () => {
    const { chosen, unchecked } = chooseLinks([...known, site(1), site(2), site(3), odd(1)]);
    expect(chosen).toHaveLength(3);
    expect(chosen[0]).toEqual(odd(1));
    expect(chosen.some((l) => l.url.includes("google"))).toBe(false);
    expect(unchecked).toBe(false);
    // Three links of one website do not hide the others.
    const same = ["a", "b", "c"].map((p) => url(`http://192.0.2.7/login/${p}`));
    expect(chooseLinks([...same, site(1), site(2)]).chosen.map((l) => new URL(l.url).hostname).sort()).toEqual(["192.0.2.7", site(1), site(2)].map((x) => (typeof x === "string" ? x : new URL(x.url).hostname)));
  });

  it("fills up with further links when there are fewer websites", () => {
    expect(chooseLinks(known)).toEqual({ chosen: known.slice(0, 3), unchecked: false });
    expect(chooseLinks(known.slice(0, 2))).toEqual({ chosen: known.slice(0, 2), unchecked: false });
  });

  it("says when a suspicious link is left out", async () => {
    expect(chooseLinks([odd(1), odd(2), odd(3), odd(4)]).unchecked).toBe(true);
    expect(chooseLinks([odd(1), odd(2), odd(3), ...known]).unchecked).toBe(false);
  });

  it("a message with more than a hundred links is incomplete", () => {
    const text = (n: number) => Array.from({ length: n }, (_, i) => `https://shop.example/${i}`).join(" ");
    expect(parseMessage(text(100))).not.toHaveProperty("incomplete");
    expect(parseMessage(text(101)).incomplete).toBe(true);
    expect(parseMessage(text(101)).links).toHaveLength(100);
  });

  it("rates a hundred long addresses in half a second", () => {
    const many = Array.from({ length: 100 }, (_, i) => url(`https://a${i}.shop${i}.example/login/verify/${"x-".repeat(1000)}`));
    chooseLinks(many.slice(0, 4)); // loads the models
    const t0 = performance.now();
    chooseLinks(many);
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it("the scan of such a message is incomplete", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("no network in this test");
    });
    const scan = async (links: { url: string }[]) => {
      const r = await runMessageScan(links.map((l) => l.url).join(" "), { locale: "en", ai: false, intel: false }, () => {});
      return [r.message!.incomplete ?? false, r.links!.length, r.linksRated ?? 0];
    };
    expect(await scan([odd(1), odd(2), odd(3), odd(4)])).toEqual([true, 3, 1]);
    expect(await scan([odd(1), odd(2)])).toEqual([false, 2, 0]);
    vi.unstubAllGlobals();
  }, 30_000);
});
