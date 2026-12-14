import { describe, expect, it } from "vitest";
import { MCP_PAGE } from "@/content/mcp-page";
import { ContactBody, contactMail } from "@/lib/contact";
import { isPlan, PLANS } from "@/lib/contact-topics";

const valid = { topic: "wrong_rating", email: "leser@example.de", message: "Meine Seite wird als gefährlich angezeigt.", link: "https://example.de", locale: "de" };

describe("contact form", () => {
  it("accepts a normal message and builds a mail the operator can answer directly", () => {
    const m = ContactBody.parse(valid);
    const mail = contactMail(m);
    expect(mail.reply_to).toBe("leser@example.de");
    expect(mail.subject).toContain("Falsch eingestuft");
    expect(mail.text).toContain("Link/Domain: https://example.de");
    expect(mail.text).toContain("Meine Seite wird als gefährlich angezeigt.");
  });

  it("rejects a missing address, a too short message and an unknown topic", () => {
    expect(ContactBody.safeParse({ ...valid, email: "" }).success).toBe(false);
    expect(ContactBody.safeParse({ ...valid, message: "kurz" }).success).toBe(false);
    expect(ContactBody.safeParse({ ...valid, topic: "spam" }).success).toBe(false);
  });

  it("rejects a filled honeypot", () => {
    const r = ContactBody.safeParse({ ...valid, website: "http://spam.example" });
    expect(r.success).toBe(false);
    expect(r.error?.issues.some((i) => i.path[0] === "website")).toBe(true);
  });

  it("takes a waitlist request for a paid plan and names it in the subject", () => {
    const m = ContactBody.parse({ topic: "paid_plan", email: "dev@example.com", message: "Bitte merken Sie mich für den Tarif Pro vor.", locale: "de" });
    expect(contactMail(m).subject).toBe("[Mailharpoon] Bezahltarif vormerken");
  });

  it("offers the same plans in both languages, and every waitlist link names a known plan", () => {
    const ids = (locale: "de" | "en") => MCP_PAGE[locale].plans.map((p) => p.plan ?? "beta");
    expect(ids("de")).toEqual(["beta", "pro", "team"]);
    expect(ids("en")).toEqual(ids("de"));
    for (const id of ids("de").slice(1)) expect(isPlan(id)).toBe(true);
    expect(Object.keys(PLANS)).toEqual(["pro", "team"]);
  });

  it("does not take an arbitrary plan name from the address", () => {
    expect(isPlan("pro")).toBe(true);
    expect(isPlan("constructor")).toBe(false);
    expect(isPlan("<script>")).toBe(false);
    expect(isPlan(null)).toBe(false);
  });
});
