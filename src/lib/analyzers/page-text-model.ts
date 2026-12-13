// Page text model: TF-IDF over the page's building blocks (page-text.ts) and logistic regression,
// trained in ml/train_page_text.py. This file recomputes exactly what scikit-learn does
// (token pairs, sublinear tf, idf, L2 norm, linear weights); src/lib/__tests__/page-text.test.ts
// checks it against probabilities Python computed for the same tokens.
// Without a trained model (version 0) the model is off and the page model works alone.
import model from "@/lib/model/page-text-model.json";

export interface TextModel {
  version: number;
  intercept: number;
  terms: string[];
  idf: number[];
  coef: number[];
}
const M = model as unknown as TextModel;

const indexes = new WeakMap<TextModel, Map<string, number>>();
function lookup(m: TextModel) {
  let idx = indexes.get(m);
  if (!idx) indexes.set(m, (idx = new Map(m.terms.map((t, i) => [t, i]))));
  return idx;
}

export const pageTextModelReady = () => M.version > 0 && M.terms.length > 0 && M.terms.length === M.idf.length && M.terms.length === M.coef.length;

/**
 * Share of the page text model in the page model's log-odds (0 = page model alone, the default).
 * The live check of 2026-12-13 (scripts/eval-page-text.mts, 519 links) found every share worse
 * than none: the text model, trained on PhreshPhish, flagged a third of ordinary and platform pages.
 * Override with PAGE_TEXT_MIX=0..1 to measure.
 */
export const PAGE_TEXT_MIX = 0;
export function pageTextMix(): number {
  const raw = process.env.PAGE_TEXT_MIX;
  const v = Number(raw);
  return raw && Number.isFinite(v) && v >= 0 && v <= 1 ? v : PAGE_TEXT_MIX;
}

/** Whether a scan should compute the page text model at all (mixed in, or scored for a live check). */
export const pageTextWanted = () => pageTextModelReady() && (pageTextMix() > 0 || process.env.MH_PAGE_TEXT_SCORE === "1");

/** Log-odds of phishing for a page's tokens, or null without a model or without tokens. */
export function pageTextLogit(tokens: string): number | null {
  return pageTextModelReady() && tokens ? scoreTokens(M, tokens) : null;
}

/** TF-IDF (tokens and token pairs, sublinear tf, L2 norm) and the linear weights, as in scikit-learn. */
export function scoreTokens(m: TextModel, tokens: string): number {
  const idx = lookup(m);
  const t = tokens.split(" ").filter(Boolean);
  const counts = new Map<number, number>();
  const add = (g: string) => {
    const i = idx.get(g);
    if (i !== undefined) counts.set(i, (counts.get(i) ?? 0) + 1);
  };
  for (let k = 0; k < t.length; k++) {
    add(t[k]);
    if (k + 1 < t.length) add(`${t[k]} ${t[k + 1]}`);
  }
  let norm = 0;
  let dot = 0;
  for (const [i, c] of counts) {
    const x = (1 + Math.log(c)) * m.idf[i];
    norm += x * x;
    dot += x * m.coef[i];
  }
  return m.intercept + (norm > 0 ? dot / Math.sqrt(norm) : 0);
}
