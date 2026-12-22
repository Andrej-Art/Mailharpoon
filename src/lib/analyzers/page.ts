// Live page inspection: fetch the page (SSRF-safe) and read it in a worker (page-inspect.ts has the rules).
import { safeFetch } from "@/lib/net/safe-fetch";
import { inspectPage, PageNotEvaluable, warmPageWorker, type ReadOptions } from "@/lib/page-worker/client";
import { emptyPageData, isHtmlType, reg, type PageData } from "./page-inspect";
import { LAYER_FAILED, signal, type LayerResult, type Signal } from "./types";
import type { ParsedTarget } from "./url";

export * from "./page-inspect";

export async function analyzePage(t: ParsedTarget, reading?: ReadOptions): Promise<LayerResult<PageData>> {
  const start = Date.now();
  const s: Signal[] = [];
  const P = "page" as const;

  warmPageWorker();
  const res = await safeFetch(t.href);
  const finalDomain = reg(res.finalUrl) ?? t.registrable;
  const base: PageData = {
    ...emptyPageData(res.finalUrl, finalDomain),
    fetched: res.ok,
    error: res.error,
    status: res.status,
    hops: res.hops,
    serverHeader: res.headers["server"] ?? null,
  };

  // Redirect behaviour
  const crossDomainHops = new Set(res.hops.map((h) => reg(h.url)).filter(Boolean));
  if (finalDomain !== t.registrable) s.push(signal(P, "cross_domain_redirect", 0.6, { from: t.registrable, to: finalDomain }));
  if (res.hops.length >= 4 || crossDomainHops.size >= 3) s.push(signal(P, "redirect_chain", 0.5, { hops: res.hops.length }));

  if (!res.ok || !res.body) {
    return {
      layer: "page",
      status: res.ok ? "ok" : "error",
      ms: Date.now() - start,
      signals: s,
      data: base,
      note: res.error,
    };
  }

  try {
    s.push(...(await inspectPage(res.body, res.finalUrl, t, base, reading)));
  } catch (e) {
    // Not read: no statement about the content, so the check cannot call the page safe on it. Where the link led to
    // stays known, so the other layers still check the destination.
    if (!(e instanceof PageNotEvaluable)) console.error("layer page failed", e);
    base.content = false;
    return { layer: "page", status: "error", ms: Date.now() - start, signals: s, data: base, note: e instanceof PageNotEvaluable ? e.note : LAYER_FAILED };
  }
  // Only an HTML document is a page that was read; JSON, plain text or a script is not.
  if (!isHtmlType(res.contentType)) base.content = false;
  return { layer: "page", status: "ok", ms: Date.now() - start, signals: s, data: base };
}
