import { afterEach, describe, expect, it, vi } from "vitest";
import { runMessageScan } from "@/lib/scan-message";
import { MODEL_CHARS, seenInFull } from "@/lib/text/redact";

/** A model that did not see the whole message cannot lower its score. The provider is a stand-in with a fixed answer. */
const answer = vi.hoisted(() => ({ verdict: "legitimate", risk: 0 }));
vi.mock("@/lib/ai/providers", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  providerFor: () => ({
    kind: "local",
    weight: 1,
    judge: async () => ({ ok: true, model: "stand-in", output: { verdict: answer.verdict, risk: answer.risk, impersonated_brand: null, requests: [], reasons: [], summary: "" } }),
  }),
}));
afterEach(() => Object.assign(answer, { verdict: "legitimate", risk: 0 }));

const line = "The garden club meets on the first Monday of the month and talks about roses. ";
const text = (chars: number) => line.repeat(Math.ceil(chars / line.length)).slice(0, chars);
const scan = (raw: string, ai: boolean) => runMessageScan(raw, { locale: "en", ai, links: false }, () => {});
const aiWeight = (r: Awaited<ReturnType<typeof scan>>) => r.layers.find((l) => l.layer === "ai")!.signals[0].weight;
const quiet = (r: Awaited<ReturnType<typeof scan>>) => r.layers.find((l) => l.layer === "message")!.signals.map((s) => s.id);
// A mild hint, so that both directions show in the score.
const HINT = "Your mailbox is full. ";

describe("the AI verdict on a message", () => {
  it("lowers the score of a message the model saw in full", async () => {
    const raw = HINT + text(1000);
    const [without, withAi] = [await scan(raw, false), await scan(raw, true)];
    expect(aiWeight(withAi)).toBeLessThan(0);
    expect(withAi.result.score).toBeLessThan(without.result.score);
    expect(quiet(await scan(text(1000), true))).toEqual([]);
  });

  it.each([
    ["longer than the model reads", HINT + text(MODEL_CHARS)],
    ["longer than is redacted for it", HINT + text(9_000)],
    ["not read in full at all", HINT + text(21_000)],
  ])("does not lower the score of a message %s", async (_, raw) => {
    const [without, withAi] = [await scan(raw, false), await scan(raw, true)];
    expect(aiWeight(withAi)).toBe(0);
    expect(withAi.result.score).toBe(without.result.score);
    // The rule that stands in for reading the text stays, as without the AI.
    expect(quiet(await scan(raw.slice(HINT.length) + text(100), true))).toEqual(["msg_no_call_to_action"]);
  });

  it("counts what the HTML of an email adds to its plain text", async () => {
    const mail = (html: string) => `From: Shop <service@shop.example>\nTo: a@example.com\nSubject: News\nContent-Type: multipart/alternative; boundary="b1"\n\n--b1\nContent-Type: text/plain\n\n${HINT}${text(4_000)}\n--b1\nContent-Type: text/html\n\n<p>${html}</p>\n--b1--`;
    expect(aiWeight(await scan(mail(HINT + text(4_000)), true))).toBeLessThan(0);
    const other = Array.from({ length: 60 }, (_, i) => `Bed number ${i} gets new soil and a sign with its name.`).join(" ");
    expect(aiWeight(await scan(mail(other), true))).toBe(0);
  });

  it("raises the score in both cases", async () => {
    Object.assign(answer, { verdict: "phishing", risk: 1 });
    for (const raw of [HINT + text(1000), HINT + text(9_000)]) {
      expect((await scan(raw, true)).result.score).toBeGreaterThan((await scan(raw, false)).result.score);
    }
  });
});

it("counts the text as the model gets it", () => {
  expect(seenInFull(text(MODEL_CHARS))).toBe(true);
  expect(seenInFull(text(MODEL_CHARS + 1))).toBe(false);
  // Personal data that is replaced makes the text shorter, but what was cut off before stays unseen.
  expect(seenInFull("a.long.address.of.someone@shop.example ".repeat(200))).toBe(true);
  expect(seenInFull("a.long.address.of.someone@shop.example ".repeat(400))).toBe(false);
});
