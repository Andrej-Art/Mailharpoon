// Page model: a small gradient-boosted tree model (ml/train_page.py) that judges the content of the
// loaded page as a whole: forms and what they ask for, where they send data, links and resources,
// brands named on the page against the site, metadata and navigation of a real website, and the
// script tricks of phishing kits. It reads the features the page check already computed
// (page-features.ts) and adds one signal in its own layer, so the fusion caps it like any layer.
// When a page text model is shipped (page-text-model.ts: the page read as building blocks), both
// models are mixed in log-odds before the damping below, so the layer keeps its bounds.
import model from "@/lib/model/page-model.json";
import { rawScoreWith, sigmoid, type TreeModel } from "./domain-model";
import { modelOn } from "./model-switch";
import type { PageData } from "./page";
import { PAGE_FEATURE_NAMES } from "./page-features";
import { pageTextMix } from "./page-text-model";
import type { RenderData } from "./render";
import { LAYER_FAILED, missedPage, notEvaluated, signal, type LayerResult } from "./types";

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
  /** Probability after mixing both models (the page model alone without a text model). */
  probability: number;
  /** The two models on their own, for evaluation. */
  featureProbability: number;
  textProbability: number | null;
  /** Which document the model read: the DOM after the browser ran the scripts, or the fetched HTML. */
  source: "rendered" | "fetched";
}

/** Weight of the pagemodel signal for a (mixed) logit: damped and bounded. */
export const pageModelWeight = (logit: number) => Math.max(PAGE_MODEL_MIN, Math.min(PAGE_MODEL_MAX, logit * PAGE_MODEL_SCALE));

export function predictPage(x: number[]): { probability: number; logit: number } {
  if (x.length !== M.features.length) throw new Error("page model: feature count");
  const logit = rawScoreWith(M, x);
  return { probability: sigmoid(logit), logit };
}

export const pageModelReady = () => M.trees.length > 0 && M.features.length === PAGE_FEATURE_NAMES.length && M.features.every((f, i) => f === PAGE_FEATURE_NAMES[i]);

export function analyzePageModel(page?: LayerResult<PageData>, render?: LayerResult<RenderData>): LayerResult<PageModelData> {
  const start = Date.now();
  const P = "pagemodel" as const;
  if (!modelOn("page")) return { layer: P, status: "skipped", ms: 0, signals: [], note: "disabled" };
  if (!pageModelReady()) return { layer: P, status: "skipped", ms: 0, signals: [], note: "unavailable" };
  const renderedPage = render?.status === "ok" && render.data?.page.modelFeatures ? render.data.page : null;
  const fetchedPage = page?.status === "ok" && page.data?.fetched && page.data.modelFeatures ? page.data : null;
  const doc = renderedPage ?? fetchedPage;
  // A page that was read but gave the model nothing is a missing check, not a page without a model. What the browser
  // showed counts first: if that failed, the fetched page does not stand in for it.
  const read = render?.status === "ok" ? render.data?.page : page?.status === "ok" ? page.data : null;
  if (read?.modelInputFailed || doc?.modelInputFailed) return { layer: P, status: "error", ms: 0, signals: [], note: LAYER_FAILED };
  if (!doc?.modelFeatures) return { layer: P, status: "skipped", ms: 0, signals: [], note: "no_page" };
  const features = predictPage(doc.modelFeatures);
  const text = doc.textLogit ?? null;
  const m = text === null ? 0 : pageTextMix();
  const logit = (1 - m) * features.logit + m * (text ?? 0);
  const probability = sigmoid(logit);
  // The page the visitor ends on did not load or was not read: an ordinary page before it says nothing in its favour,
  // so the model may only raise the score.
  const unseen = render !== undefined && (missedPage(render) || render.note === LAYER_FAILED || notEvaluated(render.note));
  const w = pageModelWeight(logit);
  const p = Math.round(probability * 100);
  return {
    layer: P,
    status: "ok",
    ms: Date.now() - start,
    signals: unseen && w < 0 ? [] : [signal(P, w >= 0 ? "ml_page" : "ml_page_ordinary", Number(w.toFixed(2)), { p })],
    data: { probability, featureProbability: features.probability, textProbability: text === null ? null : sigmoid(text), source: renderedPage ? "rendered" : "fetched" },
  };
}
