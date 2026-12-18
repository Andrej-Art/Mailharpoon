// The shape of a weekly evaluation result (ml/eval-history/*.json, latest.json on the branch
// eval-data). The site reads latest.json at render time from that branch, so every value is
// checked before it is shown; the publish job of weekly-eval.yml checks the same before it pushes.
import { z } from "zod";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const rate = z.number().min(0).max(1);
const count = z.number().int().min(1).max(100_000);

const metric = z.strictObject({
  threshold: z.union([z.literal(35), z.literal(50), z.literal(70)]),
  recall: rate,
  fpr: rate,
});

/** One row per threshold; 35 and 70 must be there, because the pages show those two verdict boundaries. */
const metrics = z
  .array(metric)
  .min(2)
  .max(3)
  .refine((rows) => new Set(rows.map((r) => r.threshold)).size === rows.length, "duplicate threshold")
  .refine((rows) => [35, 70].every((t) => rows.some((r) => r.threshold === t)), "thresholds 35 and 70 required");

/** A calendar day that exists and is not after `today`. */
const day = (today: () => Date) =>
  z
    .string()
    .regex(DAY)
    .refine((d) => {
      const parsed = new Date(`${d}T00:00:00Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === d;
    }, "not a calendar day")
    .refine((d) => d <= today().toISOString().slice(0, 10), "date in the future");

/**
 * Where the links of a run came from. Kept generic, so that a list or feed can be replaced
 * without changing the schema: a short name, the day it was loaded, how many entries it had and,
 * for a downloaded file, its SHA-256.
 */
const sourceEntry = (today: () => Date) =>
  z.strictObject({
    name: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
    id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).optional(),
    date: day(today),
    entries: z.number().int().min(0).max(10_000_000),
    sha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  });

/** Counts of the robots.txt phase for one set of ordinary websites (scripts/eval-weekly.mts). */
const n = z.number().int().min(0).max(100_000);
const robotsCounts = z
  .strictObject({
    drawn: n,
    disallowed: n,
    opened: n,
    "unreachable:dns": n,
    "unreachable:connection": n,
    "unreachable:timeout": n,
    "unreachable:5xx": n,
    "unreachable:content": n,
  })
  // Every drawn website is either opened, disallowed or not answering.
  .refine(
    (c) => c.opened + c.disallowed + c["unreachable:dns"] + c["unreachable:connection"] + c["unreachable:timeout"] + c["unreachable:5xx"] + c["unreachable:content"] === c.drawn,
    "robots counts do not add up to drawn",
  );

export const evalResultSchema = (today: () => Date = () => new Date()) =>
  z.strictObject({
    date: day(today),
    /** Which legitimate websites the false alarm rate is measured on; absent before robots.txt was respected. */
    population: z.literal("robots-allowed-v1").optional(),
    sample: z.strictObject({ phishing: count, legitimate: count }),
    metrics,
    candidate: metrics.optional(),
    platform: z
      .strictObject({
        n: z.number().int().min(0).max(100_000),
        suspicious: rate,
        dangerous: rate,
      })
      .optional(),
    /** The legitimate list and the phishing source of the run (from the data-branch build on). */
    sources: z.strictObject({ legitimate: sourceEntry(today), phishing: sourceEntry(today) }).optional(),
    /** What the robots.txt phase drew, excluded and opened, per set (with population "robots-allowed-v1"). */
    robots: z.strictObject({ legit: robotsCounts, platform: robotsCounts }).optional(),
  })
  .refine((r) => (r.population === undefined) === (r.robots === undefined), "population and robots go together")
  // A scan can fail after robots.txt allowed the website, so a set may have fewer rows than opened pages.
  .refine((r) => !r.robots || r.sample.legitimate <= r.robots.legit.opened, "more legitimate rows than websites opened")
  .refine((r) => !r.robots || !r.platform || r.platform.n <= r.robots.platform.opened, "more platform rows than pages opened");

export type EvalResult = z.infer<ReturnType<typeof evalResultSchema>>;

/** The checked result, or null with the first problem when the data does not fit. */
export function parseEvalResult(data: unknown, today?: () => Date): { ok: true; value: EvalResult } | { ok: false; error: string } {
  const r = evalResultSchema(today).safeParse(data);
  if (r.success) return { ok: true, value: r.data };
  const first = r.error.issues[0];
  return { ok: false, error: `${first.path.join(".") || "(root)"}: ${first.message}` };
}
