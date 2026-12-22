import { describe, expect, it } from "vitest";
import { challengeFlags, headersReserved, metaReserved, paywallFlag } from "@/lib/analyzers/page-flags";

// The single expression the flag stood for; the flag must agree with it on any input.
const CHALLENGE_SCRIPT =
  /<(?:script|iframe)\b[^>]{0,1000}\bsrc[ \t]*=[ \t]*["']?[^"'\s>]{0,300}(?:google\.com\/recaptcha|recaptcha\.net|hcaptcha\.com|challenges\.cloudflare\.com|\/cdn-cgi\/challenge-platform|arkoselabs\.com|funcaptcha\.com)/i;
const PAYWALL_SCRIPT = /<script\b[^>]{0,1000}\bsrc[ \t]*=[ \t]*["']?[^"'\s>]{0,300}(?:tinypass\.com|cdn\.piano\.io)/i;
const PIECES = ["<script", "<SCRIPT", "<iframe", "<scripts", " ", "\n", ">", " src=", ' src="', " src='", " data-src=", "src", "=", '"', "'", "x",
  "recaptcha.net", "hcaptcha.com", "cdn.piano.io", "tinypass.com", "/cdn-cgi/challenge-platform", "a".repeat(400), "b".repeat(990)];
function rng(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x80000000;
  };
}

describe("page flags for feature collection", () => {
  it("reservations in the headers, whatever the type of the answer", () => {
    expect(headersReserved({ "x-robots-tag": "noai, noimageai" })).toBe(true);
    expect(headersReserved({ "X-Robots-Tag": "noindex" })).toBe(false);
    expect(headersReserved({ "tdm-reservation": "1" })).toBe(true);
    expect(headersReserved({ "tdm-reservation": "0" })).toBe(false);
    expect(headersReserved({})).toBe(false);
  });

  it("reservations in meta tags, also without quotes", () => {
    expect(metaReserved('<meta name="robots" content="noai">')).toBe(true);
    expect(metaReserved("<meta name=robots content=noimageai>")).toBe(true);
    expect(metaReserved('<meta content="noai" name="GPTBot">')).toBe(true);
    expect(metaReserved('<meta name="tdm-reservation" content="1">')).toBe(true);
    expect(metaReserved('<meta name="description" content="we say noai here">')).toBe(false);
    expect(metaReserved("<p>noai</p>")).toBe(false);
  });

  it("challenge script and visible captcha by structure, not by a word", () => {
    expect(challengeFlags('<script src="https://www.google.com/recaptcha/api.js?render=KEY"></script>')).toEqual({ script: true, visibleCaptcha: false });
    expect(challengeFlags('<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script>')).toEqual({ script: true, visibleCaptcha: false });
    expect(challengeFlags("<script>window._cf_chl_opt={}</script>").script).toBe(true);
    expect(challengeFlags('<form><div class="g-recaptcha" data-sitekey="x"></div></form>')).toEqual({ script: false, visibleCaptcha: true });
    expect(challengeFlags("<p>Bitte lösen Sie das Captcha.</p>")).toEqual({ script: false, visibleCaptcha: false });
    expect(challengeFlags("<iframe src=https://challenges.cloudflare.com/turnstile/v0/x></iframe>").script).toBe(true);
    expect(challengeFlags("<script\n  async\n  src='https://js.hcaptcha.com/1/api.js'></script>").script).toBe(true);
    expect(challengeFlags('<script data-x="1" src="https://cdn.example.com/app.js"></script><p>recaptcha.net</p>').script).toBe(false);
    expect(challengeFlags('<img src="https://www.google.com/recaptcha/x.png">').script).toBe(false);
    expect(challengeFlags('<script data-src="x" src="https://www.recaptcha.net/recaptcha/api.js"></script>').script).toBe(true);
  });

  it("paywall by structure, not by a word", () => {
    expect(paywallFlag('<script type="application/ld+json">{"isAccessibleForFree": false}</script>')).toBe(true);
    expect(paywallFlag('<script type="application/ld+json">{"isAccessibleForFree":"False"}</script>')).toBe(true);
    expect(paywallFlag('<script src="https://cdn.tinypass.com/api/tinypass.min.js"></script>')).toBe(true);
    expect(paywallFlag('<script type="application/ld+json">{"isAccessibleForFree": true}</script>')).toBe(false);
    expect(paywallFlag("<p>Kein Paywall-Artikel, frei lesbar.</p>")).toBe(false);
  });

  it("stays linear on long input", () => {
    const t = Date.now();
    challengeFlags("<script ".repeat(30_000));
    metaReserved("<meta ".repeat(40_000));
    paywallFlag("<script ".repeat(30_000));
    expect(Date.now() - t).toBeLessThan(1000);
  });

  it("challenge script agrees with its expression on random input", () => {
    const r = rng(3);
    let found = 0;
    for (let n = 0; n < 5000; n++) {
      const html = Array.from({ length: Math.floor(r() * 30) }, () => PIECES[Math.floor(r() * PIECES.length)]).join("");
      const expected = CHALLENGE_SCRIPT.test(html);
      expect(challengeFlags(html).script, html).toBe(expected);
      if (expected) found++;
    }
    expect(found).toBeGreaterThan(500);
    expect(found).toBeLessThan(4800);
  });

  it("paywall script agrees with its expression on random input", () => {
    const r = rng(5);
    let found = 0;
    for (let n = 0; n < 5000; n++) {
      const html = Array.from({ length: Math.floor(r() * 30) }, () => PIECES[Math.floor(r() * PIECES.length)]).join("");
      const expected = PAYWALL_SCRIPT.test(html);
      expect(paywallFlag(html), html).toBe(expected);
      if (expected) found++;
    }
    expect(found).toBeGreaterThan(200);
  });

  it("reads every script tag in one pass, also when no tag is closed", () => {
    for (const unit of ["<script/src=", "<iframe src=", "<script "]) {
      const html = unit.repeat(Math.ceil(200_000 / unit.length)).slice(0, 200_000);
      const t = Date.now();
      expect(challengeFlags(html).script).toBe(false);
      expect(paywallFlag(html)).toBe(false);
      expect(Date.now() - t).toBeLessThan(200);
    }
  });
});
