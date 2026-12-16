import type { Verdict } from "@/lib/analyzers/fusion";

/**
 * The sentence above or instead of the reasons. Without a verdict it always says so, also next to
 * the signals that were found: "nothing notable" or a lone "lowers the risk" would read as safe.
 */
export function whyNote(verdict: Verdict | undefined, signalCount: number, done: boolean, r: { noEvidence: string; noVerdict: string }): string | null {
  if (done && verdict === "unknown") return r.noVerdict;
  if (signalCount > 0) return null;
  return done ? r.noEvidence : "…";
}
