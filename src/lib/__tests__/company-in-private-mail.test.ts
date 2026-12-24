import { describe, expect, it } from "vitest";
import { fuse } from "@/lib/analyzers/fusion";
import { analyzeMessageContent, analyzeSender } from "@/lib/analyzers/message";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { parseMessage } from "@/lib/text/parse";

/** A private mail that names a company is no reason to call it "dangerous". */
const layer = (name: "links" | "ai" | "wording", id: string, weight: number): LayerResult => ({ layer: name, status: "ok", ms: 0, signals: [signal(name, id, weight)] });
const UNKNOWN = layer("links", "link_unknown", 0);
const TEXT = "Hello Max, test text about PayPal. https://shop.example/";

function rate(text: string, { from = "Anna <anna@gmx.de>", headers = "", more = [UNKNOWN] }: { from?: string; headers?: string; more?: LayerResult[] } = {}, limitCommon = true) {
  const m = parseMessage(`${headers}From: ${from}\nTo: b@example.com\nSubject: News\n\n${text}`);
  const content = analyzeMessageContent(m);
  return fuse([content, analyzeSender(m, content.data!.claimedBrands)!, ...more], { limitCommon });
}

describe("a company named in a private mail", () => {
  it.each(["gmx.de", "web.de", "outlook.de"])("makes it suspicious at most: %s", (domain) => {
    const from = `Anna <anna@${domain}>`;
    expect(rate(TEXT, { from }, false).verdict).toBe("dangerous");
    expect(rate(TEXT, { from })).toMatchObject({ verdict: "suspicious", score: 69 });
  });

  it.each([
    ["urgency", `${TEXT} Only today.`, {}],
    ["a number to call", `${TEXT} Call me now: 0800 123 4567`, {}],
    ["an AI model that is not sure", TEXT, { more: [UNKNOWN, layer("ai", "ai_suspicious", 0.99)] }],
    ["the wording model", TEXT, { more: [UNKNOWN, layer("wording", "wording_model", 0.5)] }],
  ])("also with %s", (_, text, options) => {
    expect(rate(text, options).verdict).toBe("suspicious");
  });

  it.each([
    ["a general greeting", `Dear customer, ${TEXT}`, {}],
    ["a stronger text rule", `${TEXT} Your mailbox is full.`, {}],
    ["a suspicious link", TEXT, { more: [layer("links", "link_suspicious", 1.4)] }],
    ["a dangerous link", TEXT, { more: [layer("links", "link_dangerous", 3.2)] }],
    ["a failed sender check", TEXT, { headers: "Authentication-Results: mx.example.com; dmarc=fail\n" }],
    ["an answer that goes elsewhere", TEXT, { headers: "Reply-To: <help@support.example.org>\n" }],
    ["an AI model that finds it dangerous", TEXT, { more: [UNKNOWN, layer("ai", "ai_phishing", 1)] }],
    ["the company in the sender's name", TEXT, { from: "PayPal <anna@gmx.de>" }],
  ])("not next to %s", (_, text, options) => {
    expect(rate(text, options).verdict).toBe("dangerous");
  });

  it.each([
    "paypal-service@gmx.de", "paypal.service@outlook.de", "paypal@gmx.de", "pay.pal@gmx.de", "paypa1.info@gmx.de", "my_dhl_24@web.de", "hermes-paket@gmx.de", "hermespaket@gmx.de", "chase.support24@gmx.de",
    "Pay Pal <anna@gmx.de>", "PаyPal <anna@gmx.de>", "P a y P a l <anna@gmx.de>", "PayPa1 <anna@gmx.de>", "Pay-Pal Weber <anna@web.de>",
  ])("nor for a sender who poses as a company: %s", (from) => {
    expect(rate(TEXT, { from }).verdict).toBe("dangerous");
  });

  it.each(["anna.hermes@gmx.de", "chase.miller@gmx.de", "hermes@gmx.de", "k.elster_77@web.de", "lisa-santander@outlook.de", "elstermann@gmx.de", "ing.karl.huber@gmx.de", "a.payer@gmx.de", "Paul Payne <p.payne@gmx.de>", "Tim Eta <tim.eta@gmx.de>"])("but for a person who is only called like one: %s", (from) => {
    expect(rate(TEXT, { from }).verdict).toBe("suspicious");
  });

  it("changes nothing for a sender at a domain of its own", () => {
    const from = "Shop <service@shop.example>";
    expect(rate(TEXT, { from })).toEqual(rate(TEXT, { from }, false));
  });
});
