import { describe, expect, it } from "vitest";
import { analyzeMessageContent } from "@/lib/analyzers/message";
import { mostSuspicious } from "@/lib/scan-message";
import { parseMessage } from "@/lib/text/parse";

/** An email is read in all its parts, and of many links the most suspicious ones are checked. */
const head = "From: Shop <service@shop.example>\nTo: a@example.com\nSubject: Your account\nMIME-Version: 1.0\n";
const part = (type: string, body: string, encoding = "7bit") => `--b1\nContent-Type: ${type}; charset=utf-8\nContent-Transfer-Encoding: ${encoding}\n\n${body}\n`;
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

  it("keeps paragraphs, lines and cells apart", () => {
    expect(parseMessage(`${head}Content-Type: text/html\n\n<p>One</p><p>Two<br>Three</p><table><tr><td>Four</td><td>Five</td></tr></table>`).body.split(/\s+/)).toEqual(["One", "Two", "Three", "Four", "Five"]);
  });

  it("counts a rule once when both forms say the same", () => {
    const m = parseMessage(multipart("alternative", part("text/plain", FULL), part("text/html", `<p>${FULL}</p>`)));
    expect(analyzeMessageContent(m).signals.map((s) => s.id)).toEqual(["msg_storage_full"]);
    expect(m).not.toHaveProperty("incomplete");
  });

  it("takes the HTML as a text of its own only for what it adds", () => {
    const both = (html: string) => parseMessage(multipart("alternative", part("text/plain", `${QUIET}\nBring a chair!`), part("text/html", html)));
    expect(both(`<p>See you at the <b>garden club</b> on Monday.</p><p>Bring a chair!</p>`)).not.toHaveProperty("alternative");
    const more = both(`<p>${QUIET}</p><p>${FULL}</p>`);
    expect(more.alternative).toContain(QUIET);
    expect(more.beyond).toBe(FULL);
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

describe("many links", () => {
  const plain = Array.from({ length: 9 }, (_, i) => ({ url: `https://shop.example/page${i}` }));

  it("picks the most suspicious addresses, wherever they stand", () => {
    const odd = { url: "http://192.0.2.10/login" };
    expect(mostSuspicious([...plain, odd])[0]).toBe(odd);
    expect(mostSuspicious([...plain, odd])).toHaveLength(3);
    expect(mostSuspicious(plain)).toEqual(plain.slice(0, 3));
    expect(mostSuspicious(plain.slice(0, 2))).toEqual(plain.slice(0, 2));
  });

  it("a message with more than ten links is incomplete", () => {
    const text = (n: number) => Array.from({ length: n }, (_, i) => `https://shop.example/page${i}`).join(" ");
    expect(parseMessage(text(10))).not.toHaveProperty("incomplete");
    expect(parseMessage(text(11)).incomplete).toBe(true);
    expect(parseMessage(text(11)).links).toHaveLength(11);
  });

  it("rates a hundred addresses quickly", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ url: `https://a${i}.shop${i}.example/login/verify/${"x".repeat(1500)}` }));
    mostSuspicious(many.slice(0, 4));
    const t0 = performance.now();
    mostSuspicious(many);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(2000);
  });
});
