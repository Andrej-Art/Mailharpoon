// The checks behind the MCP tools.
//  - fast: reads the address only, with no outgoing request (domain and platform models, address
//    heuristics, brand checks, bundled popularity list). Well under 50 ms, deterministic.
//  - deep: the full pipeline of the web app (threat lists, registration data, page fetch, browser,
//    page model, destination after redirects, optionally the AI analyst).
import type { Locale } from "@/i18n";
import { analyzeBrand } from "@/lib/analyzers/brand";
import { fuse, withEvidence, type Fused } from "@/lib/analyzers/fusion";
import { analyzeLexical } from "@/lib/analyzers/lexical";
import { localReputation } from "@/lib/analyzers/reputation";
import type { LayerResult } from "@/lib/analyzers/types";
import { unwrapUrl } from "@/lib/analyzers/unwrap";
import { parseTarget, type ParsedTarget } from "@/lib/analyzers/url";
import { runScan } from "@/lib/scan";
import { webRiskAdvisory, type WebRiskAdvisory } from "@/lib/webrisk-advisory";
import { runMessageScan } from "@/lib/scan-message";
import { clipText, signalText } from "@/lib/signal-text";
import { getDict } from "@/i18n";
import { agentVerdict, type AgentVerdict, type Decision, type Depth } from "./agent-verdict";

export const ENGINE_VERSION = "0.1.0-beta";

/** The pasted link, or the real destination when a security gateway rewrote it (Safe Links, Proofpoint ...). */
export function resolveTarget(raw: string): { target: ParsedTarget; wrapper?: string } {
  const pasted = parseTarget(raw);
  const unwrapped = unwrapUrl(pasted.href);
  return unwrapped.wrapper ? { target: parseTarget(unwrapped.url), wrapper: unwrapped.wrapper } : { target: pasted };
}

/** The layers a fast check runs: everything Mailharpoon knows without sending a single request. */
export function fastLayers(t: ParsedTarget): LayerResult[] {
  const started = Date.now();
  const local = localReputation(t);
  return [
    analyzeLexical(t),
    analyzeBrand(t),
    { layer: "reputation", status: "ok", ms: Date.now() - started, signals: local.signals, note: "popularity_only" },
  ];
}

export interface UrlCheck extends AgentVerdict {
  duration_ms: number;
  engine_version: string;
  /** Set when the link was unwrapped from a security gateway before checking. */
  unwrapped_from?: string;
}

/** `intel: false` skips the threat lists (for measurements whose phishing links come from those lists). */
export async function checkUrl(opts: { url: string; depth: Depth; locale: Locale; intent?: string; ai: boolean; intel?: boolean; caller?: string; signal?: AbortSignal }): Promise<UrlCheck> {
  const started = Date.now();
  let layers: LayerResult[];
  let result: Fused;
  const { target, wrapper } = resolveTarget(opts.url);
  if (opts.depth === "fast") {
    layers = fastLayers(target);
    result = withEvidence(fuse(layers), layers, target.href);
  } else {
    const report = await runScan(target.href, { locale: opts.locale, ai: opts.ai, intel: opts.intel, caller: opts.caller, signal: opts.signal }, () => {});
    layers = report.layers;
    result = report.result;
  }
  const verdict = agentVerdict({ result, layers, depth: opts.depth, locale: opts.locale, checkedUrl: target.href, domain: target.registrable, intent: opts.intent });
  return { ...verdict, duration_ms: Date.now() - started, engine_version: ENGINE_VERSION, ...(wrapper ? { unwrapped_from: wrapper } : {}) };
}

export interface MessageCheck {
  decision: Decision;
  score: number;
  verdict: Fused["verdict"];
  confidence: Fused["confidence"];
  summary: string;
  reasons: { id: string; text: string; weight: number }[];
  links: { url: string; domain: string; score: number; verdict: Fused["verdict"] }[];
  checks_skipped: string[];
  /** false when a check that matters could not run: no verdict, a message not read in full, or a link's threat lists not all asked. */
  complete: boolean;
  duration_ms: number;
  engine_version: string;
  /** Set when Google Web Risk lists a checked link: where to learn more and Google's attribution. */
  advisory?: WebRiskAdvisory;
  /** The threat lists the checks of the message's links asked, by name, without results. */
  lists_checked: string[];
}

const MESSAGE_SUMMARY = {
  de: { listsUnchecked: "Keine Hinweise auf Betrug gefunden, aber nicht jede Warnliste konnte für die Links abgefragt werden ({score}/100). Vor einem Klick den Absender über einen bekannten Weg prüfen.", deny: "Betrugsversuch ({score}/100): nicht antworten, keine Links öffnen, nichts bezahlen.", ask: "Verdächtig ({score}/100): Absender über einen bekannten Weg prüfen, bevor gehandelt wird.", allow: "Keine Hinweise auf Betrug gefunden ({score}/100).", unknown: "Die Nachricht ließ sich nicht ausreichend prüfen ({score}/100): Absender über einen bekannten Weg prüfen, bevor gehandelt wird." },
  en: { listsUnchecked: "No signs of a scam found, but not every threat list could be asked for the links ({score}/100). Verify the sender through a known channel before clicking.", deny: "Scam attempt ({score}/100): do not reply, open links or pay anything.", ask: "Suspicious ({score}/100): verify the sender through a known channel before acting.", allow: "No signs of a scam found ({score}/100).", unknown: "The message could not be checked well enough ({score}/100): verify the sender through a known channel before acting." },
} as const;

// A message that is "dangerous" only through a Google Web Risk match on one of its links: by
// Google's threat type, qualified; only phishing is called a scam attempt.
const MESSAGE_WEB_RISK: Record<Locale, Record<string, string>> = {
  de: {
    SOCIAL_ENGINEERING: "Wahrscheinlich ein Betrugsversuch ({score}/100): Google Web Risk führt einen Link als mögliche Betrugsseite. Nicht antworten, keine Links öffnen, nichts bezahlen.",
    MALWARE: "Wahrscheinlich gefährliche Nachricht ({score}/100): Google Web Risk führt einen Link als Seite, die möglicherweise Schadsoftware verbreitet. Keine Links öffnen und nichts herunterladen.",
    UNWANTED_SOFTWARE: "Wahrscheinlich gefährliche Nachricht ({score}/100): Google Web Risk führt einen Link als Seite, die möglicherweise unerwünschte Software verbreitet. Keine Links öffnen und nichts installieren.",
  },
  en: {
    SOCIAL_ENGINEERING: "Likely a scam attempt ({score}/100): Google Web Risk lists a link as a suspected scam site. Do not reply, open links or pay anything.",
    MALWARE: "Likely a harmful message ({score}/100): Google Web Risk lists a link as a site that may host malware. Do not open links and do not download anything.",
    UNWANTED_SOFTWARE: "Likely a harmful message ({score}/100): Google Web Risk lists a link as a site that may distribute unwanted software. Do not open links and do not install anything.",
  },
};

/** The decision for a message verdict. Too little checked ("unknown") is never "allow". */
export function messageDecision(verdict: Fused["verdict"]): Decision {
  return verdict === "dangerous" ? "deny" : verdict === "suspicious" || verdict === "unknown" ? "ask" : "allow";
}

export async function checkMessage(opts: { text: string; locale: Locale; ai: boolean; caller?: string; signal?: AbortSignal }): Promise<MessageCheck> {
  const started = Date.now();
  const report = await runMessageScan(opts.text, { locale: opts.locale, ai: opts.ai, caller: opts.caller, signal: opts.signal }, () => {});
  const r = report.result;
  const advisory = webRiskAdvisory(report.layers);
  // A link whose threat lists could not all be asked leaves the message unconfirmed: "not checked"
  // is never "safe" (fusion.ts, withEvidence), so such a message asks instead of allowing.
  const listsUnchecked = messageDecision(r.verdict) === "allow" && (report.links ?? []).some((l) => l.listsUnchecked);
  const decision = listsUnchecked ? "ask" : messageDecision(r.verdict);
  const dict = getDict(opts.locale);
  const ranked = r.topSignals.filter((s) => (decision === "allow" ? true : s.weight > 0)).slice(0, 5);
  const skipped = report.layers.filter((l) => l.status !== "ok").map((l) => l.layer as string);
  if (!opts.ai) skipped.push("ai");
  return {
    decision,
    score: r.score,
    verdict: r.verdict,
    confidence: r.confidence,
    summary: (decision === "deny" && r.restsOnWebRisk
      ? (MESSAGE_WEB_RISK[opts.locale][advisory?.type ?? ""] ?? MESSAGE_WEB_RISK[opts.locale].SOCIAL_ENGINEERING)
      : MESSAGE_SUMMARY[opts.locale][listsUnchecked ? "listsUnchecked" : r.verdict === "unknown" ? "unknown" : decision]
    ).replace("{score}", String(r.score)),
    reasons: ranked.map((s) => ({ id: s.id, text: clipText(signalText(dict, s)), weight: s.weight })),
    links: (report.links ?? []).map((l) => ({ url: l.url, domain: l.domain, score: l.score, verdict: l.verdict })),
    checks_skipped: [...new Set(skipped)],
    complete: !listsUnchecked && r.verdict !== "unknown" && !report.message?.incomplete,
    duration_ms: Date.now() - started,
    engine_version: ENGINE_VERSION,
    lists_checked: [...new Set((report.links ?? []).flatMap((l) => l.lists ?? []))].sort(),
    ...(advisory ? { advisory } : {}),
  };
}
