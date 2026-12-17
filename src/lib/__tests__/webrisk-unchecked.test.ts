import { describe, expect, it } from "vitest";
import { fuse } from "@/lib/analyzers/fusion";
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
    const reputation: LayerResult = { layer: "reputation", status: "ok", ms: 1, signals: [signal("reputation", "tranco_rank", -2.5, { rank: 50 })] };
    expect(verdictFor([intel("error"), page, reputation]).decision).toBe("allow");
  });
});
