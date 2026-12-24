import { describe, expect, it } from "vitest";
import { fuse } from "@/lib/analyzers/fusion";
import { analyzeMessageContent, analyzeSender } from "@/lib/analyzers/message";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { parseMessage } from "@/lib/text/parse";
import { companiesInMailbox, companiesInName } from "@/lib/text/sender-name";

const ALSO_NAMES = ["hermes", "chase", "santander", "norton", "ledger", "wise", "nike", "meta", "elster", "ing", "orange", "visa"];
const UNKNOWN: LayerResult = { layer: "links", status: "ok", ms: 0, signals: [signal("links", "link_unknown", 0)] };
const TEXT = "Hello Max, test text. https://shop.example/";
const signals = (from: string, headers = "") => analyzeSender(parseMessage(`${headers}From: ${from}\nTo: b@example.com\nSubject: News\n\n${TEXT}`), [])!.signals.map((x) => x.id);
const rate = (from: string, text = TEXT, headers = "") => {
  const m = parseMessage(`${headers}From: ${from}\nTo: b@example.com\nSubject: News\n\n${text}`);
  const content = analyzeMessageContent(m);
  return fuse([content, analyzeSender(m, content.data!.claimedBrands)!, UNKNOWN]).verdict;
};
const LARGE = ["gmail.com", "outlook.com", "live.com", "yahoo.com", "icloud.com", "t-online.de"];

describe("a company in the name of a sender with a free mailbox", () => {
  it.each(LARGE)("counts in full at %s when it stands alone or next to a service word", (domain) => {
    for (const name of ["PayPal", "PayPal Support", "PayPal Kundenservice Weber", "Mein DHL", "Hermes", "Hermes Paket", "ING", "Ing Kundenservice", "PayPal 24", "PayPal Netflix"]) {
      expect(signals(`${name} <a@${domain}>`), name).toEqual(["sender_display_spoof", "sender_freemail_brand"]);
      expect(rate(`${name} <a@${domain}>`), name).toBe("dangerous");
    }
  });

  it.each(LARGE)("counts at %s as before next to another word", (domain) => {
    for (const name of ["PayPal Weber", "Hermes Weber", "Apple Weber", "Chase Norton", "Visa Beratung", "ING Karl Huber"]) expect(signals(`${name} <a@${domain}>`), name).toEqual(["sender_freemail_brand"]);
  });

  it("a short name with a service word attached counts in full, the bank only in capitals", () => {
    for (const domain of ["gmail.com", "gmx.de"]) {
      for (const name of ["DHLPaket", "dhlpaket", "UPSVersand", "ING-Service", "INGService"]) expect(rate(`${name} <a@${domain}>`), `${name} ${domain}`).toBe("dangerous");
      expect(signals(`Ingservice Huber <a@${domain}>`), domain).toEqual([]);
    }
  });

  it("the provider's own name is no other company", () => {
    for (const from of ["Google <a@gmail.com>", "Google Support <a@gmail.com>", "Outlook <a@outlook.com>", "Telekom <a@t-online.de>"]) expect(signals(from), from).toEqual(["sender_freemail_brand"]);
    for (const from of ["Google <a@gmail.com>", "Outlook <a@outlook.com>", "Telekom <a@t-online.de>"]) expect(rate(from), from).toBe("suspicious");
    expect(signals("Google PayPal <a@gmail.com>")).toContain("sender_display_spoof");
  });

  it.each(["Pay Pal", "PаyPal", "PayPaI", "PayPa1 Support", "P a y P a l", "D.H.L.", "D H L", "dhlpaket", "DHLPaketshop", "dhlkundenservice24", "MyHermes", "meindhl", "HermesPaket", "HermesTeam", "LedgerLive", "Norton24", "VisaCard"])("is found in another spelling: %s", (name) => {
    for (const domain of ["gmail.com", "gmx.de", "outlook.de"]) expect(rate(`${name} <a@${domain}>`), domain).toBe("dangerous");
  });

  it.each(["MetaFit Studio", "NikeLauf Verein", "VisaFoto Studio", "WiseMind Coaching", "Nike24 Sport", "ChaseHof", "Visateam Reisen", "Metainfo Verlag", "Zoomteam Foto"])("a word that begins like a short name is no company: %s", (name) => {
    for (const domain of ["gmail.com", "gmx.de"]) expect(signals(`${name} <a@${domain}>`), domain).toEqual([]);
  });

  it("nor is a word made of a word", () => {
    expect(signals("Orangeteam Garten <a@gmail.com>")).toEqual(["sender_freemail_brand"]);
  });

  it("is found in the address", () => {
    for (const box of ["dhlpaket", "dhlkundenservice", "mydhl", "my.hermes", "netfiix", "paypai", "d.h.l", "paypa1support", "hermes_paketshop"]) expect(companiesInMailbox(`${box}@gmx.de`).sure.length, box).toBeGreaterThan(0);
    for (const box of ["anna.hermes", "k.meining", "eister", "ph.d", "a.t.tanner"]) expect(companiesInMailbox(`${box}@gmx.de`).sure, box).toEqual([]);
  });
});

describe("companies whose names are also those of people or words", () => {
  it.each(ALSO_NAMES)("%s counts in full alone and next to a service word", (brand) => {
    for (const name of [brand, brand.toUpperCase(), `${brand} Kundenservice`, `${brand} 24`, `${brand}.com`, `${brand} Paketzustellung`, `${brand} Kundenservice Weber`, `Weber ${brand} Service`]) expect(companiesInName(name), name).toMatchObject({ sure: [brand], maybe: [] });
    expect(rate(`${brand} Kundenservice Weber <a@gmx.de>`)).toBe("dangerous");
  });

  it.each(["Hermes Weber", "Laura Santander", "Meta Schmidt", "Visa Beratung", "Orange Garten", "Max Elster"])("%s is suspicious at most, unless something stronger speaks against it", (name) => {
    const from = `${name} <a@gmx.de>`;
    expect(rate(from)).toBe("suspicious");
    expect(rate(from, `Dear customer, ${TEXT}`)).toBe("dangerous");
    expect(rate(from, `Your mailbox is full. ${TEXT}`)).toBe("dangerous");
    expect(rate(from, TEXT, "Reply-To: <help@support.example.org>\n")).toBe("dangerous");
  });

  it.each(["Ing. Karl Huber", "Dipl.-Ing. Karl Huber", "Dr.-Ing. K. Huber", "ING. KARL HUBER", "Ing. Huber GmbH", "Huber Karl, Ing.", "DI Karl Huber"])("%s has a title", (name) => {
    for (const domain of ["gmx.de", "gmail.com", "outlook.de"]) expect(signals(`"${name}" <a@${domain}>`), domain).toEqual([]);
  });

  it("the title alone, or with nothing but service words, is none", () => {
    for (const name of ["Ing.", "Ing. Kundenservice", "Dr. Ing. Support"]) expect(companiesInName(name).sure, name).toEqual(["ing"]);
  });

  it("a part of another word counts as before", () => {
    for (const name of ["Hotel Orangerie", "Anna Hermesmann"]) expect(companiesInName(name).sure, name).toHaveLength(1);
  });

  it("nothing changes for a company domain", () => {
    for (const name of ["Ing. Karl Huber", "Hermes Weber"]) expect(signals(`${name} <a@shop.example>`), name).toEqual(["sender_display_spoof"]);
    expect(signals("Pay Pal <a@shop.example>")).toEqual([]);
  });

  it("reads long names quickly, and finds a company at their end", () => {
    const t0 = performance.now();
    for (const x of ["ing.".repeat(25_000), "hermes ".repeat(14_000), "d h ".repeat(25_000), "a".repeat(100_000)]) companiesInName(x);
    expect(performance.now() - t0).toBeLessThan(500);
    expect(companiesInName(`${"a ".repeat(300)}Hermes`).sure).toEqual(["hermes"]);
  });
});
