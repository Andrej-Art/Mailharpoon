import { describe, expect, it } from "vitest";
import parity from "@/lib/model/message-parity.json";
import { fuse } from "@/lib/analyzers/fusion";
import { analyzeWording, detectLanguage, normalizeMessage, scoreNormalized } from "@/lib/analyzers/message-model";
import { signal } from "@/lib/analyzers/types";
import { runMessageScan } from "@/lib/scan-message";
import { parseMessage } from "@/lib/text/parse";

const rows = parity as { text: string; normalized: string; language: string; p: number }[];

// The texts were normalized and scored in Python from the exported model file; TypeScript must agree.
describe("python/typescript parity, message model", () => {
  it.each(rows.map((r, i) => [i, r.text.slice(0, 40).replace(/\s+/g, " "), r] as const))("%i %s", (_i, _label, r) => {
    expect(normalizeMessage(r.text)).toBe(r.normalized);
    expect(detectLanguage(r.normalized)).toBe(r.language);
    expect(scoreNormalized(r.normalized).probability).toBeCloseTo(r.p, 6);
  });
});

const PHISHING_DE =
  "Sehr geehrte Kundin, sehr geehrter Kunde, Ihr Konto wurde vorübergehend eingeschränkt. Bitte bestätigen Sie jetzt Ihre Daten über den folgenden Link, sonst wird Ihr Zugang innerhalb von 24 Stunden gesperrt. Klicken Sie hier, um Ihr Konto zu aktualisieren.";
const PRIVATE_DE = "Hallo zusammen, wir treffen uns am Samstag um zehn Uhr am Sportplatz. Bringt bitte etwas zu trinken mit, ich kümmere mich um den Kuchen. Bis dann und viele Grüße an alle!";

describe("wording layer", () => {
  it("judges German messages only", () => {
    const en = analyzeWording(parseMessage("Your account has been suspended, please verify your details now by clicking the link below to restore access to your account."));
    expect(en.status).toBe("skipped");
    expect(en.signals).toEqual([]);
  });

  it("raises typical German phishing wording, never lowers", () => {
    const hit = analyzeWording(parseMessage(PHISHING_DE));
    expect(hit.status).toBe("ok");
    expect(hit.signals[0]?.id).toBe("msg_wording");
    expect(hit.signals[0]?.weight).toBeGreaterThan(0);
    const calm = analyzeWording(parseMessage(PRIVATE_DE));
    expect(calm.signals.every((s) => s.weight > 0)).toBe(true);
  });

  it("reaches suspicious at most on its own", () => {
    const alone = fuse([{ layer: "wording", status: "ok", ms: 0, signals: [signal("wording", "msg_wording", 3)] }]);
    expect(alone.score).toBeLessThan(70);
    const withEvidence = fuse([
      { layer: "wording", status: "ok", ms: 0, signals: [signal("wording", "msg_wording", 3)] },
      { layer: "message", status: "ok", ms: 0, signals: [signal("message", "msg_credentials", 1.6), signal("message", "msg_account_locked", 1.4)] },
    ]);
    expect(withEvidence.verdict).toBe("dangerous");
  });
});

describe("message check", () => {
  it("runs without the wording model", async () => {
    const report = await runMessageScan(PHISHING_DE, { locale: "de", ai: false, links: false }, () => {});
    expect(report.layers.map((l) => l.layer)).toEqual(["message"]);
    expect(report.result.topSignals.some((s) => s.id === "msg_wording")).toBe(false);
  });
});
