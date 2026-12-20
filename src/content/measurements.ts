/**
 * Which measured detection rates the pages may show. After the legal review of 20 Dec 2026, the
 * runs whose phishing links came from OpenPhish (all weekly runs and model audits up to then) were
 * taken off the site. A new measurement with freely usable sources replaces them.
 *
 * `null` hides every measured rate and shows `beta.measurementPending` instead. Once the new runs
 * are in `ml/eval-history/` (and the model card audit, if it is redone), set this to the date of
 * the first new run: only runs from that date on are shown, each with date, sample size and its
 * 95 % range, so the old runs stay hidden without deleting them.
 */
export const MEASUREMENTS_FROM = null as string | null;

/** Whether a run or audit of this date (YYYY-MM-DD) may be shown. */
export const showsRun = (date: string) => MEASUREMENTS_FROM !== null && date >= MEASUREMENTS_FROM;
