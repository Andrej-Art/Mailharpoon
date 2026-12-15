import { describe, expect, it } from "vitest";
import { MCP_PAGE } from "@/content/mcp-page";
import { ContactBody, contactMail } from "@/lib/contact";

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

  it("takes a request for a larger quota as its own topic", () => {
    const m = ContactBody.parse({ topic: "more_quota", email: "dev@example.com", message: "Ich brauche mehr als das freie Kontingent. Geschätzter Bedarf an Prüfungen pro Monat: 3.000", locale: "de" });
    const mail = contactMail(m);
    expect(mail.subject).toBe("[Mailharpoon] Mehr Kontingent");
    expect(mail.text).toContain("3.000");
  });

  it("offers the same three ways in both languages and names no price", () => {
    const links = (locale: "de" | "en") => MCP_PAGE[locale].options.map((o) => o.link);
    expect(links("de")).toEqual(["access", "more", "docs"]);
    expect(links("en")).toEqual(links("de"));
    for (const locale of ["de", "en"] as const) {
      const text = JSON.stringify([MCP_PAGE[locale].options, MCP_PAGE[locale].optionsLead, MCP_PAGE[locale].optionsNote]);
      expect(text).not.toMatch(/[€$]|\bEUR\b/);
    }
  });

  it("names a source for every claim about agents, the same ones in both languages", () => {
    const sources = (locale: "de" | "en") => MCP_PAGE[locale].why.map((w) => w.sources.map(([, href]) => href));
    expect(sources("de")).toEqual(sources("en"));
    for (const list of sources("de")) {
      expect(list.length).toBeGreaterThan(0);
      for (const href of list) expect(href).toMatch(/^(https:\/\/|repo:)/);
    }
    // The guard explains all three answers, in the order of the decision table.
    for (const locale of ["de", "en"] as const) expect(MCP_PAGE[locale].guardRows.map(([k]) => k)).toEqual(["allow", "ask", "deny"]);
  });
});
