// Orchestrates a message scan: content and sender analysis run instantly, every link
// in the message goes through the full URL pipeline in parallel, then the AI layer.
import { analyzeMessageAi } from "./analyzers/ai";
import { fuse, type Fused } from "./analyzers/fusion";
import { analyzeMessageContent, analyzeSender } from "./analyzers/message";
import { signal, type LayerResult, type Signal } from "./analyzers/types";
import { listsChecked, webRiskMatch } from "./webrisk-advisory";
import { runScan, type LinkSummary, type MessageMeta, type Report, type ScanEvent } from "./scan";
import { parseMessage } from "./text/parse";
import { redactForModel, seenInFull } from "./text/redact";

const MAX_SCANNED_LINKS = 3;

export class EmptyMessageError extends Error {}

const RANK = { unknown: 0, safe: 0, suspicious: 1, dangerous: 2 } as const;

/**
 * A model that reads the text does not speak for the links. As far as the verdict without the model rests on a suspicious
 * or dangerous link, it is the least the message gets. And the model lowers a verdict by one step at most: "dangerous"
 * does not become "safe". It can still raise it.
 */
function limitModel(f: Fused, layers: LayerResult[], links: LinkSummary[]): Fused {
  if (!layers.some((l) => l.layer === "ai")) return f;
  const without = RANK[fuse(layers.filter((l) => l.layer !== "ai")).verdict];
  const least = Math.max(without - 1, Math.min(without, Math.max(0, ...links.map((l) => RANK[l.verdict]))));
  if (RANK[f.verdict] >= least) return f;
  const probability = least === 2 ? 0.7 : 0.35;
  return { ...f, probability, score: Math.round(probability * 100), verdict: least === 2 ? "dangerous" : "suspicious" };
}

export async function runMessageScan(
  raw: string,
  opts: { locale: "de" | "en"; ai: boolean; links?: boolean; intel?: boolean; caller?: string; signal?: AbortSignal },
  emit: (e: ScanEvent) => void,
): Promise<Report> {
  opts.signal?.throwIfAborted();
  const started = Date.now();
  const m = parseMessage(raw);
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
    const f = limitModel(fuse(layers), layers, links);
    return m.incomplete && f.verdict === "safe" ? { ...f, verdict: "unknown" as const, confidence: "low" as const } : f;
  };

  const content = analyzeMessageContent(m);
  push(content);
  const sender = analyzeSender(m, content.data?.claimedBrands ?? []);
  if (sender) push(sender);

  // Scan the links (most suspicious-looking first would need a pre-score; the first N are a good proxy).
  if (opts.links !== false && m.links.length) {
    const started = Date.now();
    const targets = m.links.slice(0, MAX_SCANNED_LINKS);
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
    push({ layer: "links", status: "ok", ms: Date.now() - started, signals: best.filter((x, i) => x.weight > 0 || i === 0), data: links });
  }

  if (opts.ai) {
    const pre = fuse(layers);
    const facts = {
      kind: m.kind,
      sender: m.from ? { name: m.from.name, domain: m.from.domain } : null,
      reply_to_domain: m.replyTo?.domain ?? null,
      auth: m.auth,
      links: links.map((l) => ({ domain: l.domain, verdict: l.verdict, score: l.score })),
      preliminary_score: pre.score,
      signals: pre.topSignals.map((x) => x.id),
    };
    const text = `${m.subject ? `Subject: ${m.subject}\n` : ""}${m.body}`;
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
    result: result(),
    layers,
    durationMs: Date.now() - started,
    version: "0.1.0-beta",
  };
  emit({ type: "report", report });
  return report;
}
