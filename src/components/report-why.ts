import type { Verdict } from "@/lib/analyzers/fusion";
import { notEvaluated } from "@/lib/analyzers/types";

/**
 * The sentence above or instead of the reasons. Without a verdict it always says so, also next to
 * the signals that were found: "nothing notable" or a lone "lowers the risk" would read as safe.
 */
export function whyNote(verdict: Verdict | undefined, signalCount: number, done: boolean, r: { noEvidence: string; noVerdict: string }): string | null {
  if (done && verdict === "unknown") return r.noVerdict;
  if (signalCount > 0) return null;
  return done ? r.noEvidence : "…";
}

/** Whether to say that the page was there but could not be evaluated: what the browser showed, or the fetched page without one. */
export function saysNotEvaluable(layers: readonly { layer: string; status: string; note?: string }[]): boolean {
  const of = (name: string) => layers.find((l) => l.layer === name);
  return notEvaluated(of("render")?.note) || (notEvaluated(of("page")?.note) && of("render")?.status !== "ok");
}
