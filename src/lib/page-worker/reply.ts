// What the page worker may answer. The worker reads pages written by others, so its answer is checked like any input:
// known fields only, each of the expected type, before the main thread uses it.
import { z } from "zod";
import { PAGE_FEATURE_NAMES } from "@/lib/analyzers/page-features";
import type { PageData } from "@/lib/analyzers/page-inspect";
import type { Signal } from "@/lib/analyzers/types";

/** No text is longer than the document it comes from (1.5 million characters, safe-fetch.ts and render.ts). */
const text = z.string().max(1_500_000);
const ratio = z.number().min(0).max(1).nullable();
const count = z.number().int().min(0);

const form = z.strictObject({
  action: z.string().max(200), actionDomain: text.nullable(), method: text,
  hasPassword: z.boolean(), hasEmail: z.boolean(), hasCard: z.boolean(), external: z.boolean(),
});

/** The part of PageData that inspectHtml fills. The rest (status, hops, addresses) stays as the main thread knows it. */
const inspected = z.strictObject({
  content: z.boolean(), title: z.string().max(200), description: z.string().max(300), language: text.nullable(),
  forms: z.array(form), pageBrands: z.array(z.string().max(100)),
  externalResourceRatio: ratio, externalLinkRatio: ratio, nullLinkRatio: ratio,
  iframes: count, hiddenIframes: count, scriptsInline: count,
  techniques: z.array(z.string().regex(/^[a-z0-9_]{1,40}$/)), textSample: z.string().max(2500), faviconDomain: text.nullable(),
  modelFeatures: z.array(z.number()).length(PAGE_FEATURE_NAMES.length).nullable(), modelInputFailed: z.boolean().optional(),
  textLogit: z.number().nullable(), textTokens: text.optional(),
  challenge: z.strictObject({ script: z.boolean(), visibleCaptcha: z.boolean() }).optional(), metaReserved: z.boolean().optional(), paywall: z.boolean().optional(),
}) satisfies z.ZodType<Partial<PageData>>;
const FIELDS = Object.keys(inspected.shape) as (keyof PageData)[];

const signal = z.strictObject({
  id: z.string().regex(/^[a-z0-9_]{1,60}$/), layer: z.literal("page"), weight: z.number().min(-10).max(10),
  severity: z.enum(["info", "low", "medium", "high", "critical"]),
  params: z.record(z.string().regex(/^[a-z_]{1,30}$/), z.union([text, z.number()])).optional(),
});

export interface PageReply {
  signals: Signal[];
  data: Partial<PageData>;
}

const OWN = new Set<string>(["fetched", "error", "status", "finalUrl", "finalDomain", "hops", "serverHeader"]);

/** The checked answer, or null when it is not what the worker's own code gives. */
export function checkReply(raw: { signals?: unknown; data?: unknown }): PageReply | null {
  const signals = z.array(signal).max(200).safeParse(raw.signals);
  if (!signals.success || typeof raw.data !== "object" || raw.data === null) return null;
  // The fields the main thread fills itself are never taken from the worker.
  const data = Object.fromEntries(Object.entries(raw.data).filter(([k]) => !OWN.has(k)));
  // Handed on as it came: strict schemas let nothing else through, and a parsed copy would order the fields anew.
  return inspected.safeParse(data).success ? { signals: raw.signals as Signal[], data } : null;
}

/** Every field inspectHtml may fill, for the test that compares them with PageData. */
export const inspectedFields = () => FIELDS;
