import { describe, expect, it } from "vitest";
import { challengeFlags, headersReserved, metaReserved } from "@/lib/analyzers/page-flags";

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
  });

  it("stays linear on long input", () => {
    const t = Date.now();
    challengeFlags("<script ".repeat(30_000));
    metaReserved("<meta ".repeat(40_000));
    expect(Date.now() - t).toBeLessThan(1000);
  });

  it("reads every script tag in one pass, also when no tag is closed", () => {
    for (const unit of ["<script/src=", "<iframe src=", "<script "]) {
      const html = unit.repeat(Math.ceil(200_000 / unit.length)).slice(0, 200_000);
      const t = Date.now();
      expect(challengeFlags(html).script).toBe(false);
      expect(Date.now() - t).toBeLessThan(200);
    }
  });
});
