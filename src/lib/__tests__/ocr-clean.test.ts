import { describe, expect, it } from "vitest";
import { extractUrls } from "@/lib/text/parse";
import { cleanOcr, joinWrapped, readable, repairUrls } from "@/lib/text/ocr-clean";

const line = (text: string, confidence = 90) => ({ text, confidence });

describe("OCR text cleanup", () => {
  it("drops the phone status bar at the top, keeps times in the message", () => {
    const r = cleanOcr([line("9:41 5G 87 %"), line("DHL Paket"), line(""), line("Zustellung heute 14:30 bis 16:00 Uhr")]);
    expect(r.text).toBe("DHL Paket\n\nZustellung heute 14:30 bis 16:00 Uhr");
  });

  it("keeps paragraph breaks, drops noise and unsure fragments", () => {
    const r = cleanOcr([line("Hallo Mama,"), line("—— •"), line("ä", 20), line(""), line(""), line("das ist meine neue Nummer.")]);
    expect(r.text).toBe("Hallo Mama,\n\ndas ist meine neue Nummer.");
    expect(r.words).toBe(7);
  });

  it("repairs addresses OCR splits apart, so link extraction finds them", () => {
    expect(repairUrls("https: //dhl-zustellung .info/track")).toBe("https://dhl-zustellung.info/track");
    expect(repairUrls("www. sparkasse-sicherheit. de/login")).toBe("www.sparkasse-sicherheit.de/login");
    expect(extractUrls(cleanOcr([line("Jetzt bestätigen: https: //paypal-konto .com/verify")]).text)).toEqual(["https://paypal-konto.com/verify"]);
  });

  it("rejoins wrapped lines, so phone numbers and wrapped links stay whole", () => {
    const r = cleanOcr([line("Rufen Sie den Support unter +49"), line("30 1234 5678 an. Zahlen Sie hier:"), line("https://elster-"), line("erstattung.online/de")]);
    expect(r.text).toBe("Rufen Sie den Support unter +49 30 1234 5678 an. Zahlen Sie hier: https://elster-erstattung.online/de");
    expect(extractUrls(r.text)).toEqual(["https://elster-erstattung.online/de"]);
    expect(joinWrapped("unter https://sparkasse-pushtan-", "update.com/login")).toBe("unter https://sparkasse-pushtan-update.com/login");
    expect(joinWrapped("hxxps://paket-", "gebuehr[.]top/de")).toBe("hxxps://paket-gebuehr[.]top/de");
  });

  it("keeps a space after ordinary words that end a line", () => {
    expect(joinWrapped("Ihre Steuer-", "rückerstattung")).toBe("Ihre Steuer- rückerstattung");
    expect(joinWrapped("Melden Sie sich an.", "Danke")).toBe("Melden Sie sich an. Danke");
  });

  it("does not glue ordinary sentences together", () => {
    expect(repairUrls("Das ist alles. Danke")).toBe("Das ist alles. Danke");
    expect(repairUrls("Bis morgen . Gruß")).toBe("Bis morgen . Gruß");
  });

  it("weights confidence by line length and judges readability", () => {
    const r = cleanOcr([line("Ihr Konto wurde gesperrt", 90), line("xx", 10)]);
    expect(r.confidence).toBe(90);
    expect(readable(r)).toBe(true);
    expect(readable(cleanOcr([line("ok", 95)]))).toBe(false);
    expect(readable(cleanOcr([line("lrr ilt ll1 rnm", 30)]))).toBe(false);
  });
});
