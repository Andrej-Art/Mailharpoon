import type { Verdict } from "@/lib/analyzers/fusion";
import { notEvaluated, PAGE_BUSY } from "@/lib/analyzers/types";

/**
 * The sentence above or instead of the reasons. Without a verdict it always says so, also next to
 * the signals that were found: "nothing notable" or a lone "lowers the risk" would read as safe.
 */
export function whyNote(verdict: Verdict | undefined, signalCount: number, done: boolean, r: { noEvidence: string; noVerdict: string }): string | null {
  if (done && verdict === "unknown") return r.noVerdict;
  if (signalCount > 0) return null;
  return done ? r.noEvidence : "…";
}

/** What to say when the page was there but could not be evaluated: what the browser showed, or the fetched page without one. */
export function notEvaluableText(layers: readonly { layer: string; status: string; note?: string }[], r: { notEvaluable: string; pageBusy: string }): string | null {
  const of = (name: string) => layers.find((l) => l.layer === name);
  const note = [of("render")?.note, of("render")?.status === "ok" ? undefined : of("page")?.note].find(notEvaluated);
  return note === undefined ? null : note === PAGE_BUSY ? r.pageBusy : r.notEvaluable;
}
