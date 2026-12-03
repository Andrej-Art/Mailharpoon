// Page model: a small gradient-boosted tree model (ml/train_page.py) that judges the content of the
// loaded page as a whole: forms and what they ask for, where they send data, links and resources,
// brands named on the page against the site, metadata and navigation of a real website, and the
// script tricks of phishing kits. It reads the features the page check already computed
// (page-features.ts) and adds one signal in its own layer, so the fusion caps it like any layer.
import model from "@/lib/model/page-model.json";
import { rawScoreWith, sigmoid, type TreeModel } from "./domain-model";
import type { PageData } from "./page";
import { PAGE_FEATURE_NAMES } from "./page-features";
import type { RenderData } from "./render";
import { signal, type LayerResult } from "./types";

type PageTreeModel = Pick<TreeModel, "baseline" | "trees"> & { version: number; features: string[] };
const M = model as unknown as PageTreeModel;

// The model's logit is damped before it enters the fusion. On its own it may make a page
// "suspicious" (PRIOR -1 + 1.6 = 65 %), never "dangerous"; that needs a second piece of evidence.
// A clearly ordinary page may lower the score by up to 3 log-odds units. Scale and lower bound were
// tuned on held-out links of the second crawl (2026-12-03); the upper bound stays.
export const PAGE_MODEL_SCALE = 0.8;
export const PAGE_MODEL_MAX = 1.6;
export const PAGE_MODEL_MIN = -3.0;

export interface PageModelData {
  probability: number;
  /** Which document the model read: the DOM after the browser ran the scripts, or the fetched HTML. */
  source: "rendered" | "fetched";
}

export function predictPage(x: number[]): { probability: number; logit: number } {
  if (x.length !== M.features.length) throw new Error("page model: feature count");
  const logit = rawScoreWith(M, x);
  return { probability: sigmoid(logit), logit };
}

export const pageModelReady = () => M.trees.length > 0 && M.features.length === PAGE_FEATURE_NAMES.length && M.features.every((f, i) => f === PAGE_FEATURE_NAMES[i]);

export function analyzePageModel(page?: LayerResult<PageData>, render?: LayerResult<RenderData>): LayerResult<PageModelData> {
  const start = Date.now();
  const P = "pagemodel" as const;
  if (!pageModelReady()) return { layer: P, status: "skipped", ms: 0, signals: [], note: "unavailable" };
  const rendered = render?.status === "ok" ? render.data?.page.modelFeatures : null;
  const fetched = page?.status === "ok" && page.data?.fetched ? page.data.modelFeatures : null;
  const x = rendered ?? fetched;
  if (!x) return { layer: P, status: "skipped", ms: 0, signals: [], note: "no_page" };
  const { probability, logit } = predictPage(x);
  const w = Math.max(PAGE_MODEL_MIN, Math.min(PAGE_MODEL_MAX, logit * PAGE_MODEL_SCALE));
  const p = Math.round(probability * 100);
  return {
    layer: P,
    status: "ok",
    ms: Date.now() - start,
    signals: [signal(P, w >= 0 ? "ml_page" : "ml_page_ordinary", Number(w.toFixed(2)), { p })],
    data: { probability, source: rendered ? "rendered" : "fetched" },
  };
}
