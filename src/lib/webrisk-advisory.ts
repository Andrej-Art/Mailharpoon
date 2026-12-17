// What a warning that rests on Google Web Risk must show, under Google's "User warnings" guidelines
// (docs.cloud.google.com/web-risk/docs/user-warnings, read 17 Dec 2026):
// - qualified wording ("suspected", "likely", "may be"), never certainty, also when the match alone
//   decides the verdict (Fused.restsOnWebRisk);
// - a link to learn more, by threat type (www.antiphishing.org for social engineering);
// - the line "Advisory provided by Google" with a link to the Web Risk Advisory, only on warnings that
//   rest on Web Risk;
// - a warning only while Google's answer is valid. Mailharpoon asks Google on every check and keeps
//   no answer: results that rest on Web Risk are not stored (src/lib/trends/store.ts), and the
//   evaluations run without the threat lists.
// No imports: the browser bundle uses this file too.
import type { IntelData } from "./analyzers/intel";
import type { LayerResult } from "./analyzers/types";

export const WEB_RISK_SOURCE = "Google Web Risk";
export const ADVISORY_TEXT = "Advisory provided by Google";
export const ADVISORY_URL = "https://cloud.google.com/web-risk/docs/advisory";

const LEARN_MORE: Record<string, string> = {
  SOCIAL_ENGINEERING: "https://www.antiphishing.org",
  MALWARE: "https://developers.google.com/search/docs/advanced/security/malware",
  UNWANTED_SOFTWARE: "https://www.google.com/about/company/unwanted-software-policy.html",
};

export interface WebRiskAdvisory {
  /** Google's threat type: SOCIAL_ENGINEERING, MALWARE or UNWANTED_SOFTWARE. */
  type: string;
  learnMore: string;
  attribution: { text: string; url: string };
}

export const advisoryFor = (type: string): WebRiskAdvisory => ({
  type,
  learnMore: LEARN_MORE[type] ?? LEARN_MORE.SOCIAL_ENGINEERING,
  attribution: { text: ADVISORY_TEXT, url: ADVISORY_URL },
});

/** The Web Risk match of a link check, from its intel layer, or null. */
export function webRiskMatch(layers: LayerResult[]): string | null {
  const intel = layers.find((l) => l.layer === "intel")?.data as IntelData | undefined;
  const hit = intel?.sources.find((s) => s.name === WEB_RISK_SOURCE && s.status === "hit");
  return hit ? (hit.detail ?? "SOCIAL_ENGINEERING") : null;
}

/** The advisory for a link check, or for a message through its checked links; null without a match. */
export function webRiskAdvisory(layers: LayerResult[]): WebRiskAdvisory | null {
  const own = webRiskMatch(layers);
  if (own) return advisoryFor(own);
  const links = layers.find((l) => l.layer === "links")?.data as { webRisk?: string }[] | undefined;
  const linked = links?.find((l) => l.webRisk)?.webRisk;
  return linked ? advisoryFor(linked) : null;
}

/**
 * The threat lists a check covers, by name, without results: every list that is set up, whether it
 * answered, failed, or was held back by a temporary limit (the daily Web Risk budget). Lists that are
 * not set up (no key, switched off) and fast checks (no lists at all) give none. MCP answers carry it
 * as lists_checked, so a stored answer can show that it does not rest on Google Web Risk; that the
 * budget is used up cannot be read from it.
 */
export function listsChecked(layers: LayerResult[]): string[] {
  const intel = layers.find((l) => l.layer === "intel")?.data as IntelData | undefined;
  return (intel?.sources ?? []).filter((s) => s.status !== "skipped" || s.detail === "daily limit").map((s) => s.name);
}

/** Whether this installation asks Google Web Risk; then Google's protection notice must be shown. */
export const webRiskInUse = (env: Record<string, string | undefined> = process.env) => Boolean(env.GOOGLE_WEB_RISK_KEY?.trim());
