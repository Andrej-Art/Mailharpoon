import { describe, expect, it } from "vitest";
import { fuse, withEvidence } from "@/lib/analyzers/fusion";
import { getDict } from "@/i18n";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { agentVerdict } from "@/lib/mcp/agent-verdict";

// A threat list that is set up but could not be asked counts as "not checked", never as "safe".
const page: LayerResult = { layer: "page", status: "ok", ms: 1, signals: [], data: { fetched: true, status: 200, content: true } };
const intel = (webRisk: "clean" | "error" | "skipped"): LayerResult => ({
  layer: "intel",
  status: "ok",
  ms: 1,
  signals: [],
  data: { sources: [{ name: "Google Web Risk", status: webRisk }, { name: "URLhaus", status: "clean" }] },
});
const input = { depth: "deep" as const, locale: "en" as const, checkedUrl: "https://small-shop.example/", domain: "small-shop.example" };
const verdictFor = (layers: LayerResult[]) => agentVerdict({ ...input, result: fuse(layers), layers });

describe("Web Risk not checked", () => {
  it("does not allow an unknown page when Web Risk could not be asked", () => {
    expect(verdictFor([intel("clean"), page])).toMatchObject({ decision: "allow", complete: true });
    const v = verdictFor([intel("error"), page]);
    expect(v).toMatchObject({ decision: "ask", complete: false });
    expect(v.summary).toMatch(/not every threat list could be asked/);
  });

  it("treats an installation without Web Risk as before", () => {
    expect(verdictFor([intel("skipped"), page])).toMatchObject({ decision: "allow", complete: true });
  });

  it("keeps allow for a site its reputation clears", () => {
    const reputation: LayerResult = { layer: "reputation", status: "ok", ms: 1, signals: [signal("reputation", "tranco_rank", -3.5, { rank: 1000 })] };
    expect(verdictFor([intel("error"), page, reputation]).decision).toBe("allow");
  });
});

describe("Web Risk not checked: verdict on the website and in the report", () => {
  it("gives no verdict instead of safe, unless the reputation clears the site", () => {
    const layers = [intel("error"), page];
    expect(withEvidence(fuse(layers), layers, "https://small-shop.example/")).toMatchObject({ verdict: "unknown", listsUnchecked: true });
    expect(withEvidence(fuse([intel("clean"), page]), [intel("clean"), page], "https://small-shop.example/").verdict).toBe("safe");
    expect(withEvidence(fuse([intel("skipped"), page]), [intel("skipped"), page], "https://small-shop.example/").verdict).toBe("safe");
    const reputation: LayerResult = { layer: "reputation", status: "ok", ms: 1, signals: [signal("reputation", "tranco_rank", -3.5, { rank: 1000 })] };
    const cleared = [intel("error"), page, reputation];
    expect(withEvidence(fuse(cleared), cleared, "https://small-shop.example/").verdict).toBe("safe");
  });

  it("leaves evidence for suspicious or dangerous as found", () => {
    const bad = [intel("error"), { ...page, signals: [signal("page", "password_field", 2.5)] }, { layer: "brand", status: "ok", ms: 1, signals: [signal("brand", "brand_login_mismatch", 3)] } as LayerResult];
    expect(withEvidence(fuse(bad), bad, "https://small-shop.example/").verdict).not.toBe("unknown");
  });

  it("MCP: the reported verdict of a deep check asks with the lists summary", () => {
    const layers = [intel("error"), page];
    const v = agentVerdict({ ...input, result: withEvidence(fuse(layers), layers, input.checkedUrl), layers });
    expect(v).toMatchObject({ decision: "ask", complete: false, verdict: "unknown" });
    expect(v.summary).toMatch(/not every threat list could be asked/);
  });

  it("has a lead for the report in both languages", () => {
    expect(getDict("en").report.listsUncheckedLead).toMatch(/could not ask every threat list/);
    expect(getDict("de").report.listsUncheckedLead).toMatch(/nicht jede Warnliste abfragen/);
  });
});
