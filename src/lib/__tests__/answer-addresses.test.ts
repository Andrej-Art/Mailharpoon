import { describe, expect, it } from "vitest";
import { analyzeSender } from "@/lib/analyzers/message";
import { parseMessage } from "@/lib/text/parse";

/** Every address an answer goes to is read, and the most conspicuous one counts. */
const parse = (headers: string, from = "Shop <service@shop.example>") => parseMessage(`${headers}\nFrom: ${from}\nTo: b@example.com\nSubject: News\n\nTest text`);
const signals = (headers: string, from?: string) => analyzeSender(parse(headers, from), [])!.signals.map((x) => [x.id, x.params?.replyTo ?? null, x.weight, x.usual ?? false]);
const elsewhere = (domain: string, usual = false) => [["sender_reply_to_mismatch", domain, 1.4, usual]];

describe("the addresses an answer goes to", () => {
  it.each([
    ["the same address", "Reply-To: service@shop.example"],
    ["a subdomain and a dot at the end", "Reply-To: <a@mail.SHOP.example.>"],
    ["the address as its own name", 'Reply-To: "service@shop.example" <service@shop.example>'],
    ["a name without quotes", "Reply-To: Miller, Max <max@shop.example>"],
    ["a group", "Reply-To: Team: a@shop.example, b@shop.example;"],
    ["an account in the name", "Reply-To: Shop @shop_1 <a@shop.example>"],
    ["two addresses without brackets", "Reply-To: a@shop.example, b@shop.example"],
    ["an empty header", "Reply-To: "],
    ["a name with a comma and an umlaut", 'Reply-To: "Müller, Käthe" <a@shop.example>'],
    ["the same in encoded form", "Reply-To: =?utf-8?Q?M=C3=BCller=2C_K=C3=A4the?= <a@shop.example>"],
    ["a name with an umlaut and no quotes", "Reply-To: Käthe Müller <a@shop.example>"],
    ["several addresses at the domain", "Reply-To: <a@shop.example>, B <b@shop.example>\nReply-To: c@mail.shop.example"],
  ])("%s is nothing special", (_, headers) => {
    expect(signals(headers)).toEqual([]);
  });

  it.each([
    ["one", "Reply-To: a@other.example.net"],
    ["the second", "Reply-To: a@shop.example, b@other.example.net"],
    ["the second header", "Reply-To: a@shop.example\nReply-To: b@other.example.net"],
    ["a group", "Reply-To: Team: c@other.example.net;"],
    ["the second in a group", 'Reply-To: "Team": a@shop.example, c@other.example.net;'],
    ["one after a group", "Reply-To: Team: a@shop.example; c@other.example.net"],
    ["wide letters", "Reply-To: a@ｏther．example。net"],
  ])("at another company count: %s", (_, headers) => {
    expect(signals(headers)).toEqual(elsewhere("other.example.net", true));
  });

  it("counts the most conspicuous one", () => {
    expect(signals("Reply-To: a@other.example.net, b@gmail.com")).toEqual(elsewhere("gmail.com"));
    expect(signals("Reply-To: a@gmail.com, b@other.example.net\nReply-To: c@paypa1.com")).toEqual(elsewhere("paypa1.com"));
    expect(signals("Reply-To: Team: a@other.example.net, b@gmx.at;")).toEqual(elsewhere("gmx.at"));
  });

  it.each(["Reply-To: unreadable", "Reply-To: a@shop.example, unreadable", "Reply-To: a@[192.0.2.1]", "Reply-To: Team:;", "Reply-To: a@shop.example\nReply-To: <>"])("an entry that cannot be read counts as well: %s", (headers) => {
    expect(signals(headers)).toEqual([["sender_reply_to_unread", null, 1.4, false]]);
  });

  it("reads the sender the same way", () => {
    expect(parse("Return-Path: <a@Shop.example.>", "Shop <service@SHOP.example.>")).toMatchObject({ from: { domain: "shop.example" }, returnPath: "shop.example" });
    expect(signals("Return-Path: <a@other.example.net>", "Shop <service@gmx.de.>")).toEqual([]);
    expect(signals("Return-Path: <a@other.example.net>", "Shop <service@gmx.at.>")).toEqual([["sender_return_path_mismatch", null, 0.4, true]]);
  });

  it.each(["outlook.de", "outlook.fr", "live.de", "yahoo.de", "yahoo.co.uk", "ymail.com", "mail.com", "email.com"])("%s is a provider and imitates none", (domain) => {
    expect(signals("X-A: 1", `Shop <service@${domain}>`)).toEqual([]);
  });

  it("an address that errors go to is a mailing service only at a company", () => {
    const path = (domain: string) => signals(`Return-Path: <a@${domain}>`);
    expect(path("mailings.example.net")).toEqual([["sender_return_path_mismatch", null, 0.4, true]]);
    for (const domain of ["gmail.com", "gmx.at", "paypa1.com", "gmail.com."]) expect(path(domain), domain).toEqual([["sender_return_path_mismatch", null, 0.4, false]]);
  });

  it("reads long headers quickly", () => {
    const t0 = performance.now();
    for (const x of ['"\\'.repeat(45_000), "a@b.example,".repeat(8_000), "@".repeat(90_000), "Reply-To: a@b.example\n".repeat(4_000)]) parse(`Reply-To: ${x}`);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
