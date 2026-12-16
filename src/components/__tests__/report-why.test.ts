import { describe, expect, it } from "vitest";
import { getDict } from "@/i18n";
import { whyNote } from "../report-why";

describe("reasons of the report", () => {
  for (const locale of ["de", "en"] as const) {
    const r = getDict(locale).report;

    it(`says that no verdict is no all-clear (${locale})`, () => {
      expect(r.noVerdict).toMatch(locale === "de" ? /nicht, dass der Link sicher ist/ : /does not mean the link is safe/);
      // Without signals, and next to signals that were found.
      expect(whyNote("unknown", 0, true, r)).toBe(r.noVerdict);
      expect(whyNote("unknown", 2, true, r)).toBe(r.noVerdict);
      expect(whyNote("unknown", 0, true, r)).not.toBe(r.noEvidence);
    });

    it(`keeps the other cases as they were (${locale})`, () => {
      expect(whyNote("safe", 0, true, r)).toBe(r.noEvidence);
      expect(whyNote("safe", 3, true, r)).toBeNull();
      expect(whyNote("suspicious", 2, true, r)).toBeNull();
      expect(whyNote(undefined, 0, false, r)).toBe("…");
    });
  }
});
