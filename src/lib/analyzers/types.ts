export type Layer = "intel" | "reputation" | "lexical" | "brand" | "page" | "pagemodel" | "render" | "visual" | "redirect" | "network" | "ai" | "message" | "sender" | "links" | "wording";

export type Severity = "info" | "low" | "medium" | "high" | "critical";

/**
 * One piece of evidence. `weight` is in log-odds units: positive pushes towards
 * phishing, negative towards legitimate. Text is resolved on the client from
 * `id` + `params` so both locales stay in sync.
 */
export interface Signal {
  id: string;
  layer: Layer;
  weight: number;
  severity: Severity;
  params?: Record<string, string | number>;
  /** Hard verdicts (blacklist hit) bypass the additive model. */
  override?: "malicious" | "benign";
  /** Set on signals that rest on a Google Web Risk match (src/lib/webrisk-advisory.ts). */
  basis?: "webrisk";
  /** Also usual in harmless newsletters and orders: does not make a message "dangerous" by itself (LIMITS in fusion.ts). */
  usual?: true;
  /** A private mail that names a company in its text: the same, with a rule of its own. */
  mention?: true;
  /** The mailing service of a sender with a domain of its own: common also when the text names another company. */
  service?: true;
}

export interface LayerResult<T = unknown> {
  layer: Layer;
  status: "ok" | "skipped" | "error";
  ms: number;
  signals: Signal[];
  data?: T;
  note?: string;
  /** With missedPage: the domain of the page that did not load, when it is another website than the one checked. */
  unseenDomain?: string;
  /** Browser check with reportDocument, when it ended without a page: the HTTP status of the last answer on the way, null when none came. */
  answered?: number | null;
}

export const severityOf = (w: number): Severity =>
  w >= 3 ? "critical" : w >= 1.8 ? "high" : w >= 0.8 ? "medium" : w > 0 ? "low" : "info";

/** Note of a layer that threw: its evidence is missing, so the check is never "safe" (withEvidence). */
export const LAYER_FAILED = "layer_failed";
/** Note of the browser check when the page the visitor ends on did not load: the fetched page does not stand in for it (pageRead). */
export const NOT_LOADED = "not_loaded";
/** Note of a layer that took longer than its limit. */
export const TIMEOUT = "timeout";
/** Whether the browser check ended without the page the visitor ends on. */
export const missedPage = (render: Pick<LayerResult, "note"> | undefined) => render?.note === NOT_LOADED || render?.note === TIMEOUT;
/** Notes of a page that was there but not read: nested too deeply, its reading was stopped, or no worker was free (src/lib/page-worker). */
export const PAGE_TOO_COMPLEX = "page_too_complex";
export const NOT_EVALUABLE = "not_evaluable";
export const PAGE_BUSY = "page_busy";
export const notEvaluated = (note: string | undefined) => note === PAGE_TOO_COMPLEX || note === NOT_EVALUABLE || note === PAGE_BUSY;

export const signal = (layer: Layer, id: string, weight: number, params?: Signal["params"]): Signal => ({
  layer,
  id,
  weight,
  severity: severityOf(weight),
  params,
});
