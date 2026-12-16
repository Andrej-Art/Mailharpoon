import { describe, expect, it } from "vitest";
import { forwardsElsewhere } from "@/lib/analyzers/forwarding";

const b64 = (s: string) => Buffer.from(s).toString("base64");
const b64url = (s: string) => Buffer.from(s).toString("base64url");

describe("links that carry the address of another site", () => {
  for (const url of [
    // The three forms from the tester's re-check of #16.
    "https://www.google.com/url?to=evil.example",
    "https://www.google.com/go/evil.example/login",
    "https://www.google.com/out?u=aHR0cHM6Ly9ldmlsLmV4YW1wbGUv",
    // Further forms the security architect named.
    "https://www.google.com/login?next=//evil.example/",
    "https://www.google.com/login?next=https:/evil.example/",
    "https://www.google.com/login?next=%252F%252Fevil.example%252F",
    "https://www.google.com/login#url=https://evil.example/",
    "https://www.google.com/app#/redirect?to=evil.example/login",
    "https://www.google.com/login?next=https:%5C%5Cevil.example",
    "https://www.google.com/login?next=%20https://evil.example",
    "https://www.google.com/redirect/https://evil.example/",
    "https://www.google.com/out/https%3A%2F%2Fevil.example%2F",
    "https://www.google.com/r?u=evil-shop.com",
    `https://www.google.com/r?u=${b64url("//evil.example/login")}`,
    `https://www.google.com/r?u=${b64("evil-shop.com/pay")}`,
  ]) {
    it(`counts ${url}`, () => {
      expect(forwardsElsewhere(url)).toBe(true);
    });
  }

  for (const url of [
    "https://www.google.com/",
    "https://www.google.com/search?q=phishing+test",
    "https://www.google.com/login?next=/dashboard",
    "https://www.google.com/login?next=%2Fsettings",
    "https://www.google.com/docs/http-guide",
    "https://www.google.com/docs/node.js/intro",
    "https://www.google.com/files/report.pdf",
    // Internal redirect on the same registrable domain.
    "https://www.google.com/login?continue=https://accounts.google.com/x",
    "https://www.google.com/go/mail.google.com/inbox",
    "https://www.google.com/page#section-2",
    "https://www.google.com/?id=12345678901234567890",
  ]) {
    it(`does not count ${url}`, () => {
      expect(forwardsElsewhere(url)).toBe(false);
    });
  }

  it("stays quick on a long link", () => {
    const url = `https://www.google.com/${"a/".repeat(1000)}?${"x=1&".repeat(1000)}`;
    const t = performance.now();
    forwardsElsewhere(url);
    expect(performance.now() - t).toBeLessThan(500);
  });
});
