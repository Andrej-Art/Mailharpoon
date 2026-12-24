import { describe, expect, it } from "vitest";
import { analyzeMessageContent, analyzeSender } from "@/lib/analyzers/message";
import { extractUrls, parseMessage } from "@/lib/text/parse";
import { redact } from "@/lib/text/redact";

const ids = (text: string) => analyzeMessageContent(parseMessage(text)).signals.map((s) => s.id);

const RAW_EMAIL = `Received: from mail.example.net
Authentication-Results: mx.google.com; spf=fail smtp.mailfrom=paypal-service.top; dkim=none; dmarc=fail header.from=paypal.de
From: "PayPal Service" <service@paypal-service.top>
Reply-To: support@mailbox-help.ru
Subject: =?utf-8?B?SWhyIEtvbnRvIHd1cmRlIGVpbmdlc2NocsOkbmt0?=
Date: Fri, 31 Oct 2026 09:12:00 +0100
Content-Type: text/html; charset=utf-8

<html><body><p>Sehr geehrter Kunde,</p><p>bitte bestätigen Sie Ihre Daten:
<a href="https://paypal-login.top/verify">https://www.paypal.de/signin</a></p></body></html>`;

describe("message parsing", () => {
  it("parses a raw email with headers, encoded subject, auth results and HTML links", () => {
    const m = parseMessage(RAW_EMAIL);
    expect(m.kind).toBe("email");
    expect(m.subject).toBe("Ihr Konto wurde eingeschränkt");
    expect(m.from).toMatchObject({ name: "PayPal Service", domain: "paypal-service.top" });
    expect(m.replyTo?.domain).toBe("mailbox-help.ru");
    expect(m.auth).toMatchObject({ spf: "fail", dmarc: "fail" });
    expect(m.links[0]).toMatchObject({ url: "https://paypal-login.top/verify", text: "https://www.paypal.de/signin" });
  });

  it("extracts normal, defanged and bare-domain links but not email addresses", () => {
    const urls = extractUrls("Zahlen Sie hier: hxxps://paket-gebuehr[.]top/de oder dhl-zoll.info/abc. Fragen an max@firma.de");
    expect(urls).toContain("https://paket-gebuehr.top/de");
    expect(urls).toContain("http://dhl-zoll.info/abc");
    expect(urls.some((u) => u.includes("firma.de"))).toBe(false);
  });

  it("redacts personal data before it is sent to the AI layer", () => {
    const out = redact("IBAN DE89 3704 0044 0532 0130 00, Mail max.mustermann@web.de, Tel +49 151 23456789, Karte 4111 1111 1111 1111");
    expect(out).not.toMatch(/3704|mustermann|23456789|4111/);
    expect(out).toContain("[IBAN]");
    expect(out).toContain("[E-MAIL]");
  });
});

describe("sender checks in the headers", () => {
  const auth = (...headers: string[]) => parseMessage(`${headers.join("\n")}\nFrom: Shop <a@shop.example>\nTo: b@example.com\nSubject: News\n\nHello`).auth;
  const pass = "x; spf=pass; dkim=pass; dmarc=pass";
  const none = { spf: null, dkim: null, dmarc: null };

  it("reads each check", () => {
    expect(auth(`Authentication-Results: mx.example.com;\n dkim=pass header.i=@shop.example; spf=pass (mx: allowed) smtp.mailfrom=a@shop.example;\n dmarc=pass (p=REJECT) header.from=shop.example`)).toEqual({ spf: "pass", dkim: "pass", dmarc: "pass" });
    expect(auth("Received-SPF: softfail (mx.example.com)")).toEqual({ ...none, spf: "softfail" });
  });

  it("takes the worst result of all headers", () => {
    expect(auth("Authentication-Results: mx.example.com; spf=pass", "Authentication-Results: mx.example.com; dmarc=fail")).toEqual({ ...none, spf: "pass", dmarc: "fail" });
    expect(auth(`Authentication-Results: ${pass}`, "Authentication-Results: mx.example.com; dmarc=fail").dmarc).toBe("fail");
    expect(auth("Authentication-Results: mx.example.com; dkim=pass; dkim=fail").dkim).toBe("fail");
    expect(auth("Received-SPF: fail (mx.example.com)", `Authentication-Results: ${pass}`).spf).toBe("fail");
  });

  it("reads a failure from the results of a forwarder, but no pass", () => {
    expect(auth(`ARC-Authentication-Results: i=1; ${pass}`)).toEqual(none);
    expect(auth("ARC-Authentication-Results: i=1; dmarc=fail")).toEqual({ ...none, dmarc: "fail" });
    expect(auth("ARC-Authentication-Results: i=1; spf=softfail")).toEqual({ ...none, spf: "softfail" });
    for (const headers of [[`Authentication-Results: ${pass}`, "ARC-Authentication-Results: i=1; dmarc=fail"], ["ARC-Authentication-Results: i=1; dmarc=fail", `Authentication-Results: ${pass}`]]) expect(auth(...headers).dmarc).toBe("fail");
  });

  it("finds a failure without a semicolon before it", () => {
    expect(auth("Authentication-Results: mx.example.com; spf=pass smtp.mailfrom=shop.example dkim=fail")).toMatchObject({ spf: "pass", dkim: "fail" });
  });
});

describe("a pass in the headers is no evidence for the message", () => {
  const sender = (from: string, ...headers: string[]) =>
    analyzeSender(parseMessage(`${headers.map((h) => `${h}\n`).join("")}From: ${from}\nTo: b@example.com\nSubject: News\n\nHello`), [])!.signals.map((x) => [x.id, x.weight]);
  const own = "Authentication-Results: mx.example.com; dmarc=pass";

  it.each([
    ["no header", []],
    ["dmarc=pass", [own]],
    ["with a matching Received line", ["Received: from mail.example.org by mx.example.com; Mon, 1 Jun 2026 10:00:00 +0000", own]],
    ["only the result of a forwarder", ["ARC-Authentication-Results: i=1; mx.example.com; dmarc=pass"]],
    ["SPF and DKIM for another domain, no DMARC", ["Authentication-Results: mx.example.com; spf=pass smtp.mailfrom=other.example; dkim=pass header.d=other.example"]],
  ])("%s", (_, headers) => {
    expect(sender("Shop <a@shop.example>", ...headers)).toEqual([]);
    expect(sender("PayPal <service@paypal.com>", ...headers)).toEqual([]);
  });

  it("a failure counts against it", () => {
    for (const x of ["spf=fail", "spf=softfail", "dkim=fail"]) expect(sender("Shop <a@shop.example>", `Authentication-Results: mx.example.com; ${x}`), x).toEqual([["sender_auth_fail", 1.6]]);
    expect(sender("Shop <a@shop.example>", "Received-SPF: fail (mx.example.com)")).toEqual([["sender_auth_fail", 1.6]]);
    for (const x of [[], [own]]) expect(sender("Shop <a@shop.example>", ...x, "ARC-Authentication-Results: i=1; dmarc=fail")).toEqual([["sender_dmarc_fail", 2.6]]);
    expect(sender("Shop <a@shop.example>", "Authentication-Results: mx.example.com; dmarc=fail")).toEqual([["sender_dmarc_fail", 2.6]]);
    expect(sender("Shop <a@shop.example>", "Authentication-Results: mx.example.com; spf=pass", "Authentication-Results: mx.example.com; dmarc=fail")).toEqual([["sender_dmarc_fail", 2.6]]);
  });
});

describe("a company in the name of the sender", () => {
  const ids = (from: string, claimed: string[] = []) => analyzeSender(parseMessage(`From: ${from}\nTo: b@example.com\nSubject: News\n\nHello`), claimed)!.signals.map((x) => x.id);

  it.each(["gmail.com", "outlook.com", "live.com", "yahoo.com", "icloud.com", "t-online.de", "gmx.de", "outlook.de"])("does not stand behind a mailbox at %s", (domain) => {
    expect(ids(`PayPal <a@${domain}>`)).toEqual(["sender_display_spoof", "sender_freemail_brand"]);
  });

  it("nor does it next to the name of the provider", () => {
    for (const from of ["PayPal Google <a@gmail.com>", "Google PayPal <a@gmail.com>", "Outlook DHL <a@outlook.com>"]) expect(ids(from), from).toContain("sender_display_spoof");
    expect(ids("Google <a@gmail.com>")).not.toContain("sender_display_spoof");
  });

  it("a private mail that names one in the text, or a known company with another in its name, is no pose", () => {
    expect(ids("A <a@gmail.com>", ["paypal"])).toEqual(["sender_freemail_brand"]);
    for (const from of ["DHL via Google Drive <a@google.com>", "DHL <a@google.com>", "PayPal <a@paypal.com>"]) expect(ids(from), from).toEqual([]);
  });
});

describe("content analysis", () => {
  it.each([
    ["Hallo Mama, das ist meine neue Nummer, mein Handy ist kaputt.", "msg_family_new_number"],
    ["Ihr Paket wartet. Zahlen Sie die Zollgebühr von 1,99 €.", "msg_parcel_fee"],
    ["Kaufen Sie bitte fünf Google-Play-Karten und schicken Sie mir die Codes.", "msg_gift_cards"],
    ["Ihr Computer ist infiziert! Rufen Sie sofort den Support an: 0800 123 4567", "msg_tech_support"],
    ["You have won a prize! Claim now.", "msg_prize"],
  ])("detects %s", (text, id) => {
    expect(ids(text)).toContain(id);
  });

  it("treats a call-back request without a phone number as harmless", () => {
    expect(ids("Bei Fragen rufen Sie mich gern an. Viele Grüße")).not.toContain("msg_callback");
  });

  it("gives ordinary messages without any request a trust signal", () => {
    expect(ids("Kannst du auf dem Heimweg noch Milch und Brot mitbringen? Danke!")).toEqual(["msg_no_call_to_action"]);
  });

  it("flags HTML links whose visible text shows a different domain", () => {
    expect(ids(RAW_EMAIL)).toContain("msg_link_text_mismatch");
  });
});

describe("sender analysis", () => {
  it("flags failed DMARC, reply-to mismatch and display-name spoofing", () => {
    const m = parseMessage(RAW_EMAIL);
    const sigs = analyzeSender(m, [])!.signals.map((s) => s.id);
    expect(sigs).toEqual(expect.arrayContaining(["sender_dmarc_fail", "sender_reply_to_mismatch", "sender_display_spoof"]));
  });
});
