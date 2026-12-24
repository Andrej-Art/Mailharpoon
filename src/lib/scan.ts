// Orchestrates all layers. Fast, offline layers run first so the UI can show
// a preliminary verdict instantly; network layers stream in as they finish.
import { analyzeAi, type AiVerdict } from "./analyzers/ai";
import { analyzeBrand, isMailProvider, ownsBrand, type BrandData } from "./analyzers/brand";
import { fuse, withEvidence, type Fused } from "./analyzers/fusion";
import { analyzeIntel } from "./analyzers/intel";
import { WEB_RISK_SOURCE, webRiskInUse } from "./webrisk-advisory";
import { analyzeLexical } from "./analyzers/lexical";
import { analyzeNetwork } from "./analyzers/network";
import { analyzePage, type PageData } from "./analyzers/page";
import { analyzePageModel } from "./analyzers/page-model";
import { analyzeRender, type RenderData } from "./analyzers/render";
import { isUserContentHost, popularRank } from "./analyzers/reputation";
import { analyzeReputation } from "./analyzers/reputation";
import { LAYER_FAILED, signal, type Layer, type LayerResult } from "./analyzers/types";
import { unwrapUrl } from "./analyzers/unwrap";
import { analyzeVisual } from "./analyzers/visual";
import { parseTarget, type ParsedTarget } from "./analyzers/url";

export type ScanTarget = Pick<ParsedTarget, "href" | "hostname" | "unicodeHost" | "registrable" | "scheme" | "isIp"> & {
  /** Set when the pasted link was wrapped by a security gateway (Safe Links, Proofpoint ...). */
  wrapper?: string;
  original?: string;
};

export interface MessageMeta {
  kind: "email" | "text";
  subject: string | null;
  from: { name: string; address: string; domain: string } | null;
  excerpt: string;
  linkCount: number;
  /** Not all of the message was read. */
  incomplete?: boolean;
}

export interface LinkSummary {
  url: string;
  text?: string;
  score: number;
  verdict: Fused["verdict"];
  top: Report["result"]["topSignals"];
  domain: string;
  /** Google Web Risk's threat type when the link is on its list (src/lib/webrisk-advisory.ts). */
  webRisk?: string;
  /** The link's "dangerous" verdict rests on that match alone. */
  restsOnWebRisk?: boolean;
  /** No verdict for the link because a threat list that is set up could not be asked. */
  listsUnchecked?: boolean;
  /** The threat lists the link check asked (src/lib/webrisk-advisory.ts, listsChecked). */
  lists?: string[];
}

export interface Report {
  id: string;
  mode: "url" | "message";
  scannedAt: string;
  target?: ScanTarget;
  message?: MessageMeta;
  links?: LinkSummary[];
  /** How many further links of a message were rated by their address only. */
  linksRated?: number;
  result: Fused;
  layers: LayerResult[];
  durationMs: number;
  version: string;
}

export type ScanEvent =
  | { type: "target"; target: ScanTarget }
  | { type: "message"; message: MessageMeta }
  | { type: "link"; link: LinkSummary }
  | { type: "layer"; layer: LayerResult; preliminary: Fused }
  | { type: "report"; report: Report }
  | { type: "error"; code: string };

const timeout = <T,>(p: Promise<T>, ms: number, fallback: T) =>
  Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

// Limits of the two layers that read a page, and the time by which reading has to answer, so that a page that was there
// but not read is reported as that and not as a timeout.
const PAGE_MS = 14_000;
const RENDER_MS = 24_000;
const reading = (caller: string | undefined, ms: number) => ({ caller, by: Date.now() + ms });

const timedOut = (layer: LayerResult["layer"]): LayerResult => ({ layer, status: "error", ms: 0, signals: [], note: "timeout" });
/**
 * The threat lists ran out of time. When Google Web Risk is set up it was not asked either: it counts
 * as "not checked" (status "error"), as a failed lookup does, so the check is not "safe" on that basis.
 */
export const intelTimedOut = (): LayerResult => ({
  ...timedOut("intel"),
  ...(webRiskInUse() ? { data: { sources: [{ name: WEB_RISK_SOURCE, status: "error" }] } } : {}),
});

/**
 * A layer that throws counts as "error" (not checked) and the others go on. Its evidence is missing, so the result is
 * at most "unknown", never "safe" (LAYER_FAILED in withEvidence). The threat lists carry the same data as when they
 * run out of time.
 */
const failed = (layer: Layer): LayerResult => ({ ...(layer === "intel" ? intelTimedOut() : timedOut(layer)), note: LAYER_FAILED });
const guarded = (layer: Layer, p: () => Promise<LayerResult>): Promise<LayerResult> =>
  Promise.resolve()
    .then(p)
    .catch((e) => {
      console.error(`layer ${layer} failed`, e);
      return failed(layer);
    });
function guardedNow(layer: Layer, f: () => LayerResult): LayerResult {
  try {
    return f();
  } catch (e) {
    console.error(`layer ${layer} failed`, e);
    return failed(layer);
  }
}

/** `signal`: ends the check early. The browser closes at once, no further layer starts, and the promise rejects with the abort reason. */
export async function runScan(raw: string, opts: { locale: "de" | "en"; ai: boolean; intel?: boolean; render?: boolean; caller?: string; signal?: AbortSignal }, emit: (e: ScanEvent) => void): Promise<Report> {
  opts.signal?.throwIfAborted();
  const started = Date.now();
  // Check the real destination, not the security gateway that rewrote the link.
  const pasted = parseTarget(raw);
  const unwrapped = unwrapUrl(pasted.href);
  const t = unwrapped.wrapper ? parseTarget(unwrapped.url) : pasted;
  const target: ScanTarget = {
    href: t.href,
    hostname: t.hostname,
    unicodeHost: t.unicodeHost,
    registrable: t.registrable,
    scheme: t.scheme,
    isIp: t.isIp,
    ...(unwrapped.wrapper ? { wrapper: unwrapped.wrapper, original: pasted.href } : {}),
  };
  emit({ type: "target", target });

  const layers: LayerResult[] = [];
  const push = (l: LayerResult) => {
    layers.push(l);
    emit({ type: "layer", layer: l, preliminary: withEvidence(fuse(layers), layers, t.href) });
    return l;
  };

  push(guardedNow("lexical", () => analyzeLexical(t)));
  push(guardedNow("brand", () => analyzeBrand(t)));

  const pageP = guarded("page", () => timeout(analyzePage(t, reading(opts.caller, PAGE_MS - 500)), PAGE_MS, timedOut("page"))).then(push);
  // The browser run starts once the plain fetch is in, so it only reports what the fetch missed.
  const renderP =
    opts.render === false
      ? Promise.resolve(undefined)
      : pageP
          .then((p) => guarded("render", () => timeout(analyzeRender(t, p as LayerResult<PageData>, { reading: reading(opts.caller, RENDER_MS - 2000), limitMs: RENDER_MS - 500, signal: opts.signal }), RENDER_MS, timedOut("render"))))
          .then((r) => (r.status === "skipped" ? undefined : push(r)));
  const [, , , page, render] = await Promise.all([
    guarded("reputation", () => timeout(analyzeReputation(t, opts.caller), 9_000, timedOut("reputation"))).then(push),
    guarded("network", () => timeout(analyzeNetwork(t), 9_000, timedOut("network"))).then(push),
    // Intel also checks the final URL after redirects, so it waits for the page fetch.
    pageP.then((p) => {
      if (opts.signal?.aborted) return timedOut("intel"); // the lists have a budget; the result is thrown away below
      if (opts.intel === false) return push({ layer: "intel", status: "skipped", ms: 0, signals: [], note: "disabled" });
      const final = (p.data as PageData | undefined)?.finalUrl;
      return guarded("intel", () => timeout(analyzeIntel(t, final && final !== t.href ? [final] : [], opts.caller), 6_000, intelTimedOut())).then(push);
    }),
    pageP,
    renderP,
  ]);
  opts.signal?.throwIfAborted();
  const rendered = render?.status === "ok" ? (render.data as RenderData) : undefined;
  // The page model reads what the visitor sees: the rendered DOM when the browser ran, else the fetched HTML.
  const pageModel = guardedNow("pagemodel", () => analyzePageModel(page as LayerResult<PageData>, render as LayerResult<RenderData> | undefined));
  if (pageModel.status !== "skipped") push(pageModel);

  // Where the visitor actually lands matters more than the link they clicked (shorteners,
  // open redirects, cloaking). Re-run the offline layers on the destination.
  const finalUrl = (page.data as PageData | undefined)?.finalUrl;
  if (finalUrl) {
    try {
      const dest = parseTarget(finalUrl);
      if (dest.registrable !== t.registrable) {
        const started = Date.now();
        const sigs = [...analyzeLexical(dest).signals, ...analyzeBrand(dest).signals];
        const rank = popularRank(dest.registrable);
        if (rank && rank <= 10_000 && !isUserContentHost(dest)) sigs.push(signal("redirect", "dest_popular", -2.0, { domain: dest.registrable, rank }));
        // A link that only forwards to the official site of the brand in its name is harmless:
        // the visitor ends up at the real bank (volksbank-mittelhessen.de to vb-mittelhessen.de).
        const claimed = (layers.find((l) => l.layer === "brand")?.data as BrandData | undefined)?.claimedBrands ?? [];
        const owned = isMailProvider(dest.registrable) ? undefined : claimed.find((b) => ownsBrand(dest.registrable, b));
        if (owned && !isUserContentHost(dest)) sigs.push(signal("redirect", "dest_official_brand", -2.6, { brand: owned, domain: dest.registrable }));
        push({
          layer: "redirect",
          status: "ok",
          ms: Date.now() - started,
          signals: sigs.map((x) => ({ ...x, layer: "redirect" as const })),
          data: { destination: dest.href, domain: dest.registrable },
        });
      }
    } catch {}
  }

  if (opts.ai) {
    const pre = fuse(layers);
    const facts = {
      preliminary_score: pre.score,
      signals: pre.topSignals.map((s) => ({ id: s.id, ...s.params })),
    };
    // The rendered DOM shows what the visitor sees, including forms built by scripts.
    const pageData = rendered ? { ...rendered.page, hops: (page.data as PageData | undefined)?.hops ?? [] } : (page.data as PageData | undefined);
    const ai = push(await guarded("ai", () => timeout(analyzeAi(t, pageData, facts, opts.locale, rendered?.screenshot), 22_000, timedOut("ai"))));
    const landed = rendered?.finalUrl ?? (page.data as PageData | undefined)?.finalUrl;
    if (ai.status === "ok" && ai.data && landed && (rendered || (page.data as PageData | undefined)?.fetched)) {
      try {
        push(analyzeVisual(ai.data as AiVerdict, landed));
      } catch {}
    }
  }

  const report: Report = {
    id: crypto.randomUUID(),
    mode: "url",
    scannedAt: new Date().toISOString(),
    target,
    result: withEvidence(fuse(layers), layers, t.href),
    layers,
    durationMs: Date.now() - started,
    version: "0.1.0-beta",
  };
  emit({ type: "report", report });
  return report;
}
