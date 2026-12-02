import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import parity from "@/lib/model/page-parity.json";
import { pageFeatures, PAGE_FEATURE_NAMES } from "@/lib/analyzers/page-features";
import { analyzePageModel, PAGE_MODEL_MAX, predictPage } from "@/lib/analyzers/page-model";
import { emptyPageData, inspectHtml, type PageData } from "@/lib/analyzers/page";
import type { LayerResult } from "@/lib/analyzers/types";
import { parseTarget } from "@/lib/analyzers/url";

// Python (ml/page_features.py, ml/train_page.py) wrote features and probabilities for the pages in
// ml/page-fixtures; the TypeScript twin must reproduce both.
const rows = parity as { file: string; url: string; features: number[]; p: number }[];
const html = (file: string) => readFileSync(path.join(process.cwd(), "ml", "page-fixtures", file), "utf8");

describe("python/typescript parity, page model", () => {
  it.each(rows.map((r, i) => [`${r.file} @ ${r.url || "(no url)"} #${i}`, r] as const))("%s", (_name, r) => {
    const x = pageFeatures(html(r.file), r.url);
    PAGE_FEATURE_NAMES.forEach((name, i) => expect(x[i], name).toBeCloseTo(r.features[i], 5));
    expect(predictPage(x).probability).toBeCloseTo(r.p, 5);
  });
});

describe("page model layer", () => {
  const t = parseTarget("http://secure-login-update.example.top/paypal/");
  const layer = (file: string): LayerResult<PageData> => {
    const data = emptyPageData(t.href, t.registrable);
    inspectHtml(html(file), t.href, t, data);
    return { layer: "page", status: "ok", ms: 0, signals: [], data };
  };

  it("reads the features the page check computed", () => {
    const r = analyzePageModel(layer("fake-login.html"));
    expect(r.status).toBe("ok");
    expect(r.signals[0].id).toBe("ml_page");
    expect(r.signals[0].weight).toBeLessThanOrEqual(PAGE_MODEL_MAX);
  });

  it("calls an ordinary club page ordinary", () => {
    const club = parseTarget("https://www.tv-musterstadt.de/");
    const data = emptyPageData(club.href, club.registrable);
    inspectHtml(html("club.html"), club.href, club, data);
    const r = analyzePageModel({ layer: "page", status: "ok", ms: 0, signals: [], data });
    expect(r.signals[0].id).toBe("ml_page_ordinary");
  });

  it("stays out when no page was loaded", () => {
    const data = { ...emptyPageData(t.href, t.registrable), fetched: false };
    expect(analyzePageModel({ layer: "page", status: "error", ms: 0, signals: [], data }).status).toBe("skipped");
  });
});
