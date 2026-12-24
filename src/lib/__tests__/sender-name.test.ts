import { describe, expect, it } from "vitest";
import { fuse } from "@/lib/analyzers/fusion";
import { analyzeMessageContent, analyzeSender } from "@/lib/analyzers/message";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { parseMessage } from "@/lib/text/parse";
import { companiesInMailbox, companiesInName } from "@/lib/text/sender-name";

const NAMES = ["hermes", "chase", "santander", "norton", "ledger", "wise", "nike", "meta", "elster", "ing", "orange", "visa"];
const UNKNOWN: LayerResult = { layer: "links", status: "ok", ms: 0, signals: [signal("links", "link_unknown", 0)] };
const rate = (from: string, text = "Hello Max, test text. https://shop.example/", headers = "") => {
  const m = parseMessage(`${headers}From: ${from}\nTo: b@example.com\nSubject: News\n\n${text}`);
  const content = analyzeMessageContent(m);
  return fuse([content, analyzeSender(m, content.data!.claimedBrands)!, UNKNOWN]).verdict;
};

describe("companies whose names are also those of people or words", () => {
  it.each(NAMES)("%s counts by itself, with a service word, and with a service word and a surname", (brand) => {
    const upper = brand.toUpperCase();
    const forms = [brand, upper, `${brand} Kundenservice`, `${brand} Support`, `${brand} 24`, `${brand}24`, `${brand}.com Weber`, `${brand} Paketzustellung`, `${upper} Kundenservice Weber`, `${upper}Paket`, `${upper}Paketshop`];
    // In small letters, "ing" next to a name may be the title.
    if (brand !== "ing") forms.push(`${brand} Kundenservice Weber`, `Weber ${brand} Service`, `${brand}Paket`, `${brand}Paketshop`, `${brand}Versand24`, `my${brand}`, `Mein ${brand}`);
    for (const name of forms) expect(companiesInName(name), name).toEqual({ sure: [brand], maybe: [] });
    expect(rate(`${brand} <a@gmail.com>`)).toBe("dangerous");
    expect(rate(`${upper} Kundenservice Weber <a@gmx.de>`)).toBe("dangerous");
  });

  it.each(["Hermes Weber", "Laura Santander", "Meta Schmidt", "Visa Beratung", "Orange Garten", "Max Elster", "Ing Karl Huber", "Hermes.Weber", "Ingservice Huber", "Ing-Service Huber", "Dr. Hermes Steuerberatung", "Praxis Dr. Norton Team", "Dr. med. K. Norton Team", "Steuerberatung Wise", "Jan Ledgerwood", "Peter Nortonsen", "LEDGERLIVE", "ledgerlive"])("%s may be somebody else", (name) => {
    expect(companiesInName(name)).toEqual({ sure: [], maybe: [expect.any(String)] });
    for (const domain of ["gmail.com", "gmx.de", "outlook.de"]) expect(rate(`${name} <a@${domain}>`), domain).toBe("suspicious");
  });

  it("stronger evidence lifts the limit", () => {
    const from = "Hermes Weber <a@gmx.de>";
    expect(rate(from, "Dear customer, test text. https://shop.example/")).toBe("dangerous");
    expect(rate(from, "Your mailbox is full. https://shop.example/")).toBe("dangerous");
    expect(rate(from, undefined, "Reply-To: <help@support.example.org>\n")).toBe("dangerous");
  });

  it.each(["Ing. Karl Huber", "Dipl.-Ing. Karl Huber", "Dipl.-Ing Karl Huber", "Dr.-Ing. K. Huber", "Ing. Huber GmbH", "Ing.Huber", "ING. KARL HUBER", "Anna Meining", "D. H. Lang", "U. P. Schmidt", "Karl Huber, Ing.", "DI Karl Huber", "Att. Karl Huber", "Hotel Orangerie", "Klaus Elstermann", "Anna Hermesmann", "HERMESMANN", "KARL ELSTERMANN", "INGENIEURBÜRO HUBER", "ORANGERIE", "AMAZONAS REISEN", "Hermesmanns Hof", "Reisebüro Amazonas", "Telegramm-Redaktion"])("%s names no company", (name) => {
    expect(companiesInName(name)).toEqual({ sure: [], maybe: [] });
    expect(rate(`"${name}" <a@gmail.com>`)).toBe("safe");
  });

  it.each([
    ["ING", "ing"], ["ING Karl Huber", "ing"], ["ING-DiBa", "ing"], ["Ing. Kundenservice", "ing"], ["Att. Support", "att"], ["AmazonPrime", "amazon"], ["paypalhilfe", "paypal"],
    ["Apple Weber", "apple"], ["Amazonas Amazon", "amazon"], ["Telegram Weber", "telegram"], ["TelegrammessengerInfo", "telegram"], ["Hermes PayPal Weber", "paypal"], ["SantanderConsumer", "santander"], ["LedgerLive", "ledger"], ["NortonLifeLock", "norton"], ["Norton360 Weber", "norton"], ["ElsterFormular", "elster"], ["ELSTER-Portal", "elster"], ["Ledger-Wallet", "ledger"], ["SANTANDER CONSUMER", "santander"], ["PAYPALSUPPORT", "paypal"], ["Elster Steuerbescheid", "elster"], ["Elster Steuererstattung", "elster"], ["Elster Steuer", "elster"], ["Ing Kundenservice", "ing"], ["INGBank", "ing"], ["Pay Pal", "paypal"], ["PаyPal", "paypal"], ["PayPaI", "paypal"], ["PayPa1 Weber", "paypal"], ["TeIekom", "telekom"], ["MyHermes", "hermes"], ["Mein DHL", "dhl"], ["meindhl", "dhl"], ["Meine Santander Weber", "santander"], ["DHLPaket", "dhl"], ["dhlkundenservice24", "dhl"], ["D.H.L.", "dhl"], ["D H L", "dhl"], ["U P S Paket", "ups"], ["DHLPaketshop", "dhl"], ["PayPa1Support", "paypal"], ["He rmes Service", "hermes"],
  ])("%s counts as %s", (name, brand) => {
    expect(companiesInName(name).sure).toContain(brand);
  });

  it("finds them in the address as well", () => {
    for (const box of ["dhlpaket", "dhlkundenservice", "mydhl", "my.hermes", "netfiix", "paypai", "d.h.l", "paypa1support", "hermes_paketshop"]) expect(companiesInMailbox(`${box}@gmx.de`).sure.length, box).toBeGreaterThan(0);
    for (const box of ["anna.hermes", "k.meining", "eister", "ph.d", "a.t.tanner", "orangerie"]) expect(companiesInMailbox(`${box}@gmx.de`).sure, box).toEqual([]);
  });

  it("other spellings of a company in the name count like the usual one", () => {
    for (const name of ["Pay Pal", "PаyPal", "PayPaI"]) expect(rate(`${name} <a@gmail.com>`), name).toBe("dangerous");
  });

  it("the provider's own name alone is no foreign company", () => {
    for (const from of ["Google <a@gmail.com>", "Telekom <a@t-online.de>"]) {
      expect(rate(from), from).toBe("suspicious");
      expect(rate(from, "Only today, within 24 hours. https://shop.example/"), from).toBe("suspicious");
    }
  });

  it("reads long names quickly", () => {
    const t0 = performance.now();
    for (const x of ["ing.".repeat(25_000), "hermes ".repeat(14_000), "dipl ".repeat(20_000), "a".repeat(100_000)]) companiesInName(x);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
