import { afterEach, describe, expect, it, vi } from "vitest";
import { fuse } from "@/lib/analyzers/fusion";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { getDict } from "@/i18n";
import { agentVerdict } from "@/lib/mcp/agent-verdict";
import type { Report } from "@/lib/scan";
import { signalText } from "@/lib/signal-text";
import { sightings } from "@/lib/trends/store";
import { ADVISORY_TEXT, ADVISORY_URL, advisoryFor, listsChecked, webRiskAdvisory, webRiskInUse } from "@/lib/webrisk-advisory";

// Google's "User warnings" guidelines for Web Risk (docs.cloud.google.com/web-risk/docs/user-warnings).

const intel = (sources: { name: string; status: "hit" | "clean"; detail?: string }[], extra: LayerResult["signals"] = []): LayerResult => ({
  layer: "intel",
  status: "ok",
  ms: 1,
  signals: [
    ...sources.filter((s) => s.status === "hit" && s.name === "Google Web Risk").map((s) => ({ ...signal("intel", "webrisk_hit", 5, { type: s.detail ?? "" }), override: "malicious" as const })),
    ...extra,
  ],
  data: { sources },
});
const webRiskOnly = [intel([{ name: "Google Web Risk", status: "hit", detail: "SOCIAL_ENGINEERING" }, { name: "URLhaus", status: "clean" }])];
const urlhausHit = { ...signal("intel", "urlhaus_hit", 5, { threat: "malware" }), override: "malicious" as const };

afterEach(() => vi.unstubAllEnvs());

describe("Web Risk warnings", () => {
  it("marks a dangerous verdict that rests on Web Risk alone, and only that", () => {
    expect(fuse(webRiskOnly)).toMatchObject({ verdict: "dangerous", restsOnWebRisk: true });
    // Another source would make it dangerous on its own: the verdict is Mailharpoon's.
    const both = [intel([{ name: "Google Web Risk", status: "hit", detail: "MALWARE" }, { name: "URLhaus", status: "hit" }], [urlhausHit])];
    expect(fuse(both).verdict).toBe("dangerous");
    expect(fuse(both).restsOnWebRisk).toBeUndefined();
    expect(fuse([intel([{ name: "URLhaus", status: "hit" }], [urlhausHit])]).restsOnWebRisk).toBeUndefined();
  });

  it("gives learn-more links by threat type and Google's attribution, only for Web Risk matches", () => {
    expect(webRiskAdvisory(webRiskOnly)).toEqual({
      type: "SOCIAL_ENGINEERING",
      learnMore: "https://www.antiphishing.org",
      attribution: { text: "Advisory provided by Google", url: "https://cloud.google.com/web-risk/docs/advisory" },
    });
    expect(ADVISORY_TEXT).toBe("Advisory provided by Google");
    expect(ADVISORY_URL).toBe("https://cloud.google.com/web-risk/docs/advisory");
    expect(advisoryFor("MALWARE").learnMore).toBe("https://developers.google.com/search/docs/advanced/security/malware");
    expect(advisoryFor("UNWANTED_SOFTWARE").learnMore).toBe("https://www.google.com/about/company/unwanted-software-policy.html");
    expect(webRiskAdvisory([intel([{ name: "URLhaus", status: "hit" }], [urlhausHit])])).toBeNull();
    // A message carries it through its checked links.
    const links: LayerResult = { layer: "links", status: "ok", ms: 1, signals: [], data: [{ url: "https://x.test/", domain: "x.test", score: 98, verdict: "dangerous", top: [], webRisk: "MALWARE" }] };
    expect(webRiskAdvisory([links])?.type).toBe("MALWARE");
  });

  it("words the reason as a suspicion in both languages", () => {
    const s = { ...signal("intel", "webrisk_hit", 5, { type: "SOCIAL_ENGINEERING" }), override: "malicious" as const };
    expect(signalText(getDict("en"), s)).toMatch(/possibly dangerous/);
    expect(signalText(getDict("de"), s)).toMatch(/möglicherweise gefährlich/);
    for (const l of ["de", "en"] as const) {
      const r = getDict(l).report;
      expect(r.likelyDangerous).toMatch(l === "de" ? /^Wahrscheinlich/ : /^Likely/);
      expect(r.sourceListed).toBe(l === "de" ? "GELISTET" : "LISTED");
      for (const text of [...Object.values(r.webRiskLead.url), ...Object.values(r.webRiskLead.message), ...Object.values(r.webRisk.types)]) expect(text).toMatch(/mögliche|möglicherweise|suspected|may/);
      // Each threat type has its own lead, and only phishing is called a scam site.
      for (const kind of ["url", "message"] as const) {
        expect(Object.keys(r.webRiskLead[kind]).sort()).toEqual(["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"]);
        expect(r.webRiskLead[kind].MALWARE).toMatch(l === "de" ? /Schadsoftware/ : /malware/);
        expect(r.webRiskLead[kind].UNWANTED_SOFTWARE).toMatch(l === "de" ? /unerwünschte Software/ : /unwanted software/);
        for (const t of ["MALWARE", "UNWANTED_SOFTWARE"]) expect(r.webRiskLead[kind][t]).not.toMatch(/Betrug|scam/i);
      }
    }
  });

  it("MCP: qualifies the summary and adds the advisory when Web Risk alone decides", () => {
    const input = { depth: "deep" as const, locale: "en" as const, checkedUrl: "https://x.test/", domain: "x.test" };
    const v = agentVerdict({ ...input, result: fuse(webRiskOnly), layers: webRiskOnly });
    expect(v.decision).toBe("deny");
    expect(v.summary).toMatch(/^Likely dangerous .*suspected scam site/);
    expect(v.advisory?.attribution).toEqual({ text: ADVISORY_TEXT, url: ADVISORY_URL });
    const malware = [intel([{ name: "Google Web Risk", status: "hit", detail: "MALWARE" }])];
    expect(agentVerdict({ ...input, result: fuse(malware), layers: malware }).summary).toMatch(/^Likely dangerous .*may host malware/);
    expect(agentVerdict({ ...input, locale: "de", result: fuse(malware), layers: malware }).summary).toMatch(/möglicherweise Schadsoftware.*nichts herunterladen/);
    expect(agentVerdict({ ...input, result: fuse(malware), layers: malware }).summary).toMatch(/do not download anything/);
    const unwanted = [intel([{ name: "Google Web Risk", status: "hit", detail: "UNWANTED_SOFTWARE" }])];
    expect(agentVerdict({ ...input, result: fuse(unwanted), layers: unwanted }).summary).toMatch(/unwanted software\. Do not open it and do not install anything/);
    const other = [intel([{ name: "URLhaus", status: "hit" }], [urlhausHit])];
    const w = agentVerdict({ ...input, result: fuse(other), layers: other });
    expect(w.summary).toMatch(/^Dangerous/);
    expect(w.advisory).toBeUndefined();
  });

  it("names the threat lists a check asked, without results, and leaves out the ones not asked", () => {
    const layers: LayerResult[] = [
      { layer: "intel", status: "ok", ms: 1, signals: [], data: { sources: [{ name: "Google Web Risk", status: "skipped" }, { name: "URLhaus", status: "clean" }, { name: "Quad9", status: "error" }] } },
    ];
    expect(listsChecked(layers)).toEqual(["URLhaus", "Quad9"]);
    // Held back by the daily budget: still named, so a used-up budget cannot be read from the answer.
    const budget: LayerResult[] = [{ layer: "intel", status: "ok", ms: 1, signals: [], data: { sources: [{ name: "Google Web Risk", status: "skipped", detail: "daily limit" }, { name: "URLhaus", status: "clean" }] } }];
    expect(listsChecked(budget)).toEqual(["Google Web Risk", "URLhaus"]);
    expect(listsChecked([{ ...budget[0], data: { sources: [{ name: "Google Web Risk", status: "error" }] } }])).toEqual(["Google Web Risk"]);
    expect(listsChecked([])).toEqual([]);
    const input = { depth: "deep" as const, locale: "en" as const, checkedUrl: "https://x.test/", domain: "x.test" };
    expect(agentVerdict({ ...input, result: fuse(webRiskOnly), layers: webRiskOnly }).lists_checked).toEqual(["Google Web Risk", "URLhaus"]);
    expect(agentVerdict({ ...input, result: fuse(layers), layers }).lists_checked).toEqual(["URLhaus", "Quad9"]);
  });

  it("does not keep a verdict that rests on Web Risk in the list of dangerous domains", () => {
    const base = {
      id: "x",
      mode: "url",
      scannedAt: "",
      layers: [],
      durationMs: 1,
      version: "2",
      target: { href: "https://a.example-phish.top/", hostname: "a.example-phish.top", unicodeHost: "a.example-phish.top", registrable: "example-phish.top", scheme: "https", isIp: false },
    };
    const result = { probability: 0.98, score: 98, verdict: "dangerous", confidence: "high", topSignals: [], logit: 5 };
    expect(sightings({ ...base, result: { ...result, restsOnWebRisk: true } } as unknown as Report)).toEqual([]);
    expect(sightings({ ...base, result } as unknown as Report)).toHaveLength(1);
    const message = { ...base, mode: "message", target: undefined, result: { ...result, verdict: "suspicious" } };
    const link = { url: "https://b.example-phish.top/", domain: "b-phish.top", score: 98, verdict: "dangerous", top: [] };
    expect(sightings({ ...message, links: [{ ...link, webRisk: "SOCIAL_ENGINEERING", restsOnWebRisk: true }] } as unknown as Report)).toEqual([]);
    expect(sightings({ ...message, links: [link] } as unknown as Report)).toHaveLength(1);
  });

  it("shows Google's protection notice word for word while Web Risk is used", () => {
    expect(getDict("en").hero.protectionNotice).toBe(
      "Google works to provide the most accurate and up-to-date information about unsafe web resources. However, Google cannot guarantee that its information is comprehensive and error-free: some risky sites may not be identified, and some safe sites may be identified in error.",
    );
    expect(webRiskInUse({})).toBe(false);
    expect(webRiskInUse({ GOOGLE_WEB_RISK_KEY: " " })).toBe(false);
    expect(webRiskInUse({ GOOGLE_WEB_RISK_KEY: "k" })).toBe(true);
  });
});
