import { describe, expect, it } from "vitest";
import { redact, redactForModel, redactRules } from "@/lib/text/redact";

// The rules as first written. The redaction must agree with them on any text; short inputs only, as they are slow.
const RULES: [RegExp, string][] = [
  [/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g, "[IBAN]"],
  [/\b(?:\d[ -]?){13,19}\b/g, "[KARTENNUMMER]"],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[E-MAIL]"],
  [/(?<![\w/.])(?:\+|00)\d{1,3}[\s/-]?(?:\(?\d{1,5}\)?[\s/-]?){2,5}\d{2,}(?![\w/])/g, "[TELEFON]"],
  [/(?<![\w/.])0\d{2,5}[\s/-]?\d{3,}(?:[\s/-]?\d{2,})*(?![\w/])/g, "[TELEFON]"],
  [/\b\d{3}[ ]?\d{2}[ ]?\d{3}[ ]?\d{3}\b/g, "[ID]"],
];
const reference = (text: string) => RULES.reduce((t, [re, label]) => t.replace(re, label), text);
function rng(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x80000000;
  };
}

describe("redaction", () => {
  it("removes phone numbers, addresses and account numbers", () => {
    expect(redact("Ruf 030 1234567 oder 0171/123 45 67 an")).toBe(reference("Ruf 030 1234567 oder 0171/123 45 67 an"));
    expect(redact("Ruf 030 1234567 an, max.muster+x@mail.example.org")).toBe("Ruf [TELEFON] an, [E-MAIL]");
  });

  it("gives what the first rules gave on random text", () => {
    const parts = ["0", "0", "1", "12", "030", "0171", "123", "4567", "89", " ", " ", "-", "/", ".", "+", "+49", "00", "(", ")", "a", "x", "@", "@", "b.example", "_", "DE12", "AB1C", "\n"];
    const r = rng(29);
    let changed = 0;
    const kinds = new Set<string>();
    for (let n = 0; n < 40_000; n++) {
      const text = Array.from({ length: Math.floor(r() * 12) }, () => parts[Math.floor(r() * parts.length)]).join("");
      const want = reference(text);
      expect(redact(text), JSON.stringify(text)).toBe(want);
      if (want !== text) changed++;
      for (const k of want.match(/\[[A-Z-]+\]/g) ?? []) kinds.add(k);
    }
    expect(changed).toBeGreaterThan(2_000);
    expect([...kinds].sort()).toEqual(["[E-MAIL]", "[IBAN]", "[ID]", "[KARTENNUMMER]", "[TELEFON]"]);
  });

  it("gives what the first rule for international numbers gave on long runs of digits", () => {
    const first = RULES[3][0];
    const r = rng(31);
    const parts = ["+", "00", "1", "49", " ", "-", "/", "(", ")", "x", "_", ".", "1".repeat(24), "1".repeat(25), "1".repeat(26), "1".repeat(27), "1".repeat(28), "1".repeat(60)];
    const now = redactRules().find(([re]) => re.source.includes("27,"))![0];
    let found = 0;
    for (let n = 0; n < 20_000; n++) {
      const text = Array.from({ length: 1 + Math.floor(r() * 9) }, () => parts[Math.floor(r() * parts.length)]).join("");
      const want = text.replace(first, "#");
      expect(text.replace(now, "#"), text).toBe(want);
      if (want !== text) found++;
    }
    expect(found).toBeGreaterThan(300);
  });

  it("a long text is cut without leaving part of a number", () => {
    expect(redactForModel("Ruf 030 1234567 an")).toBe("Ruf [TELEFON] an");
    const iban = "DE12 3456 7890 1234 5678 90";
    for (let at = 7_960; at <= 8_000; at++) {
      // Many addresses before it: redacted, the text is shorter than what the model reads.
      const text = "someone.with.a.long.name@mail.example.org ".repeat(300).slice(0, at - 1) + " " + iban + " end";
      const out = redactForModel(text);
      expect(out.length).toBeLessThan(6_000);
      expect(out, String(at)).not.toMatch(/DE12|\d{4}/);
    }
    expect(redactForModel("word ".repeat(4_000)).length).toBeGreaterThan(6_000);
  });

  it("long runs of digits take a few milliseconds", () => {
    for (const digits of [60, 1_500, 20_000]) {
      for (const start of ["0", "00", "+1 ", "030 "]) {
        const t = performance.now();
        redact(`${start}${"0".repeat(digits)}x`);
        expect(performance.now() - t, `${start} ${digits}`).toBeLessThan(50);
      }
    }
  });

  it("stays under a second on 100,000 characters", () => {
    for (const unit of ["0", "1", "+1 (1) 1 1 1 ", "00 1 1 1 1 0000000000000000000000000000000000000000x ", "01", "0123456 ", "0123 ", "012-", "012/", "+1 ", "+1 (1) ", "00 ", "a", "a.", "a@", "a@a.", "1-", "AB12 ", "A1", "123 45 678 "]) {
      const text = `${unit.repeat(Math.ceil(100_000 / unit.length))}x`;
      const t = Date.now();
      redact(text);
      expect(Date.now() - t, unit).toBeLessThan(1000);
    }
    for (const start of ["00 1 1 1 ", "+1 (", "030 ", "1 "]) {
      const t = Date.now();
      redact(`${start}${"0".repeat(100_000)}x`);
      expect(Date.now() - t, start).toBeLessThan(1000);
    }
  });
});
