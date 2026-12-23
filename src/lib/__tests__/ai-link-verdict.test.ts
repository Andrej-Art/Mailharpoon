import { afterEach, describe, expect, it, vi } from "vitest";
import { checkMessage } from "@/lib/mcp/check";

/** A model that reads the text does not speak for the links. Provider and link check are stand-ins; no model is called. */
const answer = vi.hoisted(() => ({ verdict: "legitimate", risk: 0 }));
const asked = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/ai/providers", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  providerFor: () => ({
    kind: "local",
    weight: 1,
    judge: async (...input: unknown[]) => {
      asked.push(JSON.stringify(input));
      return { ok: true, model: "stand-in", output: { ...answer, impersonated_brand: null, requests: [], reasons: [], summary: "" } };
    },
  }),
}));
vi.mock("@/lib/scan", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  runScan: async (url: string) => {
    const host = new URL(url).hostname;
    const verdict = host.split(".")[0];
    return { target: { href: url, registrable: host }, layers: [], result: { verdict, score: { dangerous: 90, suspicious: 50, safe: 5 }[verdict], topSignals: [] } };
  },
}));
afterEach(() => Object.assign(answer, { verdict: "legitimate", risk: 0 }));

const check = (text: string, ai = true) => checkMessage({ text, locale: "en", ai });
const mail = (link: string) => `From: Shop <service@shop.example>\nTo: a@example.com\nSubject: News\nAuthentication-Results: mx.example.com; spf=pass; dkim=pass; dmarc=pass\n\nSee ${link}`;

describe("a model that finds the text harmless", () => {
  it("leaves a dangerous link dangerous", async () => {
    const r = await check("See https://dangerous.example/");
    expect(r.decision).toBe("deny");
    expect(r.score).toBeGreaterThanOrEqual(70);
  });

  it("leaves a suspicious link suspicious", async () => {
    const r = await check("See https://suspicious.example/");
    expect(r).toMatchObject({ decision: "ask", verdict: "suspicious" });
    expect(r.score).toBeGreaterThanOrEqual(35);
  });

  it("lowers the verdict on the text by one step at most", async () => {
    const strong = "Your computer is infected with a virus, call us now: 0800 123 4567. Your account is locked.";
    expect((await check(strong, false)).verdict).toBe("dangerous");
    expect((await check(strong)).verdict).toBe("suspicious");
    const mild = "Your mailbox is full.";
    expect((await check(mild, false)).verdict).toBe("suspicious");
    expect((await check(mild)).verdict).toBe("safe");
  });

  it("does not lower a message further whose usual hints were limited to suspicious", async () => {
    const newsletter = `Return-Path: <a@mailings.example.net>\nReply-To: <help@support.example.org>\n${mail("https://safe.example/")}\nDear customer, only today, within 24 hours.`;
    expect((await check(newsletter, false)).verdict).toBe("suspicious");
    expect((await check(newsletter)).verdict).toBe("suspicious");
  });

  it("lowers a message whose links are safe, as before", async () => {
    const text = "Your mailbox is full, see https://safe.example/";
    expect((await check(text)).score).toBeLessThan((await check(text, false)).score);
    expect((await check(text)).decision).toBe("allow");
  });

  it("does not raise a suspicious link above the verdict without the model", async () => {
    const link = "https://suspicious.example/";
    expect((await check(mail(link))).verdict).toBe((await check(mail(link), false)).verdict);
  });
});

it.each([true, false])("an official sender does not vouch for a dangerous link (model: %s)", async (ai) => {
  const text = (link: string) => mail(link).replace("Shop <service@shop.example>", "PayPal <service@paypal.com>");
  const r = await check(text("https://dangerous.example/"), ai);
  expect(r.decision).toBe("deny");
  expect(r.score).toBeGreaterThanOrEqual(70);
  expect((await check(text("https://safe.example/"), ai)).decision).toBe("allow");
});

it("the model is told which sender checks failed, not that one passed", async () => {
  asked.length = 0;
  await check(mail("https://safe.example/"));
  await check(mail("https://safe.example/").replace("dmarc=pass", "dmarc=fail"));
  expect(asked).toHaveLength(2);
  expect(asked[0]).not.toMatch(/\bpass\b/);
  expect(asked[0]).toMatch(/auth_failed[\\": ]+\[\]/);
  expect(asked[1]).toMatch(/auth_failed[\\": ]+\[[\\"]+dmarc[\\"]+\]/);
});

it("a harmless mail sent through a mailing service stays safe", async () => {
  const r = await check(`Return-Path: <bounce@mailings.example.net>\n${mail("https://safe.example/")}`, false);
  expect(r.decision).toBe("allow");
});

it("a model that finds the text dangerous still raises the verdict", async () => {
  Object.assign(answer, { verdict: "phishing", risk: 1 });
  expect((await check("See https://suspicious.example/")).decision).toBe("deny");
});
