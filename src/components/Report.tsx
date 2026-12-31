"use client";

import { AlertTriangle, Check, Copy, Loader2, RotateCcw } from "lucide-react";
import clsx from "clsx";
import { useState, type ReactNode } from "react";
import type { AiVerdict } from "@/lib/analyzers/ai";
import type { BrandData } from "@/lib/analyzers/brand";
import type { IntelData } from "@/lib/analyzers/intel";
import type { LexicalData } from "@/lib/analyzers/lexical";
import type { NetworkData } from "@/lib/analyzers/network";
import type { PageData } from "@/lib/analyzers/page";
import type { RenderData } from "@/lib/analyzers/render";
import type { ReputationData } from "@/lib/analyzers/reputation";
import type { Layer, LayerResult, Signal } from "@/lib/analyzers/types";
import type { VisualData } from "@/lib/analyzers/visual";
import { CHECK_GROUPS } from "@/lib/checks";
import { fill, type Dict, type Locale } from "@/i18n";
import { signalText } from "@/lib/signal-text";
import { CheckReport } from "./CheckReport";
import { WEB_RISK_SOURCE, webRiskAdvisory } from "@/lib/webrisk-advisory";
import { notEvaluableText, whyNote } from "./report-why";
import type { ScanState } from "./Scanner";

/** The lead for a verdict that rests on Web Risk, by Google's threat type (phishing when unknown). */
const webRiskLead = (texts: Record<string, string>, type: string | undefined) => texts[type ?? ""] ?? texts.SOCIAL_ENGINEERING;

const LAYER_ORDER: Layer[] = ["intel", "reputation", "lexical", "brand", "page", "render", "pagemodel", "redirect", "network", "ai", "visual"];
// Shown only when they ran: not every link redirects, and the browser and brand check depend on the setup.
const OPTIONAL_LAYERS: Layer[] = ["render", "pagemodel", "redirect", "visual"];
const MESSAGE_LAYERS: Layer[] = ["message", "sender", "links", "ai"];

// Verdict colours are reserved for verdicts (DESIGN.md): colour, dot and word always together.
const VERDICT = {
  safe: { v: "safe", text: "text-safe", decision: "allow" },
  suspicious: { v: "warn", text: "text-warn", decision: "ask" },
  dangerous: { v: "danger", text: "text-danger", decision: "deny" },
  // Too little was checked for a verdict: neutral, neither the green of "safe" nor a warning.
  unknown: { v: "unknown", text: "text-ink-muted", decision: "ask" },
} as const;

// The check each signal belongs to, so a reason can carry the check's name as its title.
const CHECK_OF = new Map<string, string>(CHECK_GROUPS.flatMap((g) => g.checks.flatMap((c) => c.signals.map((s) => [s, c.id] as [string, string]))));

function Panel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("panel", className)}>
      <div className="head">
        <span>{title}</span>
      </div>
      <div className="body">{children}</div>
    </section>
  );
}

function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="kv">
      <dt className="text-ink-faint">{k}</dt>
      <dd className="min-w-0 break-words text-ink">{v ?? "-"}</dd>
    </div>
  );
}

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : null;

export function Report({ state, t, locale, onReset }: { state: ScanState; t: Dict; locale: Locale; onReset: () => void }) {
  const [copied, setCopied] = useState(false);
  const r = t.report;
  // A sender check as the headers state it. They are part of the pasted text, so it is not a result of ours.
  const said = (result: string | null | undefined) => (result ? `${result} (${r.saidByHeader})` : null);
  const s = t.site.report;

  if (state.phase === "error") {
    return (
      <div className="wrap">
        <div className="flex items-start gap-4 border border-danger bg-danger-soft p-6" role="alert">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" />
          <div>
            <p className="font-medium">{r.errors[(state.error ?? "scan_failed") as keyof typeof r.errors]}</p>
            <button onClick={onReset} className="link mt-2 pl-0 text-accent">{r.newScan} →</button>
          </div>
        </div>
      </div>
    );
  }

  const res = state.result;
  const done = state.phase === "done";
  const verdict = res?.verdict ?? "safe";
  const V = VERDICT[verdict];
  const noScore = verdict === "unknown";
  // A "dangerous" verdict that only a Google Web Risk match makes is shown as "likely dangerous".
  const likely = verdict === "dangerous" && Boolean(res?.restsOnWebRisk);
  const byLayer = new Map(state.layers.map((l) => [l.layer, l]));
  const get = <T,>(l: Layer) => byLayer.get(l) as LayerResult<T> | undefined;
  const advisory = webRiskAdvisory(state.layers);
  // A source that did not answer (failed, held back by a limit, or not set up) reads "not checked",
  // as the privacy policy says; a Web Risk match reads "listed".
  const sourceLabel = (name: string, status: string) =>
    status === "error" || status === "skipped" ? t.checks.status.skipped : name === WEB_RISK_SOURCE && status === "hit" ? r.sourceListed : status.toUpperCase();

  const lex = get<LexicalData>("lexical")?.data;
  const brand = get<BrandData>("brand")?.data;
  const rep = get<ReputationData>("reputation")?.data;
  const net = get<NetworkData>("network")?.data;
  const page = get<PageData>("page")?.data;
  const intel = get<IntelData>("intel")?.data;
  const aiL = get<AiVerdict>("ai");
  const rendered = get<RenderData>("render")?.data;
  const visual = get<VisualData>("visual")?.data;
  const signals = (res?.topSignals ?? []).slice(0, 6);
  const isMsg = state.mode === "message";
  const visibleLayers = isMsg
    ? MESSAGE_LAYERS.filter((l) => (l !== "sender" && l !== "links") || byLayer.has(l) || !done)
    : LAYER_ORDER.filter((l) => !OPTIONAL_LAYERS.includes(l) || byLayer.has(l) || (l === "render" && !done));
  const lead = isMsg ? r.messageLead : r.verdictLead;
  const notEvaluable = res && done && !isMsg ? notEvaluableText([...byLayer.values()], r) : null;
  const progressDone = visibleLayers.filter((l) => byLayer.has(l)).length;
  // Explain empty registration fields instead of showing a bare dash.
  const tld = state.target?.registrable.split(".").pop() ?? "";
  const reasonFor = (note: string | undefined) =>
    note === "no_dates" ? fill(r.notPublished, { tld })
    : note === "skipped_popular" ? r.skippedPopular
    : note === "failed" ? r.unavailable
    : note === "not_applicable" ? r.notApplicable
    : note === "not_queried" ? r.notQueried
    : null;
  const rdapReason = reasonFor(rep?.rdapNote);
  const ctReason = reasonFor(rep?.ctNote);
  const actions = isMsg ? r.messageActions : r.actions;
  const sender = get<{ from: { name: string; address: string } | null; replyTo: { address: string } | null; replyDomains?: string[]; auth: { spf: string | null; dkim: string | null; dmarc: string | null } }>("sender")?.data;
  const weight = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "always" });
  const checkedAt = state.report ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(state.report.scannedAt)) : null;
  const reasonTitle = (sig: Signal) => {
    const id = CHECK_OF.get(sig.id);
    return id ? t.checks.items[id] : null;
  };

  return (
    <div className="wrap" aria-live="polite" aria-busy={!done}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="crumb mb-0">{done ? s.label : s.running}</p>
        <div className="flex gap-2">
          {done && !isMsg && (
            <button
              className="btn ghost"
              onClick={() =>
                navigator.clipboard.writeText(window.location.href).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                })
              }
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? r.copied : r.copy}
            </button>
          )}
          <button className="btn ghost" onClick={onReset}>
            <RotateCcw className="size-4" /> {r.newScan}
          </button>
        </div>
      </div>

      {/* While the check runs: one chip per layer lights up as it reports. */}
      {!done && (
        <div className="mb-6">
          <div className="chips big">
            {visibleLayers.map((l) => (
              <span key={l} className={clsx(byLayer.has(l) && "live")}>
                ■ {t.layerNames[l]}
              </span>
            ))}
          </div>
          <p className="cursor">{fill(r.progress, { done: progressDone, total: visibleLayers.length })} </p>
        </div>
      )}

      {/* Verdict */}
      <div className={clsx("verdict", verdict === "unknown" && "unknown")}>
        <div className="score">
          {res ? (
            noScore ? (
              <b>
                <span aria-hidden>–</span>
                <span className="sr-only">{r.verdicts.unknown}</span>
              </b>
            ) : (
              <b className={clsx("tabular", V.text)}>{res.score}</b>
            )
          ) : (
            <b className="text-ink-faint">
              <Loader2 className="size-14 animate-spin" aria-hidden />
            </b>
          )}
          {!noScore && <span>/ 100</span>}
        </div>
        <div className="vtext">
          <h2 className={clsx("v mb-0 text-[12px]", V.v)}>
            {res ? (likely ? r.likelyDangerous : r.verdicts[verdict]) : "…"}
            {res && <span className="ml-1 text-ink-faint">({V.decision})</span>}
          </h2>
          {res && <p>{likely ? webRiskLead(r.webRiskLead[isMsg ? "message" : "url"], advisory?.type) : !isMsg && res.listsUnchecked ? r.listsUncheckedLead : lead[verdict]}</p>}
          {notEvaluable && <p>{notEvaluable}</p>}
          {isMsg && res && <p className="small">{t.messageNote}</p>}
          {/* Google's terms for warnings that rest on Web Risk: a way to learn more and the attribution, only here. */}
          {advisory && (
            <div className="mt-4 border border-hairline bg-surface-2 px-4 py-3 text-[14px]">
              <p className="font-medium text-ink">{r.webRisk.title}</p>
              <p className="mt-1 text-ink-muted">{r.webRisk.types[advisory.type] ?? r.webRisk.types.SOCIAL_ENGINEERING}</p>
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                <a href={advisory.learnMore} target="_blank" rel="noreferrer" className="font-medium text-accent underline underline-offset-4">{r.webRisk.learnMore} ↗</a>
                <a href={advisory.attribution.url} target="_blank" rel="noreferrer" className="text-ink-muted underline underline-offset-4">{advisory.attribution.text} ↗</a>
              </p>
            </div>
          )}
          {state.target && (
            <p className="small mono">
              {state.target.wrapper && <span className="block text-safe">{fill(r.unwrapped, { wrapper: state.target.wrapper })}</span>}
              <span className="break-all">{state.target.href}</span>
              {state.target.unicodeHost !== state.target.hostname && (
                <span className="block text-warn">
                  {r.shown}: {state.target.unicodeHost}
                </span>
              )}
              {page?.finalUrl && page.finalUrl !== state.target.href && (
                <span className="block">
                  {r.finalUrl}: <span className="break-all">{page.finalUrl}</span>
                </span>
              )}
              {done && res && (
                <span className="block">
                  {[checkedAt && fill(s.checkedAt, { date: checkedAt }), r.confidence[res.confidence], fill(s.duration, { s: ((state.report?.durationMs ?? 0) / 1000).toFixed(0) }), s.stored].filter(Boolean).join(", ")}
                </span>
              )}
            </p>
          )}
          {isMsg && state.message && (
            <p className="small mono">
              <span className="block">{r.checkedMessage}</span>
              {state.message.from && (
                <span className="block">
                  {r.sender}: {state.message.from.name ? `${state.message.from.name} <${state.message.from.address}>` : state.message.from.address}
                </span>
              )}
              {state.message.subject && (
                <span className="block">
                  {r.subject}: {state.message.subject}
                </span>
              )}
              <span className="line-clamp-2 block">{state.message.excerpt}</span>
              {done && res && (
                <span className="block">
                  {[checkedAt && fill(s.checkedAt, { date: checkedAt }), r.confidence[res.confidence], fill(s.duration, { s: ((state.report?.durationMs ?? 0) / 1000).toFixed(0) }), s.stored].filter(Boolean).join(", ")}
                </span>
              )}
            </p>
          )}
        </div>
      </div>

      <div className="two mt-9">
        {/* Why: the reasons in plain language, right under the verdict */}
        <div>
          <p className="crumb">{s.reasons}</p>
          <h2>{r.why}</h2>
          {(() => {
            const note = whyNote(res?.verdict, signals.length, done, r);
            return note && <p className="small">{note}</p>;
          })()}
          {signals.length > 0 && (
            <div className="table">
              {signals.map((sig, i) => {
                const risk = sig.weight > 0;
                const title = reasonTitle(sig);
                const text = signalText(t, sig);
                return (
                  <div key={`${sig.layer}-${sig.id}-${i}`} className="row">
                    <span className="num">#{i + 1}</span>
                    <span className={clsx("row-name", !title && "normal-case tracking-normal")}>
                      {title ?? text}
                      <span className="row-desc">
                        {title ? text : null}
                        {title ? " " : null}
                        <span className="sr-only">{risk ? r.raises : r.lowers}</span>
                      </span>
                    </span>
                    <span className={clsx("row-meta", risk ? "text-danger" : "text-safe")} title={risk ? r.raises : r.lowers}>
                      {s.weight} {weight.format(sig.weight)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* What to do now */}
        {res && (
          <div>
            <p className="crumb">{s.next}</p>
            <div className="steps">
              {actions[verdict].map((a, i) => (
                <div key={a} className="step">
                  <span className="n">0{i + 1}_</span>
                  <div>
                    <h3>{a}</h3>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {!isMsg && <CheckReport t={t} layers={state.layers} done={done} />}

      {isMsg && (done || state.links.length > 0) && (
        <div className="mt-12">
          <p className="crumb">{r.linksTitle}</p>
          {state.links.length === 0 ? (
            <p className="small">{done ? r.noLinks : "…"}</p>
          ) : (
            <div className="table">
              {state.links.map((l, i) => (
                <div key={l.url} className="row">
                  <span className="num">{String(i + 1).padStart(2, "0")}</span>
                  <span className="row-name normal-case tracking-normal">
                    <span className="font-mono text-[13px] break-all">{l.url}</span>
                    <span className="row-desc">{l.top[0] ? signalText(t, l.top[0]) : null}</span>
                  </span>
                  <span className={clsx("row-meta", VERDICT[l.verdict].text)}>
                    {l.verdict === "dangerous" && l.restsOnWebRisk ? r.likelyDangerous : r.verdicts[l.verdict]}
                    {l.verdict !== "unknown" && `, ${l.score}/100`}
                  </span>
                </div>
              ))}
            </div>
          )}
          {Boolean(state.report?.linksRated) && <p className="small mt-3">{r.linksRated.replace("{n}", String(state.report!.linksRated))}</p>}
        </div>
      )}

      {/* Raw data for the curious */}
      <details className="group mt-10 border border-hairline">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-4 hover:bg-surface-2">
          <span>
            <span className="crumb mb-0 text-ink">{r.nerd}</span>
            <span className="small mt-1 block">{r.nerdHint}</span>
          </span>
          <span className="font-mono text-ink-faint group-open:hidden">+</span>
          <span className="hidden font-mono text-ink-faint group-open:inline">−</span>
        </summary>

        <div className="grid gap-4 border-t border-hairline p-4 md:grid-cols-2 lg:grid-cols-3">
          <Panel title={r.log}>
            <ul className="space-y-1 font-mono text-[12px]">
              {visibleLayers.map((l) => {
                const lr = byLayer.get(l);
                const status = lr?.status ?? (done ? "skipped" : "pending");
                return (
                  <li key={l} className="flex items-center justify-between gap-3" title={lr?.note}>
                    <span className="flex items-center gap-2">
                      <span className={clsx("w-12", status === "ok" && "text-safe", status === "pending" && "text-accent", (status === "skipped" || status === "error") && "text-ink-faint")}>
                        [{r.layerStatus[status]}]
                      </span>
                      <span className={status === "ok" ? "text-ink" : "text-ink-faint"}>{t.layerNames[l]}</span>
                    </span>
                    <span className="text-ink-faint">{status === "pending" ? <Loader2 className="size-3 animate-spin" /> : lr && status === "ok" ? `${lr.ms}ms` : ""}</span>
                  </li>
                );
              })}
            </ul>
          </Panel>
          {isMsg && (
            <Panel title={r.sender} className="lg:col-span-2">
              <dl>
                <Row k={r.sender} v={sender?.from?.address ?? state.message?.from?.address ?? null} />
                <Row k={r.replyTo} v={sender?.replyTo?.address ?? (sender?.replyDomains?.join(", ") || null)} />
                <Row k="SPF" v={said(sender?.auth.spf)} />
                <Row k="DKIM" v={said(sender?.auth.dkim)} />
                <Row k="DMARC" v={said(sender?.auth.dmarc)} />
              </dl>
            </Panel>
          )}
          {!isMsg && (
            <>
              <Panel title={r.domain}>
                <dl>
                  <Row k={r.domain} v={state.target?.registrable} />
                  <Row k={r.popularity} v={rep ? (rep.popularRank ? fill(r.ranked, { n: rep.popularRank.toLocaleString() }) : r.notRanked) : null} />
                  <Row k={r.registered} v={fmtDate(rep?.registeredAt) ?? rdapReason} />
                  <Row k={r.age} v={rep?.ageDays != null ? `${rep.ageDays.toLocaleString()} ${r.days}` : rep?.rdapNote === "not_queried" ? r.ageNotChecked : rdapReason} />
                  <Row k={r.registrar} v={rep?.registrar ?? (rep?.rdapNote === "ok" ? fill(r.notPublished, { tld }) : rdapReason)} />
                  <Row k={r.firstCert} v={fmtDate(rep?.firstCertAt) ?? ctReason} />
                </dl>
              </Panel>

              <Panel title={r.tls}>
                <dl>
                  <Row k={r.issuer} v={net?.tls?.issuer} />
                  <Row k="subject" v={net?.tls?.subject} />
                  <Row k={r.validTo} v={fmtDate(net?.tls?.validTo)} />
                  <Row k="protocol" v={net?.tls?.protocol} />
                  <Row k={r.hosting} v={net?.asn ? `${net.asn.org ?? "?"} ${net.asn.asn ?? ""} ${net.asn.countryCode ?? ""}` : null} />
                  <Row k={r.mail} v={net ? ["MX", "SPF", "DMARC"].filter((_, i) => [net.mx, net.spf, net.dmarc][i]).join(", ") || "-" : null} />
                </dl>
              </Panel>

              <Panel title={r.model}>
                {lex?.modelProbability != null ? (
                  <>
                    <p className="font-display text-4xl font-light tabular">{(lex.modelProbability * 100).toFixed(1)}%</p>
                    <p className="font-mono text-[11px] text-ink-faint">p(phishing | domain name)</p>
                    <dl className="mt-3">
                      {(["sld_entropy", "sld_ngram_llr", "tld_risk", "sld_len", "is_free_hosting"] as const).map((k) => (
                        <Row key={k} k={k} v={lex.features?.[k] != null ? Number(lex.features[k]).toFixed(k.startsWith("is_") || k === "sld_len" ? 0 : 3) : null} />
                      ))}
                    </dl>
                  </>
                ) : (
                  <p className="small">-</p>
                )}
              </Panel>

              <Panel title={r.forms} className="lg:col-span-2">
                <dl className="mb-3"><Row k={r.pageTitle} v={page?.title || null} /></dl>
                {page?.forms.length ? (
                  <ul className="space-y-1.5 font-mono text-[12px]">
                    {page.forms.slice(0, 4).map((f, i) => (
                      <li key={i} className="flex flex-wrap items-center gap-2 border border-hairline px-3 py-2">
                        <span className="text-ink-faint uppercase">{f.method}</span>
                        {f.hasPassword && <span className="border border-danger px-1.5 text-danger">{r.password}</span>}
                        {f.hasCard && <span className="border border-danger px-1.5 text-danger">{r.card}</span>}
                        <span className="text-ink-faint">{r.sendsTo}</span>
                        <span className={f.external ? "text-danger" : "text-ink-muted"}>{f.actionDomain ?? f.action ?? "-"}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="small">{page ? r.noForms : "…"}</p>
                )}
                {page?.techniques.length ? (
                  <div className="chips">
                    <span className="border-0 pl-0 text-ink-faint">{r.techniques}:</span>
                    {page.techniques.map((x) => <span key={x} className="border-warn text-warn">{x}</span>)}
                  </div>
                ) : null}
                {page?.hops && page.hops.length > 1 && (
                  <div className="mt-4">
                    <p className="crumb plain mb-1.5">{r.redirects}</p>
                    <ol className="space-y-1 font-mono text-[12px]">
                      {page.hops.map((h, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="w-8 shrink-0 text-accent">{h.status}</span>
                          <span className="break-all text-ink-muted">{h.url}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </Panel>

              <Panel title={r.sources}>
                <ul className="space-y-1.5 font-mono text-[12px]">
                  {(intel?.sources ?? []).map((src) => (
                    <li key={src.name} className="flex items-center justify-between gap-2">
                      <span className="text-ink-muted">{src.name}</span>
                      <span className={clsx(src.status === "hit" ? "text-danger" : src.status === "clean" ? "text-safe" : "text-ink-faint")}>
                        [{sourceLabel(src.name, src.status)}]
                      </span>
                    </li>
                  ))}
                  {!intel && <li className="text-ink-faint">…</li>}
                </ul>
                {brand?.claimedBrands.length ? <p className="mt-4 font-mono text-[11px] text-ink-faint">brands: <span className="text-warn">{brand.claimedBrands.join(", ")}</span></p> : null}
              </Panel>
            </>
          )}

          <Panel title={r.ai} className={isMsg ? "" : "lg:col-span-2"}>
            {aiL?.status === "ok" && aiL.data ? (
              <>
                <p className="font-mono text-[12px] text-ink">
                  verdict={aiL.data.verdict} risk={Math.round(aiL.data.risk * 100)}%
                  {aiL.data.impersonated_brand ? ` brand=${aiL.data.impersonated_brand}` : ""}
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px] text-ink-muted">{aiL.data.reasons.map((x, i) => <li key={i}>{x}</li>)}</ul>
                {visual?.brand && visual.outcome !== "no_brand" && (
                  <p className={clsx("mt-3 text-[13.5px]", visual.outcome === "mismatch" ? "text-danger" : visual.outcome === "official" ? "text-safe" : "text-ink-muted")}>
                    {fill(visual.outcome === "mismatch" ? r.visualMismatch : visual.outcome === "official" ? r.visualOfficial : r.visualUnverified, {
                      brand: visual.brand,
                      domain: visual.domain,
                    })}
                  </p>
                )}
              </>
            ) : aiL?.status === "error" ? (
              <p className="font-mono text-[12px] text-ink-faint">{aiL.note}</p>
            ) : done ? (
              <p className="small">{r.aiOff}</p>
            ) : (
              <Loader2 className="size-4 animate-spin text-ink-muted" />
            )}
          </Panel>

          {!isMsg && done && rendered?.screenshot && (
            <Panel title="screenshot">
              {/* The promise about where the shot was taken stands above the image, never under it. */}
              <p className="small mb-2">{r.screenshotOwn}</p>
              <figure className="plate">
                <div className="plate-img">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={rendered.screenshot} alt="Screenshot" className="w-full" />
                </div>
              </figure>
            </Panel>
          )}
        </div>
      </details>
    </div>
  );
}
