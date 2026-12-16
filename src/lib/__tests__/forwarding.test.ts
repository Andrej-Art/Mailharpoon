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
    // A file in the last part of the path, and a campaign tag naming where a visitor came from.
    "https://github.com/acme/tool/blob/main/README.md",
    "https://www.google.com/?utm_source=news.ycombinator.com&utm_medium=social",
  ]) {
    it(`does not count ${url}`, () => {
      expect(forwardsElsewhere(url)).toBe(false);
    });
  }

  // Where the check cannot look at a link in full, it counts as forwarding.
  it("counts a link longer than it reads", () => {
    expect(forwardsElsewhere(`https://www.google.com/r?pad=${"x".repeat(5000)}&u=https://evil.example/`)).toBe(true);
  });

  it("counts a link with more parts than it reads", () => {
    const filler = Array.from({ length: 250 }, (_, i) => `p${i}=1`).join("&");
    expect(forwardsElsewhere(`https://www.google.com/r?${filler}&u=https://evil.example/`)).toBe(true);
  });

  it("counts a value that is still encoded after five decodings", () => {
    let v = "//evil.example/";
    for (let i = 0; i < 7; i++) v = encodeURIComponent(v);
    expect(forwardsElsewhere(`https://www.google.com/r?u=${v}`)).toBe(true);
    expect(forwardsElsewhere("https://www.google.com/r?u=%25252F%25252Fevil.example")).toBe(true);
  });

  for (const target of ["https://192.0.2.1/", "//192.0.2.1/", "http://3221225985/", "http://[2001:db8::1]/", "https://b\u0435ispiel.example/", "https://xn--bispiel-uhf.example/"]) {
    it(`counts an address with any host: ${target}`, () => {
      expect(forwardsElsewhere(`https://www.google.com/r?u=${encodeURIComponent(target)}`)).toBe(true);
    });
  }

  it("still counts a host with a file-like ending elsewhere, or with a further host part", () => {
    expect(forwardsElsewhere("https://www.google.com/go/www.evil.md")).toBe(true);
    expect(forwardsElsewhere("https://www.google.com/go/evil.md/login")).toBe(true);
    expect(forwardsElsewhere("https://www.google.com/r?u=evil.md")).toBe(true);
    expect(forwardsElsewhere("https://www.google.com/r?u=https://evil.md/")).toBe(true);
    expect(forwardsElsewhere("https://www.google.com/?utm_source=x&next=https://evil.example/")).toBe(true);
    // Other endings in the last part of the path, and parameters that only start like a campaign tag.
    expect(forwardsElsewhere("https://www.google.com/v/clip.mov")).toBe(true);
    expect(forwardsElsewhere("https://www.google.com/get/archive.zip")).toBe(true);
    expect(forwardsElsewhere("https://www.google.com/?utm_redirect=evil.example")).toBe(true);
    expect(forwardsElsewhere("https://www.google.com/?utm_target=https://evil.example/")).toBe(true);
    for (const tag of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id"]) {
      expect(forwardsElsewhere(`https://www.google.com/?${tag}=news.example`), tag).toBe(false);
    }
  });

  it("reads an address behind invisible format or control characters", () => {
    for (const mark of ["\u202e", "\u200b", "\u2066", "\u0001"]) {
      expect(forwardsElsewhere(`https://www.google.com/r?u=${encodeURIComponent(`${mark}https://evil.example/`)}`), JSON.stringify(mark)).toBe(true);
    }
  });

  it("counts an @ in a value without a scheme", () => {
    expect(forwardsElsewhere("https://www.google.com/r?u=good.example@evil.example")).toBe(true);
  });

  it("tells sites on one platform apart", () => {
    expect(forwardsElsewhere("https://a.github.io/r?u=https://b.github.io/")).toBe(true);
    expect(forwardsElsewhere("https://a.github.io/r?u=https://a.github.io/next")).toBe(false);
  });

  it("does not take a lone percent sign for an encoding", () => {
    expect(forwardsElsewhere("https://www.google.com/search?q=100%")).toBe(false);
  });

  it("stays quick on a link with very many short path parts, and counts it", () => {
    const url = `https://www.google.com/${"a/".repeat(2000)}`;
    const t = performance.now();
    expect(forwardsElsewhere(url)).toBe(true);
    // About 0.1 ms; building every part first took over 30 ms.
    expect(performance.now() - t).toBeLessThan(10);
  });

  it("stays quick on a long link", () => {
    const url = `https://www.google.com/${"a/".repeat(1000)}?${"x=1&".repeat(1000)}`;
    const t = performance.now();
    forwardsElsewhere(url);
    expect(performance.now() - t).toBeLessThan(500);
  });
});
