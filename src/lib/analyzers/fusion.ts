// Evidence fusion: every signal is a log-odds contribution; the sum passes through a
// sigmoid. Blacklist hits override. Weights are expert-set from the literature and the
// v2 evaluation (see /methodology) – deliberately transparent instead of a black box.
import { sigmoid } from "./domain-model";
import { forwardsElsewhere } from "./forwarding";
import type { PageData } from "./page";
import type { RenderData } from "./render";
import { LAYER_FAILED, missedPage, notEvaluated, type LayerResult, type Signal } from "./types";

/** "unknown": too little was checked to call the link safe (see withEvidence). fuse() never returns it. */
export type Verdict = "safe" | "suspicious" | "dangerous" | "unknown";

export interface Fused {
  probability: number;
  score: number; // 0..100
  verdict: Verdict;
  confidence: "low" | "medium" | "high";
  topSignals: Signal[];
  logit: number;
  /**
   * The verdict is "dangerous" only because of a Google Web Risk match: without it, it would not be.
   * Google's terms then require a qualified warning ("likely dangerous"), see src/lib/webrisk-advisory.ts.
   */
  restsOnWebRisk?: boolean;
  /** "unknown" because a threat list that is set up could not be asked (see withEvidence). */
  listsUnchecked?: boolean;
}

/** A signal that rests on a Google Web Risk match. */
export const fromWebRisk = (s: Signal) => s.id === "webrisk_hit" || s.basis === "webrisk";

// An unknown site with no evidence either way should land clearly in "safe" (~25).
export const PRIOR = -1.0;

// Rejected rule, kept so the report can show why: "dangerous" needs at least one piece of hard evidence, many
// weak hints together reach "suspicious" at most. Weak hints (a young domain, a cheap TLD, an odd
// name) fit a new small business as well, and a red verdict on such a site costs trust.
// Version 2 (2026-11-04): the first version demanded a visible login form and kept only 19 % of
// detected phishing, because most feed links are cloaked or already taken down when scanned. A
// takedown by registry or host and a foreign brand in name or title now count as evidence too.
const ASKS = new Set(["password_field", "card_field", "form_external_action", "form_mailto", "password_over_http"]);
const IMPERSONATES = new Set(["brand_login_mismatch", "visual_brand_mismatch", "brand_in_host", "brand_title_mismatch", "typosquat", "typosquat_subdomain", "favicon_hotlink"]);
// Evidence that is damning on its own: lookalike characters, data sent to a Telegram bot, a takedown by registry or host.
const DAMNING = new Set([
  "homoglyph",
  "mixed_script",
  "quad9_blocked",
  "registry_hold",
  "host_phishing_warning",
  "prompt_injection",
  "tech_telegram_exfil",
  "tech_discord_webhook",
  "tech_aitm_proxy",
  "tech_clipboard_hijack",
]);
const CAPPED = 0.69;

/** Whether the signals contain hard evidence for a "dangerous" verdict. */
export function confirmed(signals: Signal[]): boolean {
  const has = (set: Set<string>) => signals.some((s) => set.has(s.id) && s.weight > 0);
  if (signals.some((s) => s.override === "malicious") || has(DAMNING) || has(IMPERSONATES)) return true;
  const young = signals.some((s) => (s.id === "domain_age" && s.weight >= 1.9) || (s.id === "fresh_certificate" && s.weight >= 1.2));
  const cloaked = signals.some((s) => s.id === "fake_browser_check");
  return young && (has(ASKS) || cloaked);
}

// Candidate under evaluation since 2026-11-04: a brand named only in the page body next to a login
// form counts much less on a domain older than a year. Shops, clubs and small firms mention PayPal or
// Google all the time; KnowPhish traced many false alarms of brand checks to such mentions.
// Phishing on hacked old sites usually names the brand in the title, which keeps its full weight.
function softenOldBodyBrand(signals: Signal[]): Signal[] {
  if (!signals.some((s) => s.id === "domain_age_old")) return signals;
  return signals.map((s) => (s.id === "brand_login_mismatch" && s.weight === 1.4 ? { ...s, weight: 0.5 } : s));
}

function unconfirmedBrandPage(signals: Signal[]): boolean {
  const has = (set: Set<string>) => signals.some((s) => set.has(s.id) && s.weight > 0);
  if (!signals.some((s) => s.id === "brand_platform_unverified")) return false;
  return !signals.some((s) => s.override === "malicious") && !has(DAMNING) && !has(ASKS) && !signals.some((s) => s.id === "visual_brand_mismatch" || s.id === "brand_login_mismatch");
}

// Candidate, extended 2026-11-14 from the weekly rows of 4 and 9 November (tuning data, so only
// later weeks count as evidence). Two page signals turned out more common on real sites than on
// phishing: a hidden iframe (47 real vs. 25 phishing of 200 each; tag managers and analytics use
// them) and a large inline base64 blob (17 vs. 1; inlined images and fonts). Signals about forms
// and passwords stay untouched, because many feed pages are already taken down when scanned and
// the sample underrates them.
const CANDIDATE_WEIGHTS: Record<string, number> = { hidden_iframe: 0.2, tech_large_base64_blob: 0 };

// Being hosted on a platform is no evidence by itself: most pages there are hobby sites, project docs and
// demos. The platform weights count in full only next to something else that points to phishing.
const PLATFORM_BASE = new Set(["free_hosting", "user_content_platform"]);
const PLATFORM_ALONE = 0.25;
// The platform model's probability for the page name, below which the name counts as ordinary.
const ORDINARY_NAME_P = 50;

/** `raw` decides whether anything besides the platform points to phishing, before other candidate weights apply. */
function quietPlatformPage(signals: Signal[], raw: Signal[]): Signal[] {
  const hosting = raw.find((s) => s.id === "free_hosting");
  const p = typeof hosting?.params?.p === "number" ? hosting.params.p : null;
  if (p === null || p >= ORDINARY_NAME_P) return signals;
  if (raw.some((s) => !PLATFORM_BASE.has(s.id) && s.weight >= 0.3)) return signals;
  return signals.map((s) => (PLATFORM_BASE.has(s.id) ? { ...s, weight: Number((s.weight * PLATFORM_ALONE).toFixed(2)) } : s));
}

// Once the page model has read a platform page and found it ordinary (ml_page_ordinary), the platform
// itself counts as little as it does next to an ordinary name: the content is the stronger evidence.
// Tuned on held-out links of the second page-model crawl (2026-12-03, 407 links): genuine platform pages
// at least "suspicious" 12 % instead of 33 %, phishing on platforms unchanged (99 % / 98 %).
// Only when nothing else points to phishing (no other signal of 0.3 or more): cloaked or emptied phishing
// pages look ordinary to the model, and then the rest of the evidence must keep its full weight. On the
// final measurement (374 fresh links) this keeps phishing at least "suspicious" at 98 % instead of 96 %,
// for genuine platform pages at least "suspicious" 7 % instead of 5 %.
const PLATFORM_READ = new Set(["free_hosting", "user_content_platform", "ml_platform_label"]);
const OTHER_EVIDENCE = 0.3;

function readPlatformPage(signals: Signal[]): Signal[] {
  if (!signals.some((s) => s.id === "ml_page_ordinary")) return signals;
  if (signals.some((s) => !PLATFORM_READ.has(s.id) && s.weight >= OTHER_EVIDENCE)) return signals;
  return signals.map((s) => (PLATFORM_READ.has(s.id) && s.weight > 0 ? { ...s, weight: Number((s.weight * PLATFORM_ALONE).toFixed(2)) } : s));
}

function candidateSignals(signals: Signal[]): Signal[] {
  const weighted = softenOldBodyBrand(signals).map((s) => (s.id in CANDIDATE_WEIGHTS && s.weight > 0 ? { ...s, weight: CANDIDATE_WEIGHTS[s.id] } : s));
  return quietPlatformPage(weighted, signals);
}

// Some hints about the sender are common in harmless messages. A message that is "dangerous" only with them, and has nothing
// stronger against it, is "suspicious":
// - `usual`: newsletters and orders are often sent by a mailing service and answered by a support company;
// - `mention`: private mails name companies. Here a general greeting is stronger evidence, since people do not write one.
// - `service`: the same mailing service, when the email names another company as well. That is common in newsletters.
// Stronger is a text rule or a finding of the AI model that weighs at least STRONG, and any other evidence but the wording
// model.
const STRONG = 1;
const LIMITS: { of: (s: Signal) => boolean; stronger?: Set<string>; weaker?: (s: Signal) => boolean }[] = [
  { of: (s) => s.usual === true },
  { of: (s) => s.mention === true, stronger: new Set(["msg_generic_greeting"]) },
  { of: (s) => s.service === true, weaker: (s) => s.usual === true || s.id === "sender_brand_mismatch" },
];

/** Whether the message is "dangerous" only with such hints. Without them it may be so as well: another hint never lowers a verdict. */
function onlyCommon(layers: LayerResult[], opts: FuseOptions): boolean {
  const against = layers.flatMap((l) => l.signals).filter((s) => s.weight > 0);
  return LIMITS.some(({ of, stronger, weaker }) => {
    const weak = (s: Signal) => of(s) || weaker?.(s) || s.layer === "wording" || ((s.layer === "message" || s.layer === "ai") && s.weight < STRONG && !stronger?.has(s.id));
    if (!against.some(of) || !against.every(weak)) return false;
    return fuse(layers.map((l) => ({ ...l, signals: l.signals.filter((s) => !of(s)) })), opts).verdict !== "dangerous";
  });
}

export interface FuseOptions {
  /** The rule currently tested alongside the live one in the weekly evaluation. */
  candidate?: boolean;
  requireConfirmation?: boolean;
  /** Set to false for the verdict that hints common in harmless messages would give without their limit (LIMITS). */
  limitCommon?: boolean;
}

export function fuse(layers: LayerResult[], opts: FuseOptions = {}): Fused {
  const raw = layers.flatMap((l) => l.signals);
  const signals = readPlatformPage(opts.candidate ? candidateSignals(raw) : raw);
  const malicious = signals.some((s) => s.override === "malicious");

  // Cap each layer's total so a single noisy layer cannot decide alone.
  const perLayer = new Map<string, number>();
  for (const s of signals) perLayer.set(s.layer, (perLayer.get(s.layer) ?? 0) + s.weight);
  let logit = PRIOR;
  for (const [layer, sum] of perLayer) logit += layer === "intel" ? sum : Math.max(-4, Math.min(4.5, sum));

  let probability = sigmoid(logit);
  if (malicious) probability = Math.max(probability, 0.98);
  if (opts.requireConfirmation && probability >= 0.7 && !confirmed(signals)) probability = CAPPED;
  // A platform page named exactly after a brand whose owner could not be confirmed
  // (facebook.github.io) stays "suspicious" unless the page asks for data or hard evidence exists.
  if (probability >= 0.7 && unconfirmedBrandPage(signals)) probability = CAPPED;
  // The wording model (German messages) may raise a message to "suspicious" on its own, never to
  // "dangerous": red needs evidence from the rules, the sender check, the links or the AI layer.
  // Measured on real German phishing after the training period: 92 % at least suspicious instead of
  // 55 %, no additional false alarms; without this cap formal business mail could turn red.
  if (probability >= 0.7 && !malicious && perLayer.has("wording")) {
    const wording = Math.max(-4, Math.min(4.5, perLayer.get("wording") ?? 0));
    if (sigmoid(logit - wording) < 0.35) probability = CAPPED;
  }

  if (opts.limitCommon !== false && probability >= 0.7 && !malicious && onlyCommon(layers, opts)) probability = CAPPED;

  const verdict: Verdict = probability >= 0.7 ? "dangerous" : probability >= 0.35 ? "suspicious" : "safe";
  const ok = layers.filter((l) => l.status === "ok").map((l) => l.layer);
  let confidence: Fused["confidence"];
  if (ok.includes("message")) {
    // Messages: the content rules are narrow, so certainty comes from a clear score plus an independent check.
    const decisive = Math.abs(logit) >= 3;
    confidence = malicious || (decisive && (ok.includes("ai") || ok.includes("links"))) ? "high" : decisive || Math.abs(logit) >= 1.8 ? "medium" : "low";
  } else {
    confidence = malicious || (ok.includes("page") && ok.includes("reputation") && ok.length >= 5) ? "high" : ok.length >= 4 ? "medium" : "low";
  }

  const topSignals = [...signals]
    .filter((s) => s.weight !== 0)
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
    .slice(0, 8);

  const result: Fused = { probability, score: Math.round(probability * 100), verdict, confidence, topSignals, logit };
  if (verdict === "dangerous" && raw.some(fromWebRisk)) {
    const without = layers.map((l) => ({ ...l, signals: l.signals.filter((s) => !fromWebRisk(s)) }));
    if (fuse(without, opts).verdict !== "dangerous") result.restsOnWebRisk = true;
  }
  return result;
}

/**
 * A site whose own reputation clears it: the official domain of a known brand, or very popular. Since
 * the CrUX list (security review of #77) only the first 10,000 vouch (weight -2.8 or lower; buckets
 * 50,000 and 100,000 keep their weight in the fusion), and popularity never vouches against a strong
 * red signal (weight +2 or more).
 */
export function vouchedFor(signals: Signal[]): boolean {
  if (signals.some((s) => s.id === "official_brand_domain" || s.id === "dest_official_brand")) return true;
  if (signals.some((s) => s.weight >= 2)) return false;
  return signals.some((s) => s.id === "tranco_rank" && s.weight <= -2.8);
}

const success = (status: number | null | undefined) => typeof status === "number" && status >= 200 && status < 300;

/**
 * Whether the content of the page was read: fetched with a 2xx status and a document that shows
 * something, or loaded in the browser with a 2xx main document that shows something. An error page
 * (403, 404, 500), an empty answer or a file that is no page is not read: kits show such answers to scanners.
 * Nor does the fetched page count when the browser ran and did not get the page the visitor ends on.
 */
export function pageRead(layers: LayerResult[]): boolean {
  const page = layers.find((l) => l.layer === "page");
  const fetched = page?.status === "ok" ? (page.data as PageData | undefined) : undefined;
  const missed = missedPage(layers.find((l) => l.layer === "render"));
  if (!missed && fetched?.fetched && success(fetched.status) && fetched.content) return true;
  const render = layers.find((l) => l.layer === "render" && l.status === "ok")?.data as RenderData | undefined;
  return Boolean(render && success(render.status) && render.page?.content);
}

/**
 * The page was there, but no statement about it is possible: what the browser showed, or the fetched page without one.
 * The answer is the layer's note (types.ts), or undefined.
 */
export function pageNotEvaluated(layers: LayerResult[]): string | undefined {
  const note = (name: string) => [layers.find((l) => l.layer === name)?.note].find(notEvaluated);
  return note("render") ?? (pageRead(layers) ? undefined : note("page"));
}

/**
 * A link that carries the address of another site and may only forward to it: in a parameter, the
 * fragment or the path, with or without a scheme, encoded or in Base64 (forwarding.ts).
 */
export const carriesAddress = (url: string | undefined): boolean => forwardsElsewhere(url);

/**
 * A reputation that clears the site without its page. Not for a link that carries another address
 * in a parameter while the page was not read: on a well-known domain that may be an open redirect. And not for
 * another website the visitor is sent to and whose page did not load.
 */
export function clearedByReputation(layers: LayerResult[], url?: string): boolean {
  if (!vouchedFor(layers.flatMap((l) => l.signals))) return false;
  if (layers.some((l) => l.unseenDomain !== undefined)) return false;
  return pageRead(layers) || !carriesAddress(url);
}

/**
 * The verdict of a link check as it is shown and returned. A check that did not happen is never
 * "safe": "safe" needs the content of the page, or a reputation that clears the site on its own.
 * Without either (the page could not be loaded or showed nothing, every network check failed, only
 * the address was read) the verdict is "unknown". Evidence for "suspicious" or "dangerous" stands as found.
 * fuse() stays as it is, because the evaluation measures its verdict.
 */
export function withEvidence(result: Fused, layers: LayerResult[], url?: string): Fused {
  if (result.verdict !== "safe") return result;
  // A layer that threw may have held the evidence against the site, whatever the others say. The same holds for a page
  // that was there but could not be evaluated, unless the browser read it.
  const failed = layers.some((l) => l.note === LAYER_FAILED) || pageNotEvaluated(layers) !== undefined;
  if (!failed && clearedByReputation(layers, url)) return result;
  // Google Web Risk is set up but could not be asked (a failed lookup, or the daily budget): the
  // page is not "safe" on its content alone, only when its reputation clears it.
  if (webRiskUnchecked(layers)) return { ...result, verdict: "unknown", confidence: "low", listsUnchecked: true };
  if (!failed && pageRead(layers)) return result;
  return { ...result, verdict: "unknown", confidence: "low" };
}

/** Google Web Risk is set up for this check but did not answer (status "error" in the intel layer). */
export function webRiskUnchecked(layers: LayerResult[]): boolean {
  const sources = (layers.find((l) => l.layer === "intel")?.data as { sources?: { name: string; status: string }[] } | undefined)?.sources ?? [];
  return sources.some((s) => s.name === "Google Web Risk" && s.status === "error");
}
