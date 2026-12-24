// Orchestrates a message scan: content and sender analysis run instantly, every link
// in the message goes through the full URL pipeline in parallel, then the AI layer.
import { analyzeMessageAi } from "./analyzers/ai";
import { fastLayers } from "./analyzers/fast";
import { fuse, type Fused } from "./analyzers/fusion";
import { analyzeMessageContent, analyzeSender } from "./analyzers/message";
import { signal, type LayerResult, type Signal } from "./analyzers/types";
import { parseTarget } from "./analyzers/url";
import { listsChecked, webRiskMatch } from "./webrisk-advisory";
import { runScan, type LinkSummary, type MessageMeta, type Report, type ScanEvent } from "./scan";
import { parseMessage, type LinkRef } from "./text/parse";
import { redactForModel, seenInFull } from "./text/redact";

const MAX_SCANNED_LINKS = 3;

export class EmptyMessageError extends Error {}

const RANK = { unknown: 0, safe: 0, suspicious: 1, dangerous: 2 } as const;

/**
 * The least verdict a message gets. A dangerous link makes it dangerous: neither the sender nor a model that reads
 * the text vouches for a link. As far as the verdict without the model rests on a suspicious link, the model does not go
 * below it either, and it lowers a verdict by one step at most: "dangerous" does not become "safe". It can still raise it.
 */
function withLeast(f: Fused, layers: LayerResult[], links: LinkSummary[]): Fused {
  const dangerous = links.filter((l) => l.verdict === "dangerous");
  const worst = Math.max(0, ...links.map((l) => RANK[l.verdict]));
  const byModel = () => {
    if (!layers.some((l) => l.layer === "ai")) return 0;
    // A message that is only "suspicious" because its hints are common ones was lowered by a step already.
    const without = RANK[fuse(layers.filter((l) => l.layer !== "ai"), { limitCommon: false }).verdict];
    return Math.max(without - 1, Math.min(without, worst));
  };
  const least = dangerous.length ? 2 : byModel();
  if (RANK[f.verdict] >= least) return f;
  const probability = least === 2 ? 0.7 : 0.35;
  return {
    ...f,
    probability,
    score: Math.round(probability * 100),
    verdict: least === 2 ? "dangerous" : "suspicious",
    ...(dangerous.length && dangerous.every((l) => l.restsOnWebRisk) ? { restsOnWebRisk: true } : {}),
  };
}

/**
 * Rates every address (no request is sent) and picks the links to check in depth: the most suspicious one of each website,
 * so that several links of one website do not hide the others; with fewer websites, further links. `unchecked`: a link that
 * is left out looks suspicious itself, or its address could not be rated.
 */
export function chooseLinks(links: LinkRef[], count = MAX_SCANNED_LINKS): { chosen: LinkRef[]; unchecked: boolean } {
  if (links.length <= count) return { chosen: links, unchecked: false };
  const rated = links.map((link) => {
    try {
      const t = parseTarget(link.url);
      const { logit, verdict } = fuse(fastLayers(t));
      return { link, site: t.registrable, score: logit, odd: verdict !== "safe" };
    } catch {
      return { link, site: link.url, score: -Infinity, odd: true };
    }
  }).sort((a, b) => b.score - a.score);
  const sites = new Set<string>();
  const first = rated.filter((r) => !sites.has(r.site) && sites.add(r.site));
  const ordered = [...first, ...rated.filter((r) => !first.includes(r))];
  return { chosen: ordered.slice(0, count).map((r) => r.link), unchecked: ordered.slice(count).some((r) => r.odd) };
}

export async function runMessageScan(
  raw: string,
  opts: { locale: "de" | "en"; ai: boolean; links?: boolean; intel?: boolean; caller?: string; signal?: AbortSignal; /** The caller sent only the beginning. */ truncated?: boolean },
  emit: (e: ScanEvent) => void,
): Promise<Report> {
  opts.signal?.throwIfAborted();
  const started = Date.now();
  const m = parseMessage(raw);
  if (opts.truncated) m.incomplete = true;
  if (!m.body.trim() && !m.links.length) throw new EmptyMessageError("empty");

  const meta: MessageMeta = {
    kind: m.kind,
    subject: m.subject,
    from: m.from,
    excerpt: m.body.slice(0, 280),
    linkCount: m.links.length,
    ...(m.incomplete ? { incomplete: true } : {}),
  };
  emit({ type: "message", message: meta });

  const layers: LayerResult[] = [];
  const links: LinkSummary[] = [];
  const push = (l: LayerResult) => {
    layers.push(l);
    emit({ type: "layer", layer: l, preliminary: result() });
  };
  // A message that was not read in full is never "safe"; evidence against it stands.
  const result = () => {
    const f = withLeast(fuse(layers), layers, links);
    return m.incomplete && f.verdict === "safe" ? { ...f, verdict: "unknown" as const, confidence: "low" as const } : f;
  };

  const content = analyzeMessageContent(m);
  push(content);
  const sender = analyzeSender(m, content.data?.claimedBrands ?? []);
  if (sender) push(sender);

  let linksRated = 0;
  if (opts.links !== false && m.links.length) {
    const started = Date.now();
    const { chosen: targets, unchecked } = chooseLinks(m.links);
    linksRated = m.links.length - targets.length;
    if (unchecked) meta.incomplete = m.incomplete = true;
    const results = await Promise.all(
      targets.map(async (l) => {
        try {
          const r = await runScan(l.url, { locale: opts.locale, ai: false, intel: opts.intel, render: false, caller: opts.caller, signal: opts.signal }, () => {});
          const summary: LinkSummary = {
            url: r.target!.href,
            text: l.text,
            score: r.result.score,
            verdict: r.result.verdict,
            top: r.result.topSignals.slice(0, 3),
            domain: r.target!.registrable,
            ...(webRiskMatch(r.layers) ? { webRisk: webRiskMatch(r.layers)! } : {}),
            ...(r.result.restsOnWebRisk ? { restsOnWebRisk: true } : {}),
            ...(r.result.listsUnchecked ? { listsUnchecked: true } : {}),
            lists: listsChecked(r.layers),
          };
          emit({ type: "link", link: summary });
          return { summary, report: r };
        } catch {
          return null;
        }
      }),
    );
    opts.signal?.throwIfAborted();

    if (results.includes(null)) meta.incomplete = m.incomplete = true; // a link could not be checked at all
    const sigs: Signal[] = [];
    for (const res of results) {
      if (!res) continue;
      links.push(res.summary);
      const { result } = res.report;
      const malicious = result.topSignals.some((x) => x.override === "malicious");
      // A link whose page could not be checked ("unknown") earns the message no trust.
      const w = result.verdict === "dangerous" ? 3.2 : result.verdict === "suspicious" ? 1.4 : result.verdict === "unknown" ? 0 : -0.3;
      sigs.push({
        ...signal("links", `link_${result.verdict}`, w, { domain: res.summary.domain, score: result.score }),
        ...(malicious ? { override: "malicious" as const } : {}),
        // A link that is dangerous only through Google Web Risk passes that on to the message.
        ...(result.restsOnWebRisk ? { basis: "webrisk" as const } : {}),
      });
    }
    // One dangerous link decides; several safe links should not add up to a lot of trust.
    const best = sigs.sort((a, b) => b.weight - a.weight);
    // Of many links the most suspicious ones were picked, so several of them say little more than one: together they count
    // once. The others stay in the report.
    if (m.links.length > MAX_SCANNED_LINKS) best.filter((x) => x.id === "link_suspicious").slice(1).forEach((x) => (x.weight = 0));
    push({ layer: "links", status: "ok", ms: Date.now() - started, signals: best.filter((x, i) => x.weight > 0 || x.id === "link_suspicious" || i === 0), data: links });
  }

  if (opts.ai) {
    const pre = fuse(layers);
    const facts = {
      kind: m.kind,
      sender: m.from ? { name: m.from.name, domain: m.from.domain } : null,
      reply_to_domain: m.replyDomains.join(", ") || null,
      // Only what speaks against the sender: a "pass" in the text confirms nothing.
      auth_failed: (["spf", "dkim", "dmarc"] as const).filter((k) => /fail$/.test(m.auth[k] ?? "")),
      links: links.map((l) => ({ domain: l.domain, verdict: l.verdict, score: l.score })),
      preliminary_score: pre.score,
      signals: pre.topSignals.map((x) => x.id),
    };
    const text = `${m.subject ? `Subject: ${m.subject}\n` : ""}${m.body}${m.beyond ? `\n\n${m.beyond}` : ""}`;
    const whole = !m.incomplete && seenInFull(text);
    const ai = await analyzeMessageAi(redactForModel(text), facts, opts.locale);
    // The "no call to action" heuristic is a crude stand-in for reading the text. Once the
    // model has read it, its judgement replaces the heuristic.
    if (ai.status === "ok" && whole) content.signals = content.signals.filter((x) => x.id !== "msg_no_call_to_action");
    // A model that did not see the whole message cannot lower its score.
    ai.signals = ai.signals.map((x) => ({ ...x, id: x.id.replace(/^ai_/, "ai_msg_"), weight: whole ? x.weight : Math.max(0, x.weight) }));
    push(ai);
  }

  const report: Report = {
    id: crypto.randomUUID(),
    mode: "message",
    scannedAt: new Date().toISOString(),
    message: meta,
    links,
    ...(linksRated ? { linksRated } : {}),
    result: result(),
    layers,
    durationMs: Date.now() - started,
    version: "0.1.0-beta",
  };
  emit({ type: "report", report });
  return report;
}
