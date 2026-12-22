// Turns a Mailharpoon result into a decision an AI agent can act on before it opens a link or
// enters data: allow, ask (check with the person first) or deny. Two rules shape it:
//  - "Not checked" is never "safe". A check that only read the address, or a page that could not
//    be loaded, never yields "allow" for an unknown site; the result says what was skipped.
//  - The agent may say what it is trying to do (intent). A page that asks for something the task
//    does not need (a password while tracking a parcel) is raised to "ask". The intent can only
//    raise the risk, never lower it: a phishing page cannot be argued into "allow".
import { getDict, type Locale } from "@/i18n";
import type { AiVerdict } from "@/lib/analyzers/ai";
import { clearedByReputation, pageNotEvaluated, pageRead, webRiskUnchecked, type Fused } from "@/lib/analyzers/fusion";
import type { PageData } from "@/lib/analyzers/page";
import type { RenderData } from "@/lib/analyzers/render";
import { LAYER_FAILED, missedPage, PAGE_BUSY, TIMEOUT, type Layer, type LayerResult } from "@/lib/analyzers/types";
import { clipText, signalText, slotValue, withheld } from "@/lib/signal-text";
import { listsChecked, webRiskAdvisory, type WebRiskAdvisory } from "@/lib/webrisk-advisory";

export type Decision = "allow" | "ask" | "deny";
export type Depth = "fast" | "deep";
export type DataRequest = "password" | "payment_card" | "bank_details" | "one_time_code" | "crypto_wallet" | "personal_data";

export interface Reason {
  id: string;
  text: string;
  /** Log-odds contribution: positive points to phishing, negative away from it. */
  weight: number;
}

export interface AgentVerdict {
  decision: Decision;
  score: number;
  verdict: Fused["verdict"];
  confidence: Fused["confidence"];
  summary: string;
  reasons: Reason[];
  depth: Depth;
  /** Whether every check that matters for this decision ran. */
  complete: boolean;
  /** Set when only the address was read and the page itself should be checked before data is entered. */
  needs_deep_check: boolean;
  checked_url: string;
  final_url: string | null;
  domain: string;
  /** What the page asks the visitor for (deep checks only). */
  page_requests: DataRequest[];
  /** Requests on the page that the stated intent does not need. */
  intent_conflict: DataRequest[];
  checks_skipped: string[];
  /** Set when Google Web Risk lists the link: where to learn more and Google's attribution. */
  advisory?: WebRiskAdvisory;
  /** The threat lists this check asked, by name, without results. */
  lists_checked: string[];
}

// Layers a fast check does not run: everything that needs the network.
export const DEEP_ONLY: Layer[] = ["intel", "network", "page", "render", "pagemodel", "redirect", "ai", "visual"];
// Layers every deep check runs when the host allows it; redirect and visual only apply to some pages.
const DEEP_STANDARD: Layer[] = ["intel", "reputation", "network", "page", "render", "pagemodel", "ai"];

// Which tasks plausibly need which kind of data, in German and English. Matching is on word stems,
// so "bezahlen", "Bezahlung" and "pay the invoice" all count. Deliberately generous: a missed
// conflict only means no extra warning, the evidence-based verdict is unaffected.
const NEEDS: Record<DataRequest, RegExp> = {
  password: /log ?in|sign ?(in|up|on)|anmeld|einlogg|regist|account|konto|passw|zugang|portal|dashboard|mailbox|postfach|webmail|banking/i,
  one_time_code: /log ?in|sign ?(in|on)|anmeld|einlogg|2fa|mfa|verif|bestätig|code|tan\b|banking|zahl|pay/i,
  payment_card: /pay|zahl|kauf|buy|purchase|order|bestell|checkout|kasse|abo|subscri|ticket|buch|book|spend|donat|rechnung|invoice|karte|card|shop/i,
  bank_details: /pay|zahl|überweis|transfer|iban|bank|lastschrift|sepa|rechnung|invoice|gehalt|salary|refund|erstatt|konto/i,
  crypto_wallet: /wallet|crypto|krypto|bitcoin|ethereum|metamask|swap|token|nft|defi|stake|airdrop/i,
  personal_data: /form|bewerb|apply|kontakt|contact|regist|anmeld|sign ?up|umfrage|survey|buch|book|reserv|termin|appointment|bestell|order|lieferadress|address|versand|ship/i,
};

const TEXT = {
  de: {
    deny: "Gefährlich ({score}/100): nicht öffnen und keine Daten eingeben.",
    // By Google's threat type, qualified; the advice fits the threat.
    denyWebRisk: {
      SOCIAL_ENGINEERING: "Wahrscheinlich gefährlich ({score}/100): Google Web Risk führt den Link als mögliche Betrugsseite. Nicht öffnen und keine Daten eingeben.",
      MALWARE: "Wahrscheinlich gefährlich ({score}/100): Google Web Risk führt den Link als Seite, die möglicherweise Schadsoftware verbreitet. Nicht öffnen und nichts herunterladen.",
      UNWANTED_SOFTWARE: "Wahrscheinlich gefährlich ({score}/100): Google Web Risk führt den Link als Seite, die möglicherweise unerwünschte Software verbreitet. Nicht öffnen und nichts installieren.",
    } as Record<string, string>,
    ask: "Verdächtig ({score}/100): nur nach Rückfrage bei der Person fortfahren.",
    allow: "Keine Hinweise auf Phishing gefunden ({score}/100).",
    fastUnknown: "Nur die Adresse wurde geprüft ({score}/100). Bevor Daten eingegeben werden, die Seite mit depth \"deep\" prüfen.",
    platformFast: "Seite auf einer Hosting-Plattform, auf der jeder veröffentlichen kann ({score}/100). Nur die Adresse wurde geprüft. Nicht öffnen, bevor sie mit depth \"deep\" geprüft ist oder die Person zugestimmt hat.",
    platformAddressOnly: "Der Score beruht nur darauf, dass die Seite auf einer Hosting-Plattform liegt. Mit depth \"deep\" prüfen. Geht das nicht, erst die Person fragen.",
    incomplete: "Die Seite konnte nicht geprüft werden ({score}/100). Später erneut versuchen oder die Person fragen.",
    listsUnchecked: "Keine Hinweise gefunden, aber nicht jede Warnliste konnte abgefragt werden ({score}/100). Vor einer Dateneingabe die Person fragen.",
    addressOnly: "Nur die Adresse wurde geprüft, nicht der Inhalt der Seite.",
    notLoaded: "Die Seite ließ sich nicht laden ({error}), ihr Inhalt ist daher ungeprüft.",
    notEvaluable: "Die Seite ließ sich nicht auswerten: Sie ist zu umfangreich oder zu verschachtelt aufgebaut. Ihr Inhalt ist daher ungeprüft.",
    pageBusy: "Die Seite wurde noch nicht ausgewertet: Die Prüfung ist gerade ausgelastet. Ihr Inhalt ist daher ungeprüft; bitte gleich noch einmal prüfen.",
    noContent: "Antwort ohne Inhalt",
    notInBrowser: "im Browser nicht geladen",
    browserTooSlow: "im Browser nicht rechtzeitig fertig",
    conflict: "Die Seite verlangt {what}, was für die angegebene Aufgabe nicht nötig erscheint.",
    intentAsk: "Keine Phishing-Merkmale ({score}/100), aber die Seite verlangt {what}, was die Aufgabe nicht braucht: erst die Person fragen.",
    req: { password: "ein Passwort", payment_card: "Kartendaten", bank_details: "Bankdaten", one_time_code: "einen Bestätigungscode", crypto_wallet: "Zugriff auf eine Krypto-Wallet", personal_data: "persönliche Daten" },
  },
  en: {
    deny: "Dangerous ({score}/100): do not open it and do not enter any data.",
    // By Google's threat type, qualified; the advice fits the threat.
    denyWebRisk: {
      SOCIAL_ENGINEERING: "Likely dangerous ({score}/100): Google Web Risk lists the link as a suspected scam site. Do not open it and do not enter any data.",
      MALWARE: "Likely dangerous ({score}/100): Google Web Risk lists the link as a site that may host malware. Do not open it and do not download anything.",
      UNWANTED_SOFTWARE: "Likely dangerous ({score}/100): Google Web Risk lists the link as a site that may distribute unwanted software. Do not open it and do not install anything.",
    } as Record<string, string>,
    ask: "Suspicious ({score}/100): continue only after checking with the person.",
    allow: "No signs of phishing found ({score}/100).",
    fastUnknown: "Only the address was checked ({score}/100). Check the page with depth \"deep\" before entering any data.",
    platformFast: "Page on a hosting platform where anyone can publish ({score}/100). Only the address was checked. Do not open it before it has been checked with depth \"deep\" or the person has agreed.",
    platformAddressOnly: "The score rests only on the page being on a hosting platform. Check it with depth \"deep\". If that is not possible, ask the person first.",
    incomplete: "The page could not be checked ({score}/100). Try again later or ask the person.",
    listsUnchecked: "No warning signs found, but not every threat list could be asked ({score}/100). Ask the person before entering data.",
    addressOnly: "Only the address was checked, not the content of the page.",
    notLoaded: "The page could not be loaded ({error}), so its content is unchecked.",
    notEvaluable: "The page could not be evaluated: it is too large or too deeply nested. Its content is therefore unchecked.",
    pageBusy: "The page was not evaluated yet: the check is busy right now. Its content is therefore unchecked; please check it again in a moment.",
    noContent: "answer without content",
    notInBrowser: "not loaded in the browser",
    browserTooSlow: "not finished in the browser in time",
    conflict: "The page asks for {what}, which the stated task does not seem to need.",
    intentAsk: "No signs of phishing ({score}/100), but the page asks for {what}, which the task does not need: ask the person first.",
    req: { password: "a password", payment_card: "card details", bank_details: "bank details", one_time_code: "a one-time code", crypto_wallet: "access to a crypto wallet", personal_data: "personal data" },
  },
} as const;

const fillIn = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? ""));

/** What the loaded page asks for: forms in the fetched and the rendered page, and what the AI analyst saw. */
export function pageRequests(layers: LayerResult[]): DataRequest[] {
  const out = new Set<DataRequest>();
  const page = layers.find((l) => l.layer === "page" && l.status === "ok")?.data as PageData | undefined;
  const render = layers.find((l) => l.layer === "render" && l.status === "ok")?.data as RenderData | undefined;
  for (const f of [...(page?.forms ?? []), ...(render?.page.forms ?? [])]) {
    if (f.hasPassword) out.add("password");
    if (f.hasCard) out.add("payment_card");
  }
  if ((render?.passwordFields ?? 0) > 0) out.add("password");
  const ai = layers.find((l) => l.layer === "ai" && l.status === "ok")?.data as AiVerdict | undefined;
  for (const r of ai?.requests ?? []) if (r in NEEDS) out.add(r as DataRequest);
  return [...out];
}

// Signals that only say "this page is on a hosting platform" (fusion.ts PLATFORM_BASE).
const PLATFORM_ONLY = new Set(["free_hosting", "user_content_platform"]);

/**
 * A platform address whose fast check rests on the platform alone: free_hosting is there and
 * no other signal of any layer points to phishing, however weakly. Read from every signal of the layers, not from
 * the shortened topSignals.
 */
export function onlyPlatformCounted(layers: LayerResult[]): boolean {
  const all = layers.flatMap((l) => l.signals);
  return all.some((s) => s.id === "free_hosting") && !all.some((s) => s.weight > 0 && !PLATFORM_ONLY.has(s.id));
}

/** Requests that the intent does not cover. Empty without an intent. */
export function intentConflict(intent: string | undefined, requests: DataRequest[]): DataRequest[] {
  if (!intent?.trim()) return [];
  return requests.filter((r) => !NEEDS[r].test(intent));
}

export function agentVerdict(input: {
  result: Fused;
  layers: LayerResult[];
  depth: Depth;
  locale: Locale;
  checkedUrl: string;
  domain: string;
  intent?: string;
}): AgentVerdict {
  const { result, layers, depth, locale } = input;
  const T = TEXT[locale];
  const dict = getDict(locale);

  const page = layers.find((l) => l.layer === "page");
  const pageData = page?.data as PageData | undefined;
  const render = layers.find((l) => l.layer === "render" && l.status === "ok")?.data as RenderData | undefined;
  const loaded = pageRead(layers);
  const browser = layers.find((l) => l.layer === "render");
  const finalUrl = render?.finalUrl ?? pageData?.finalUrl ?? null;

  const skipped = new Set<string>();
  if (depth === "fast") DEEP_ONLY.forEach((l) => skipped.add(l));
  for (const l of layers) if (l.status !== "ok") skipped.add(l.layer);
  // A deep check that lacks one of its standard layers (no browser on this host, AI switched off) says so.
  if (depth === "deep") for (const l of DEEP_STANDARD) if (!layers.some((x) => x.layer === l)) skipped.add(l);

  const requests = depth === "deep" ? pageRequests(layers) : [];
  const conflict = intentConflict(input.intent, requests);
  const vouched = clearedByReputation(layers, input.checkedUrl);

  // "unknown" (too little was checked, see withEvidence) is never "allow".
  let decision: Decision = result.verdict === "dangerous" ? "deny" : result.verdict === "suspicious" || result.verdict === "unknown" ? "ask" : "allow";
  let complete = true;
  let needsDeep = false;
  const extra: Reason[] = [];
  // The decision, score, verdict and confidence stay; the answer says that only the platform
  // counted and that a full check helps, instead of sounding like a finding.
  const platformFast = depth === "fast" && result.verdict === "suspicious" && onlyPlatformCounted(layers);
  if (platformFast) {
    needsDeep = true;
    complete = false;
    extra.push({ id: "platform_address_only", text: T.platformAddressOnly, weight: 0 });
  }

  if ((decision === "allow" || result.verdict === "unknown") && depth === "fast" && !vouched) {
    decision = "ask";
    needsDeep = true;
    complete = false;
    extra.push({ id: "address_only", text: T.addressOnly, weight: 0 });
  }
  if (depth === "deep" && !loaded && !vouched && result.verdict !== "dangerous") {
    complete = false;
    if (decision === "allow") decision = "ask";
    // An answer that showed nothing names its status, or that it was empty.
    const answered = pageData?.fetched && pageData.status !== null ? (pageData.status >= 200 && pageData.status < 300 ? (pageData.content && missedPage(browser) ? (browser?.note === TIMEOUT ? T.browserTooSlow : T.notInBrowser) : T.noContent) : `HTTP ${pageData.status}`) : null;
    // An error code takes the same check as the placeholders of the signal texts.
    const code = (c: string | undefined) => (c ? (slotValue("code", c) ?? withheld(dict, T.notLoaded, "error")) : undefined);
    extra.push({ id: "page_not_loaded", text: fillIn(T.notLoaded, { error: code(pageData?.error) ?? answered ?? code(page?.note) ?? "?" }), weight: 0 });
  }
  // A layer failed, the browser did not get the page, or the page could not be evaluated: not complete.
  if (layers.some((l) => l.note === LAYER_FAILED) || missedPage(browser)) complete = false;
  const unread = pageNotEvaluated(layers);
  if (unread !== undefined) {
    complete = false;
    if (decision === "allow") decision = "ask";
    const at = extra.findIndex((r) => r.id === "page_not_loaded");
    if (at >= 0) extra.splice(at, 1); // it was loaded, but not evaluated
    extra.push(unread === PAGE_BUSY ? { id: "page_busy", text: T.pageBusy, weight: 0 } : { id: "page_not_evaluable", text: T.notEvaluable, weight: 0 });
  }
  // A threat list that is set up but could not be asked (a failed lookup, or the daily Web Risk
  // budget) leaves the check incomplete: "not checked" is never "safe" (analyzers/intel.ts).
  // withEvidence (fusion.ts) has already made such a verdict "unknown"; a fast check or a caller
  // that fused without it is caught here as well.
  let listsUnchecked = false;
  if (webRiskUnchecked(layers) && loaded && !vouched && (decision === "allow" || result.listsUnchecked)) {
    decision = "ask";
    complete = false;
    listsUnchecked = true;
  }
  if (conflict.length) {
    if (decision === "allow") decision = "ask";
    extra.push({ id: "intent_conflict", text: fillIn(T.conflict, { what: conflict.map((r) => T.req[r]).join(", ") }), weight: 0 });
  }

  // Why: the strongest evidence for the decision. For "allow" that includes what speaks for the site.
  const ranked = [...result.topSignals].filter((s) => (decision === "allow" ? true : s.weight > 0));
  const reasons: Reason[] = [...extra, ...ranked.slice(0, 5).map((s) => ({ id: s.id, text: signalText(dict, s), weight: s.weight }))].map((r) => ({ ...r, text: clipText(r.text) }));

  const what = conflict.map((r) => T.req[r]).join(", ");
  const advisory = webRiskAdvisory(layers);
  const summary = fillIn(
    decision === "deny"
      ? result.restsOnWebRisk
        ? (T.denyWebRisk[advisory?.type ?? ""] ?? T.denyWebRisk.SOCIAL_ENGINEERING)
        : T.deny
      : decision === "allow"
        ? T.allow
        : platformFast
          ? T.platformFast
          : needsDeep
          ? T.fastUnknown
          : listsUnchecked
            ? T.listsUnchecked
            : (result.verdict === "safe" || result.verdict === "unknown") && !complete
            ? T.incomplete
            : result.verdict === "safe" && conflict.length
              ? T.intentAsk
              : T.ask,
    { score: result.score, what },
  );

  return {
    decision,
    score: result.score,
    verdict: result.verdict,
    confidence: result.confidence,
    summary: clipText(summary),
    reasons,
    depth,
    complete,
    needs_deep_check: needsDeep,
    checked_url: input.checkedUrl,
    final_url: finalUrl,
    domain: input.domain,
    page_requests: requests,
    intent_conflict: conflict,
    checks_skipped: [...skipped],
    lists_checked: listsChecked(layers),
    ...(advisory ? { advisory } : {}),
  };
}
