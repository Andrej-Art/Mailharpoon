import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  BrainCircuit,
  Eye,
  FlaskConical,
  Fingerprint,
  Globe,
  KeyRound,
  Layers,
  Link2,
  MessageSquareText,
  Radar,
  RefreshCw,
  Scale,
  Server,
  ShieldEllipsis,
  ShieldQuestion,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import card from "../../../../ml/model-card.json";
import wordingCard from "../../../../ml/message-model-card.json";
import kb from "@/lib/data/brand-kb.json";
import { evalHistory, latestEval } from "@/lib/eval";
import { PRIOR, fuse } from "@/lib/analyzers/fusion";
import { signal } from "@/lib/analyzers/types";
import { wilson } from "@/lib/eval-stats";
import { showsRun } from "@/content/measurements";
import { SiteFooter, SiteNav } from "@/components/Site";
import { Window } from "@/components/os/Window";
import { DomainReader, GrowBar } from "@/components/DomainReader";
import { readDomain } from "@/lib/domain-reading";
import { fill, getDict, isLocale } from "@/i18n";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const m = getDict(locale).methodology;
  return {
    title: m.title,
    description: m.description,
    alternates: { canonical: `/${locale}/methodology`, languages: { de: "/de/methodology", en: "/en/methodology", "x-default": "/en/methodology" } },
  };
}

const SOURCES = [
  ["UCI 2024", "Prasad & Chandra: PhiUSIIL, a diverse security profile empowered phishing URL detection framework", "https://archive.ics.uci.edu/dataset/967/phiusiil+phishing+url+dataset"],
  ["USENIX Security 2021", "Lin et al.: Phishpedia, reference-based visual phishing detection", "https://www.usenix.org/conference/usenixsecurity21/presentation/lin"],
  ["USENIX Security 2022", "Liu et al.: PhishIntention, intention-based phishing detection", "https://www.usenix.org/conference/usenixsecurity22/presentation/liu-ruofan"],
  ["USENIX Security 2024", "Li et al.: KnowPhish, LLM and brand knowledge for phishing detection", "https://www.usenix.org/conference/usenixsecurity24/presentation/li-yuexin"],
  ["Zenodo 2023", "Phishing Website Dataset: 10,395 phishing and legitimate pages with HTML (CC BY 4.0), used for the page model", "https://zenodo.org/records/8041387"],
  ["NDSS 2019", "Le Pochat et al.: Tranco, a research-oriented top sites ranking", "https://tranco-list.eu/"],
  ["arXiv 2026", "Hasan & BusiReddyGari: Benchmarking LLMs for zero- and few-shot phishing URL detection", "https://arxiv.org/abs/2602.02641"],
  ["Unicode UTS #39", "Unicode security mechanisms: confusable characters", "https://www.unicode.org/reports/tr39/"],
] as const;

// Example names for the animated model reader: a brand clone, a random string, a well-known site and a small local business.
const READINGS = ["paypal-konto-verifizierung.top", "xk7q2vbn9.top", "wikipedia.org", "baeckerei-mueller.de"].map(readDomain);

// The fusion worked example: a 12-day-old domain asking for a password over valid TLS.
const EXAMPLE = [
  ["young", "reputation", 1.9],
  ["login", "page", 0.8],
  ["tls", "network", -0.2],
] as const;
const example = fuse(EXAMPLE.map(([id, layer, w]) => ({ layer, status: "ok", ms: 0, signals: [signal(layer, id, w)] })));
const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(1)}`;

const LAYERS = [
  ["intel", Radar],
  ["reputation", Globe],
  ["lexical", Link2],
  ["brand", Fingerprint],
  ["page", KeyRound],
  ["network", Server],
  ["visual", Eye],
  ["ai", Sparkles],
] as const;

const LOOP_ICONS = [FlaskConical, Scale, BrainCircuit, ShieldQuestion];

/** Section eyebrow with an icon (DESIGN.md: eyebrow). */
function Kicker({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <p className="eyebrow inline-flex items-center gap-2">
      <Icon className="size-4 text-accent" aria-hidden />
      {children}
    </p>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-4 text-[clamp(1.6rem,3.4vw,2.4rem)] leading-[1.15] font-bold tracking-tight">{children}</h2>;
}

export default async function Methodology({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const m = t.methodology;
  const num = new Intl.NumberFormat(locale);
  const pct = (x: number) => `${num.format(Math.round(x * 1000) / 10)} %`;
  const date = (d: string, month: "long" | "short" = "long") =>
    new Intl.DateTimeFormat(locale, { day: "numeric", month, year: month === "long" ? "numeric" : undefined, timeZone: "UTC" }).format(new Date(d));

  const at = (threshold: number) => latestEval.metrics.find((r) => r.threshold === threshold)!;
  // The 95 % Wilson range of a rate measured on n links, so a small sample is never overstated.
  const range = (rate: number, n: number) => {
    const w = wilson(Math.round(rate * n), n);
    return fill(m.interval, { low: pct(w.low), high: pct(w.high) });
  };
  const { phishing, legitimate } = latestEval.sample;
  const candidate = latestEval.candidate;
  const kbCount = num.format(Math.floor(kb.orgs.length / 1000) * 1000);
  const train = num.format(card.train_size);
  // The first live run from the model card, then every stored weekly run.
  // Measured rates only from runs cleared for publication (src/content/measurements.ts).
  const measured = showsRun(latestEval.date);
  const audited = showsRun(card.audit.date);
  const wordingMeasured = showsRun(wordingCard.created);
  const history: { date: string; population?: string; metrics: { threshold: number; recall: number; fpr: number }[] }[] = [
    { date: card.live_eval.date, metrics: card.live_eval.rows },
    ...evalHistory(),
  ].filter((run) => showsRun(run.date));
  // The first run measured on another population of real websites (robots.txt): a break in the series.
  const breakAt = history.findIndex((run, i) => i > 0 && (run.population ?? "") !== (history[i - 1].population ?? ""));

  // Change log: hand-written detection changes plus one entry per stored weekly run, newest first.
  // Runs before 4 November used a smaller sample and are only shown in the chart above.
  const runEntries = evalHistory()
    .filter((run) => run.sample && run.date >= "2026-11-04" && showsRun(run.date))
    .map((run) => {
      const r = (rows: typeof run.metrics, threshold: number) => rows.find((x) => x.threshold === threshold)!;
      const parts = (rows: typeof run.metrics) => ({
        caught: pct(r(rows, 70).recall),
        flagged: pct(r(rows, 35).recall),
        falseAlarms: pct(r(rows, 70).fpr),
        falseFlagged: pct(r(rows, 35).fpr),
      });
      const text = fill(m.changelogRun, { ...run.sample!, ...parts(run.metrics) });
      return [run.date, run.candidate ? `${text} ${fill(m.changelogCandidate, parts(run.candidate))}` : text] as [string, string];
    });
  const changelog = [...runEntries, ...m.changelog].sort((a, b) => b[0].localeCompare(a[0]));

  const weekly = measured
    ? [
        [fill(m.log.caught, { pct: pct(at(70).recall) }), fill(m.log.week, { date: date(latestEval.date, "short") })],
        [fill(m.log.falseAlarms, { pct: pct(1 - at(70).fpr) }), fill(m.log.week, { date: date(latestEval.date, "short") })],
      ]
    : [];
  const log = [
    ...weekly,
    [fill(m.log.train, { n: train }), m.log.model],
    [fill(m.log.kb, { n: kbCount }), "Wikidata"],
    [m.log.layers, m.log.perLink],
  ];

  return (
    <>
      <SiteNav t={t} locale={locale} path="/methodology" />
      <main className="mx-auto max-w-6xl space-y-10 px-4 pt-10 pb-4">
        {/* ---------- Intro ---------- */}
        <Window as="article" title={t.os.windows.methodology} bodyClassName="p-0" hideTitle>
          <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div className="p-5 sm:p-10">
              <Kicker icon={BookOpen}>{m.label}</Kicker>
              <h1 className="mt-5 text-[clamp(2.2rem,5.4vw,3.6rem)] leading-[1.05] font-bold tracking-tight">{m.title}</h1>
              <p className="measure mt-6 text-lg leading-[1.6] text-muted">{m.lead}</p>
            </div>
            <div className={`relative border-t border-line p-5 sm:p-8 lg:border-t-0 lg:border-l bg-panel-2`}>
              <ol className="relative space-y-2.5">
                {log.map(([text, meta], i) => (
                  <li key={text} className="flex flex-wrap items-center gap-x-3 gap-y-1 border border-line-strong bg-panel/95 px-4 py-3 shadow-[3px_3px_0_0_rgb(0_0_0/0.5)]">
                    <span className={i < weekly.length ? "size-2 shrink-0 bg-ok" : "size-2 shrink-0 bg-harpoon"} aria-hidden />
                    <span className="min-w-0 flex-1 basis-48 font-mono text-[14px] tracking-wide text-fg uppercase">{text}</span>
                    <span className="shrink-0 font-mono text-[14px] text-dim max-sm:basis-full max-sm:pl-5">{meta}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* Results row */}
          <div className="border-t border-line p-5 sm:p-10">
            <Kicker icon={FlaskConical}>{m.resultsLabel}</Kicker>
            <div className="grid gap-4 lg:grid-cols-2 lg:items-end">
              <H2>{measured ? m.resultsTitle : t.beta.measurementTitle}</H2>
              <p className="max-w-xl text-muted lg:justify-self-end">{measured ? m.resultsLead : t.beta.measurementPending}</p>
            </div>
            {measured && (
            <dl className="mt-8 grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
              {[
                [at(70).recall, phishing, m.results.dangerous],
                [at(35).recall, phishing, m.results.flagged],
                [at(70).fpr, legitimate, m.results.falseAlarms],
                ...(audited ? [[card.audit.own_domain_recall, card.audit.own_domain_n, m.results.model]] : []),
              ].map(([rate, n, label]) => (
                <div key={label} className="flex min-h-40 flex-col justify-between bg-panel p-5">
                  <dd>
                    <span className="block font-mono text-[clamp(2rem,4vw,2.8rem)] leading-none font-bold text-fg">{pct(rate as number)}</span>
                    <span className="mt-2 block font-mono text-[14px] text-dim">{range(rate as number, n as number)}</span>
                  </dd>
                  <dt className="mt-6 text-sm text-muted">{label}</dt>
                </div>
              ))}
            </dl>
            )}
          </div>
        </Window>

        {/* ---------- Layers: sticky heading, cards stacking on scroll (on phones each card slides over the last, leaving a sliver) ---------- */}
        <Window title={m.layersLabel} hideTitle>
          <div className="grid gap-10 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] [&>*]:min-w-0">
            <div className="h-fit lg:sticky lg:top-20">
              <Kicker icon={Layers}>{m.layersLabel}</Kicker>
              <H2>{m.layersTitle}</H2>
              <p className="mt-4 text-muted">{m.layersLead}</p>
            </div>
            <ol className="space-y-6 lg:space-y-10">
              {LAYERS.map(([key, Icon], i) => {
                const layer = m.layers[key];
                return (
                  <li
                    key={key}
                    className="sticky top-[calc(4.5rem+var(--i)*0.75rem)] border border-line-strong bg-panel-2 max-lg:shadow-[0_-10px_24px_rgb(0_0_0/0.45)] lg:top-[calc(5rem+var(--i)*2.6rem)]"
                    style={{ "--i": i } as React.CSSProperties}
                  >
                    {/* Tab strip: every card shows all eight, with its own one lit, so the stack reads like a file folder. */}
                    <div className="grid h-[2.6rem] grid-cols-8 border-b border-line-strong bg-panel" aria-hidden>
                      {LAYERS.map(([k], j) => (
                        <span
                          key={k}
                          className={
                            j === i
                              ? "grid place-items-center bg-harpoon font-mono text-[14px] text-void"
                              : "grid place-items-center border-l border-line font-mono text-[14px] text-dim first:border-l-0"
                          }
                        >
                          0{j + 1}
                        </span>
                      ))}
                    </div>
                    <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-[minmax(0,1fr)_15rem]">
                      <div>
                        <h3 className="flex items-center gap-3 text-xl font-bold">
                          <span className="font-mono text-2xl text-harpoon">0{i + 1}</span>
                          {layer.name}
                        </h3>
                        <p className="mt-3 leading-relaxed text-muted">{fill(layer.text, { kb: kbCount })}</p>
                        <p className="mt-5 flex flex-wrap gap-1.5">
                          {layer.tech.map((x) => (
                            <span key={x} className="tag">
                              {x}
                            </span>
                          ))}
                        </p>
                      </div>
                      <div className={`relative flex flex-col justify-end border border-line p-3 bg-panel-2 md:min-h-44`}>
                        <span className="absolute top-3 left-3 hidden size-11 place-items-center md:grid border border-harpoon bg-panel text-harpoon shadow-[3px_3px_0_0_rgb(0_0_0/0.5)]">
                          <Icon className="size-5" aria-hidden />
                        </span>
                        <div className="rounded-[10px] border border-line-strong bg-panel/95 p-3 font-mono text-[14px]">
                          <p className="mb-1.5 font-sans text-[14px] text-dim uppercase">{m.example}</p>
                          <dl>
                          {layer.readout.map(([k, v]) => (
                            <div key={k} className="flex justify-between gap-3 py-0.5">
                              <dt className="text-dim">{k}</dt>
                              <dd className="truncate text-right text-fg">{v}</dd>
                            </div>
                          ))}
                          </dl>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </Window>

        {/* ---------- Fusion ---------- */}
        <Window title={m.fusionLabel} hideTitle>
          <div className="grid gap-10 lg:grid-cols-2 [&>*]:min-w-0">
            <div>
              <Kicker icon={Scale}>{m.fusionLabel}</Kicker>
              <H2>{m.fusionTitle}</H2>
              <p className="mt-4 leading-relaxed text-muted">{m.fusion}</p>
            </div>
            <div className="space-y-5 self-end">
              {/* A worked example, scored by the live fusion code so the numbers can never drift from it. */}
              <div className="border border-line bg-void p-4 font-mono text-[14px] sm:p-5">
                <p className="eyebrow mb-3">{m.fusionExample.title}</p>
                <dl>
                  {[[m.fusionExample.start, PRIOR] as const, ...EXAMPLE.map(([k, , w]) => [m.fusionExample[k], w] as const)].map(([label, w]) => (
                    <div key={label} className="flex justify-between gap-4 border-b border-line py-1.5">
                      <dt className="text-muted">{label}</dt>
                      <dd className={w > 0 ? "text-bad" : "text-ok"}>{signed(w)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-4 pt-2 text-fg">
                    <dt>{m.fusionExample.sum}</dt>
                    <dd>{signed(example.logit)}</dd>
                  </div>
                  <div className="flex justify-between gap-4 pt-1 text-fg">
                    <dt>{m.fusionExample.result}</dt>
                    <dd className="font-bold text-bad">
                      {example.score} · {m.bands[example.verdict as keyof typeof m.bands]}
                    </dd>
                  </div>
                </dl>
              </div>
              <div>
                <div className="relative grid h-3 grid-cols-[35fr_35fr_30fr] border border-line-strong">
                  <span className="bg-ok/70" />
                  <span className="border-x border-void bg-warn/80" />
                  <span className="bg-bad/80" />
                  <span className="absolute -top-1.5 -bottom-1.5 w-0.5 bg-fg" style={{ left: `${example.score}%` }} aria-hidden />
                </div>
                <div className="mt-2 grid grid-cols-[35fr_35fr_30fr] gap-1 font-mono text-[14px] text-muted">
                  <span className="flex flex-col sm:block">
                    <span className="text-fg">0</span> <span className="max-sm:hidden">·</span> {m.bands.safe}
                  </span>
                  <span className="flex flex-col sm:block">
                    <span className="text-fg">35</span> <span className="max-sm:hidden">·</span> {m.bands.suspicious}
                  </span>
                  <span className="flex flex-col sm:block">
                    <span className="text-fg">70</span> <span className="max-sm:hidden">·</span> {m.bands.dangerous}
                  </span>
                </div>
                <p className="mt-3 flex gap-2 text-sm text-muted">
                  <ShieldEllipsis className="mt-0.5 size-4 shrink-0 text-ink" aria-hidden />
                  <span>{m.bandsUnknown}</span>
                </p>
              </div>
              <details className="group border border-line">
                <summary className="cursor-pointer px-4 py-2.5 font-mono text-[14px] text-muted hover:text-fg">{m.fusionExample.formula}</summary>
                <pre className="overflow-x-auto border-t border-line bg-void p-4 font-mono text-[14px] leading-relaxed text-fg">
                  {`logit   = prior + Σ_layer clamp(Σ weights, −4, 4.5)
p       = 1 / (1 + e^(−logit))
          // list hit ⇒ p ≥ 0.98
verdict = dangerous  if p ≥ .70
          suspicious if p ≥ .35`}
                </pre>
              </details>
            </div>
          </div>
        </Window>

        {/* ---------- Model ---------- */}
        <Window title={m.modelLabel} bodyClassName="p-0" hideTitle>
          <div className="grid lg:grid-cols-2 [&>*]:min-w-0">
            <div className="p-5 sm:p-10">
              <Kicker icon={BrainCircuit}>{m.modelLabel}</Kicker>
              <H2>{m.modelTitle}</H2>
              {m.model.map((p) => (
                <p key={p} className="mt-4 leading-relaxed text-muted">
                  {p}
                </p>
              ))}
              <ul className="mt-6 space-y-2">
                {m.modelFacts.map((f) => (
                  <li key={f} className="flex items-stretch border border-line">
                    <span className="grid w-10 shrink-0 place-items-center border-r border-line text-harpoon">
                      <ArrowRight className="size-4" aria-hidden />
                    </span>
                    <span className="px-4 py-2.5 text-sm text-fg">{fill(f, { n: train, features: card.features.length })}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className={`flex flex-col justify-center gap-5 border-t border-line p-5 sm:p-10 lg:border-t-0 lg:border-l bg-panel-2`}>
              <DomainReader readings={READINGS} t={m.reader} />
              <div className="border border-line-strong bg-panel/95 p-5">
                {!audited && <p className="mb-5 text-body text-muted">{t.beta.measurementPending}</p>}
                {audited && [
                  [m.modelBars.fresh, fill(m.modelBars.freshNote, { n: num.format(card.audit.own_domain_n) }), card.audit.own_domain_recall],
                  [m.modelBars.falseAlarms, fill(m.modelBars.falseAlarmsNote, { n: num.format(card.audit.legit_n) }), card.audit.legit_false_positive_rate],
                  [m.modelBars.auc, m.modelBars.aucNote, card.audit.own_domain_roc_auc],
                ].map(([label, note, value]) => (
                  <div key={label as string} className="mb-6 last:mb-0">
                    <p className="flex items-baseline gap-3">
                      <span className="shrink-0 font-mono text-4xl whitespace-nowrap text-fg tabular-nums">{pct(value as number)}</span>
                      <span className="text-sm text-fg">{label}</span>
                    </p>
                    <div className="mt-2">
                      <GrowBar value={value as number} />
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-muted">{note}</p>
                  </div>
                ))}
                <p className={`font-mono text-[14px] text-dim ${audited ? "mt-5 border-t border-line pt-4" : ""}`}>
                  {fill(m.modelLine, { trees: card.iterations, features: card.features.length, n: train })}
                </p>
              </div>
            </div>
          </div>
        </Window>

        {/* ---------- Wording model for German messages ---------- */}
        <Window title={m.wordingLabel} bodyClassName="p-0" hideTitle>
          <div className="grid lg:grid-cols-2 [&>*]:min-w-0">
            <div className="p-5 sm:p-10">
              <Kicker icon={MessageSquareText}>{m.wordingLabel}</Kicker>
              <H2>{m.wordingTitle}</H2>
              {m.wording.map((p) => (
                <p key={p} className="mt-4 leading-relaxed text-muted">
                  {p}
                </p>
              ))}
              <ul className="mt-6 space-y-2">
                {m.wordingFacts.map((f) => (
                  <li key={f} className="flex items-stretch border border-line">
                    <span className="grid w-10 shrink-0 place-items-center border-r border-line text-harpoon">
                      <ArrowRight className="size-4" aria-hidden />
                    </span>
                    <span className="px-4 py-2.5 text-sm text-fg">{f}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className={`flex flex-col justify-center gap-5 border-t border-line p-5 sm:p-10 lg:border-t-0 lg:border-l bg-panel-2`}>
              <div className="border border-line-strong bg-panel/95 p-5">
                {!wordingMeasured && <p className="text-body text-muted">{t.beta.measurementPending}</p>}
                {wordingMeasured && (() => {
                  const g = wordingCard.evaluation_in_mailharpoon.german_test_time_split;
                  return [
                    [m.wordingBars.suspicious, g.with_wording_layer.at_least_suspicious, g.today.at_least_suspicious],
                    [m.wordingBars.dangerous, g.with_wording_layer.dangerous, g.today.dangerous],
                    [m.wordingBars.falseAlarms, g.with_wording_layer.false_suspicious, g.today.false_suspicious],
                  ].map(([label, value, before]) => (
                    <div key={label as string} className="mb-6 last:mb-0">
                      <p className="flex items-baseline gap-3">
                        <span className="shrink-0 font-mono text-4xl whitespace-nowrap text-fg tabular-nums">{pct(value as number)}</span>
                        <span className="text-sm text-fg">{label}</span>
                      </p>
                      <div className="mt-2">
                        <GrowBar value={value as number} />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-muted">{fill(m.wordingBars.before, { pct: pct(before as number) })}</p>
                    </div>
                  ));
                })()}
                {wordingMeasured && <p className="mt-5 border-t border-line pt-4 font-mono text-[14px] text-dim">{m.wordingBars.note}</p>}
              </div>
            </div>
          </div>
        </Window>

        {/* ---------- Improvement loop ---------- */}
        <Window title={m.loopLabel} hideTitle>
          <Kicker icon={RefreshCw}>{m.loopLabel}</Kicker>
          <div className="grid gap-4 lg:grid-cols-2 lg:items-end">
            <H2>{m.loopTitle}</H2>
            <p className="max-w-xl text-muted lg:justify-self-end">{m.loopLead}</p>
          </div>
          <ol className="mt-8 grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
            {m.loop.map(([title, text], i) => {
              const Icon = LOOP_ICONS[i];
              return (
                <li key={title} className="bg-panel">
                  <p className="flex items-center gap-3 border-b border-line bg-panel-2 px-5 py-2.5 font-mono text-[14px] tracking-wide text-muted uppercase">
                    <span className="grid size-6 place-items-center border border-line-strong text-fg">{i + 1}</span>
                    {title}
                  </p>
                  <div className="p-5">
                    <Icon className="size-6 text-harpoon" strokeWidth={1.5} aria-hidden />
                    <p className="mt-4 text-body text-muted">{fill(text, { phishing, legitimate })}</p>
                  </div>
                </li>
              );
            })}
          </ol>

          {!measured && (
            <div className="mt-12">
              <h3 className="text-xl font-bold">{m.historyTitle}</h3>
              <p className="measure mt-3 text-body text-muted">{t.beta.measurementPending}</p>
            </div>
          )}
          {measured && (
          <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] [&>*]:min-w-0">
            <div>
              <h3 className="text-xl font-bold">{m.historyTitle}</h3>
              <p className="mt-3 leading-relaxed text-muted">{fill(m.historyLead, { phishing, legitimate })}</p>
              <div className="mt-6 overflow-x-auto">
                <table className="w-full border border-line text-left font-mono text-xs [hyphens:auto] sm:text-sm">
                  <caption className="mb-2 text-left font-mono text-[14px] text-dim">{date(latestEval.date)}</caption>
                  <thead className="bg-panel-2 text-[14px] text-muted uppercase">
                    <tr>
                      <th className="p-2 align-bottom font-normal sm:p-3">{m.threshold}</th>
                      <th className="p-2 align-bottom font-normal sm:p-3">{m.recall}</th>
                      <th className="p-2 align-bottom font-normal sm:p-3">{m.fpr}</th>
                      {candidate && <th className="hidden p-2 align-bottom font-normal text-violet sm:table-cell sm:p-3">{m.candidate}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {latestEval.metrics.map((r, i) => (
                      <tr key={r.threshold} className="border-t border-line">
                        <td className="p-2 text-harpoon sm:p-3">
                          {r.threshold} <span className="block text-dim sm:inline">{m.thresholdNames[r.threshold]}</span>
                        </td>
                        {/* On phones the candidate figures sit under the live ones instead of in a fourth column. */}
                        <td className="p-2 whitespace-nowrap sm:p-3">
                          {pct(r.recall)}
                          {candidate && <span className="block text-violet sm:hidden">{pct(candidate[i].recall)}</span>}
                        </td>
                        <td className="p-2 whitespace-nowrap sm:p-3">
                          {pct(r.fpr)}
                          {candidate && <span className="block text-violet sm:hidden">{pct(candidate[i].fpr)}</span>}
                        </td>
                        {candidate && (
                          <td className="hidden p-2 text-violet sm:table-cell sm:p-3">
                            <span className="whitespace-nowrap">{pct(candidate[i].recall)} /</span> <span className="whitespace-nowrap">{pct(candidate[i].fpr)}</span>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {candidate && (
                <p className="mt-3 text-body text-muted">
                  <span className="mr-2 font-mono text-[14px] text-violet sm:hidden">■ {m.candidate}</span>
                  {m.candidateNote}
                </p>
              )}
            </div>
            <figure className="flex min-w-0 flex-col rounded-[12px] border border-line bg-panel-2 p-3 sm:p-5">
              <div className="flex min-w-0 flex-1 flex-col rounded-[10px] border border-line-strong bg-panel/95 p-3 sm:p-5">
                <figcaption className="flex flex-wrap gap-4 font-mono text-[14px] text-muted">
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 bg-harpoon" aria-hidden /> {m.historyCaught}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 bg-amber" aria-hidden /> {m.historyFalse}
                  </span>
                </figcaption>
                {/* On phones the weekly bars need more room than the screen has; the chart scrolls sideways instead of being cut off. */}
                <div className="-mx-1 mt-4 flex flex-1 flex-col overflow-x-auto px-1 pb-1" tabIndex={0} role="group" aria-label={m.historyTitle}>
                <div className="flex min-w-[34rem] flex-1 flex-col sm:min-w-0">
                <ol className="flex min-h-56 flex-1 items-end gap-3 border-b border-line-strong sm:gap-6">
                  {history.map((run, i) => {
                    const r = run.metrics.find((x) => x.threshold === 70)!;
                    return (
                      <li key={run.date} className={`flex h-full flex-1 flex-col justify-end ${i === breakAt ? "border-l-2 border-dashed border-line-strong pl-2" : ""}`}>
                        <div className="flex flex-1 items-end justify-center gap-1.5">
                          {[
                            [r.recall, "bg-harpoon", "text-fg"],
                            [r.fpr, "bg-amber", "text-muted"],
                          ].map(([v, bar, text]) => (
                            <div key={bar as string} className="flex h-full w-full max-w-10 flex-col justify-end">
                              <span className={`mb-1 text-center font-mono text-[14px] ${text}`}>{Math.round((v as number) * 100)}</span>
                              <span className={`block ${bar}`} style={{ height: `${Math.max((v as number) * 100, 1)}%` }} />
                            </div>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <ol className="mt-2 flex gap-3 sm:gap-6">
                  {history.map((run) => (
                    <li key={run.date} className="flex-1 text-center font-mono text-[14px] text-dim">
                      {date(run.date, "short")}
                    </li>
                  ))}
                </ol>
                </div>
                </div>
                {breakAt > 0 && <p className="mt-3 text-body text-muted">{fill(m.historyBreak, { date: date(history[breakAt].date) })}</p>}
              </div>
            </figure>
          </div>
          )}

          <div className="mt-12 border-t border-line pt-10">
            <h3 className="text-xl font-bold">{m.changelogTitle}</h3>
            <p className="measure mt-2 text-muted">{measured ? m.changelogLead : t.beta.changelogPending}</p>
            <ol className="mt-6 border-l border-line-strong">
              {changelog.map(([day, text]) => (
                <li key={text} className="relative pb-5 pl-6 last:pb-0">
                  <span className="absolute top-1.5 -left-[5px] size-2.5 bg-harpoon" aria-hidden />
                  <time dateTime={day} className="font-mono text-[14px] text-dim">
                    {date(day)}
                  </time>
                  <p className="measure mt-1 text-body text-muted">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </Window>

        {/* ---------- Limits ---------- */}
        <Window title={m.limitsLabel} hideTitle>
          <div className="grid gap-10 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
            <div>
              <Kicker icon={ShieldQuestion}>{m.limitsLabel}</Kicker>
              <H2>{m.limitsTitle}</H2>
              <p className="mt-4 text-muted">{m.limitsLead}</p>
            </div>
            <ul className="grid gap-px border border-line bg-line sm:grid-cols-2">
              {m.limits.map(([title, text]) => (
                <li key={title} className="bg-panel p-5 sm:odd:last:col-span-2">
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-2 text-body text-muted">{fill(text, { kb: kbCount })}</p>
                </li>
              ))}
            </ul>
          </div>
        </Window>

        {/* ---------- Research ---------- */}
        <Window title={m.sourcesLabel} hideTitle>
          <Kicker icon={BookOpen}>{m.sourcesLabel}</Kicker>
          <div className="grid gap-4 lg:grid-cols-2 lg:items-end">
            <H2>{m.sourcesTitle}</H2>
            <p className="max-w-xl text-muted lg:justify-self-end">{m.sourcesLead}</p>
          </div>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SOURCES.map(([venue, label, href]) => (
              <li key={href} className="sm:last:col-span-2 lg:last:col-span-3">
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex h-full flex-col justify-between gap-6 border border-line bg-panel-2/40 p-5 transition-[transform,box-shadow,border-color] hover:-translate-x-px hover:-translate-y-px hover:border-line-strong hover:shadow-[4px_4px_0_0_rgb(0_0_0/0.6)] focus-visible:outline-1 focus-visible:outline-harpoon"
                >
                  <span className="text-[15px] leading-snug text-fg group-hover:text-harpoon-2">{label}</span>
                  <span className="flex items-center justify-between font-mono text-[14px] text-dim uppercase">
                    {venue}
                    <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Window>
      </main>
      <SiteFooter t={t} locale={locale} />
    </>
  );
}
