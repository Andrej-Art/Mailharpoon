// The latest weekly evaluation (scripts/eval-weekly.mts), shown on the home and methodology pages.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import latest from "../../ml/eval-history/latest.json";
import { parseEvalResult, type EvalResult } from "./eval-schema";

export interface EvalMetric {
  threshold: number;
  recall: number;
  fpr: number;
}

export type LatestEval = { date: string; sample: { phishing: number; legitimate: number }; metrics: EvalMetric[]; candidate?: EvalMetric[] };

/** The copy in the repository: `candidate` holds the scores of a fusion rule tested next to the live one, present from November 2026 on. */
export const latestEval = latest as LatestEval;

// Written by .github/workflows/weekly-eval.yml to the branch eval-data. Fixed in the code on
// purpose (no environment variable): the figures on the site are a statement in our name.
export const EVAL_DATA_URL = "https://raw.githubusercontent.com/Andrej-Art/Mailharpoon/eval-data/latest.json";

/**
 * The newest weekly evaluation: latest.json from the branch eval-data, read at render time and
 * checked against the schema. When it cannot be fetched or does not fit, the copy in the
 * repository is shown.
 */
export async function loadLatestEval(fetchImpl: typeof fetch = fetch): Promise<{ eval: LatestEval; from: "eval-data" | "repository" }> {
  try {
    const res = await fetchImpl(EVAL_DATA_URL, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(10_000) } as RequestInit);
    if (res.ok) {
      const parsed = parseEvalResult(await res.json());
      // The branch must not turn the clock back: an older run than the repository copy is ignored.
      if (parsed.ok && parsed.value.date >= latestEval.date) return { eval: toLatest(parsed.value), from: "eval-data" };
      if (!parsed.ok) console.error(`eval-data latest.json rejected: ${parsed.error}`);
    }
  } catch {}
  return { eval: latestEval, from: "repository" };
}

const toLatest = (r: EvalResult): LatestEval => ({ date: r.date, sample: r.sample, metrics: r.metrics, ...(r.candidate ? { candidate: r.candidate } : {}) });

/** Counts out of the sample per verdict, for both sets: phishing caught, flagged or missed; real sites safe, flagged or wrongly rated dangerous. */
export function evalCounts(e: LatestEval = latestEval) {
  // The two verdict boundaries of the fusion: suspicious from 35, dangerous from 70.
  const at = (threshold: number) => e.metrics.find((m) => m.threshold === threshold)!;
  const { phishing, legitimate } = e.sample;
  const count = (rate: number, n: number) => Math.round(rate * n);
  const caught = count(at(70).recall, phishing);
  const flagged = count(at(35).recall, phishing);
  const falseAlarms = count(at(70).fpr, legitimate);
  const falseFlagged = count(at(35).fpr, legitimate);
  return {
    phishing,
    legitimate,
    caught,
    flagged,
    caughtSuspicious: flagged - caught,
    missed: phishing - flagged,
    falseAlarms,
    falseSuspicious: falseFlagged - falseAlarms,
    legitSafe: legitimate - falseFlagged,
    notDangerous: legitimate - falseAlarms,
  };
}

/**
 * Every stored weekly evaluation, oldest first, read at build time for the methodology page.
 * `population` names which legitimate websites the false alarm rate is measured on; runs without it
 * opened every drawn website, runs with "robots-allowed-v1" only those whose robots.txt lets us in.
 */
export function evalHistory(): { date: string; population?: string; sample?: { phishing: number; legitimate: number }; metrics: EvalMetric[]; candidate?: EvalMetric[] }[] {
  const dir = join(process.cwd(), "ml", "eval-history");
  return readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
}
