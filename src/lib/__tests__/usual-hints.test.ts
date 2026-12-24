import { describe, expect, it } from "vitest";
import { fuse } from "@/lib/analyzers/fusion";
import { analyzeMessageContent, analyzeSender } from "@/lib/analyzers/message";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { parseMessage } from "@/lib/text/parse";

/** Hints that are usual in newsletters do not make a message "dangerous" by themselves. */
const SUPPORT = "Reply-To: <help@support.example.org>\n";
const HEADERS = `Return-Path: <a@mailings.example.net>\n${SUPPORT}`;
const TEXT = "Dear customer, only today, within 24 hours: test text. https://shop.example/";
const layer = (name: "links" | "ai" | "wording", id: string, weight: number): LayerResult => ({ layer: name, status: "ok", ms: 0, signals: [signal(name, id, weight)] });
const UNKNOWN = layer("links", "link_unknown", 0);

function rate(text: string, { headers = HEADERS, from = "Shop <service@shop.example>", more = [UNKNOWN] }: { headers?: string; from?: string; more?: LayerResult[] } = {}) {
  const m = parseMessage(`${headers}From: ${from}\nTo: b@example.com\nSubject: News\n\n${text}`);
  const content = analyzeMessageContent(m);
  return fuse([content, analyzeSender(m, content.data!.claimedBrands)!, ...more]);
}

describe("hints that are usual in newsletters", () => {
  it("make a message suspicious at most, with their weights unchanged", () => {
    const f = rate(TEXT);
    expect(f).toMatchObject({ verdict: "suspicious", score: 69 });
    expect(f.logit).toBeGreaterThan(1);
    expect(f.topSignals.map((x) => [x.id, x.weight])).toEqual(expect.arrayContaining([["sender_reply_to_mismatch", 1.4], ["sender_return_path_mismatch", 0.4], ["msg_generic_greeting", 0.5], ["msg_urgency", 0.7]]));
  });

  it("still make it suspicious", () => {
    expect(rate("Test text https://shop.example/").verdict).toBe("suspicious");
  });

  it("nor does the wording model make it dangerous", () => {
    expect(rate("Test text https://shop.example/", { more: [UNKNOWN, layer("wording", "wording_model", 2)] }).verdict).toBe("suspicious");
  });

  it("nor does an AI model that is not sure", () => {
    expect(rate("Dear customer, test text. https://shop.example/", { more: [UNKNOWN, layer("ai", "ai_suspicious", 0.99)] }).verdict).toBe("suspicious");
  });

  it("never lower the verdict that a message has without them", () => {
    const text = `${TEXT} Call us now: 0800 123 4567`;
    for (const headers of ["", SUPPORT, HEADERS]) expect(rate(text, { headers }).verdict, headers).toBe("dangerous");
    const wording = layer("wording", "wording_model", 2);
    for (const headers of ["", HEADERS]) expect(rate(TEXT, { headers, more: [UNKNOWN, wording] }).verdict, headers).toBe("dangerous");
  });

  it.each([
    ...["outlook.de", "hotmail.de", "live.de", "yahoo.de", "aol.de", "gmx.at", "gmx.com", "mail.com", "tutanota.com", "tuta.com", "zohomail.eu", "GMAIL.com", "gmail.com.", "paypa1.com", "service.paypa1.com"].map((x) => `Reply-To: <help@${x}>`),
    "Reply-To: <help@support.example.org>, <shop.help@gmail.com>",
    'Reply-To: "Help, Shop" <help@support.example.org>, shop.help@gmail.com',
    "Reply-To: <help@support.example.org>\nReply-To: <shop.help@gmail.com>",
    "Reply-To: <help@support.example.org>\n <shop.help@gmail.com>",
    "Reply-To: <help@support.example.org>; <shop.help@gmail.com>",
    "Reply-To: <help@support.example.org>, unreadable",
    "Reply-To: =?utf-8?Q?shop.help=40gmail.com?= <help@support.example.org>",
    `Reply-To: ${'"\\'.repeat(45_000)} <help@support.example.org>`,
  ])("do not limit the verdict when an answer goes elsewhere: %.80s", (reply) => {
    const t0 = performance.now();
    const m = parseMessage(`Return-Path: <a@mailings.example.net>\n${reply}\nFrom: Shop <service@shop.example>\nTo: b@example.com\nSubject: News\n\n${TEXT}`);
    const sender = analyzeSender(m, [])!;
    expect(sender.signals.length).toBeGreaterThan(0);
    expect(sender.signals.some((x) => x.usual)).toBe(false);
    if (sender.signals.some((x) => x.id === "sender_reply_to_mismatch")) expect(fuse([analyzeMessageContent(m), sender, UNKNOWN]).verdict).toBe("dangerous");
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it("a mailing service alone does not make an email dangerous that names another company", () => {
    const text = "Test text PayPal. https://shop.example/";
    const path = "Return-Path: <a@mailings.example.net>\n";
    const mail = (headers: string, options: { from?: string; more?: LayerResult[] } = {}, body = text) => rate(body, { headers, ...options }).verdict;
    expect(mail("")).toBe("suspicious");
    expect(mail(path)).toBe("suspicious");
    expect(mail(path, {}, `Dear customer, ${text}`)).toBe(mail("", {}, `Dear customer, ${text}`));
    // Everything stronger lifts the limit.
    for (const headers of [SUPPORT, `${path}${SUPPORT}`]) expect(mail(headers)).toBe("dangerous");
    expect(mail(`${path}Reply-To: <shop.help@gmail.com>\n`)).toBe("dangerous");
    expect(mail(`${path}Reply-To: unreadable\n`)).toBe("dangerous");
    expect(mail(`${path}Authentication-Results: mx.example.com; dmarc=fail\n`)).toBe("dangerous");
    for (const from of ["PayPal <service@shop.example>", "Pay Pal <service@shop.example>", "Shop <paypal-service@shop.example>"]) expect(mail(path, { from }), from).toBe("dangerous");
    expect(mail(path, { more: [layer("links", "link_suspicious", 1.4)] })).toBe("dangerous");
    expect(mail(path, {}, `${text} Your mailbox is full.`)).toBe("dangerous");
  });

  it("limit it when all answers go to companies", () => {
    for (const reply of ['"Help, Shop" <help@support.example.org>, <news@other.example.net>', "help@support.example.org."]) expect(rate(TEXT, { headers: `Return-Path: <a@mailings.example.net>\nReply-To: ${reply}\n` }).verdict, reply).toBe("suspicious");
  });

  it("an AI model that finds it harmless does not lift the limit", () => {
    expect(rate(TEXT, { more: [UNKNOWN, layer("ai", "ai_legitimate", -0.1)] }).verdict).toBe("suspicious");
  });

  it.each([
    ["an answer to a free mailbox", TEXT, { headers: HEADERS.replace("help@support.example.org", "shop.help@gmail.com") }],
    ["a suspicious link", TEXT, { more: [layer("links", "link_suspicious", 1.4)] }],
    ["a dangerous link", TEXT, { more: [layer("links", "link_dangerous", 3.2)] }],
    ["a stronger text rule", `${TEXT} Your mailbox is full.`, {}],
    ["a failed sender check", TEXT, { headers: `Authentication-Results: mx.example.com; dmarc=fail\n${HEADERS}` }],
    ["a company in the sender's name", TEXT, { from: "PayPal <service@shop.example>" }],
    ["a sender address that imitates a company", TEXT, { from: "Shop <service@paypa1.com>" }],
    ["a company named in the text", `${TEXT} PayPal`, {}],
    ["an AI model that finds it dangerous", "Dear customer, test text. https://shop.example/", { more: [UNKNOWN, layer("ai", "ai_phishing", 1)] }],
  ])("do not limit the verdict next to %s", (_, text, options) => {
    expect(rate(text, options).verdict).toBe("dangerous");
  });
});
