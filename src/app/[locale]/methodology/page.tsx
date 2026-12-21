import type { Metadata } from "next";
import { notFound } from "next/navigation";
import card from "../../../../ml/model-card.json";
import wordingCard from "../../../../ml/message-model-card.json";
import kb from "@/lib/data/brand-kb.json";
import { evalHistory, latestEval } from "@/lib/eval";
import { PRIOR, fuse } from "@/lib/analyzers/fusion";
import { signal } from "@/lib/analyzers/types";
import { wilson } from "@/lib/eval-stats";
import { showsRun } from "@/content/measurements";
import { SiteFooter, SiteNav } from "@/components/Site";
import { Band } from "@/components/Plate";
import { LayerSlider } from "@/components/LayerSlider";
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

const LAYERS = ["intel", "reputation", "lexical", "brand", "page", "network", "visual", "ai"] as const;

export default async function Methodology({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const m = t.methodology;
  const s = t.site;
  const num = new Intl.NumberFormat(locale);
  const pct = (x: number) => `${num.format(Math.round(x * 1000) / 10)} %`;
  const date = (d: string, month: "long" | "short" = "long") =>
    new Intl.DateTimeFormat(locale, { day: "numeric", month, year: month === "long" ? "numeric" : undefined, timeZone: "UTC" }).format(new Date(d));
  const pad = (n: number) => String(n).padStart(2, "0");

  // Measured rates only from runs cleared for publication (src/content/measurements.ts).
  const run = latestEval && showsRun(latestEval.date) ? latestEval : null;
  const measured = run !== null;
  const at = (threshold: number) => run!.metrics.find((r) => r.threshold === threshold)!;
  // The 95 % Wilson range of a rate measured on n links, so a small sample is never overstated.
  const range = (rate: number, n: number) => {
    const w = wilson(Math.round(rate * n), n);
    return fill(m.interval, { low: pct(w.low), high: pct(w.high) });
  };
  // Without a shown run, the test description names the script's default sample (eval-weekly.mts).
  const { phishing, legitimate } = run?.sample ?? { phishing: 100, legitimate: 100 };
  const candidate = run?.candidate;
  const kbCount = num.format(Math.floor(kb.orgs.length / 1000) * 1000);
  const train = num.format(card.train_size);
  const wordingMeasured = showsRun(wordingCard.created);
  // Every stored weekly run cleared for publication.
  const history = evalHistory().filter((r) => showsRun(r.date));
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
  const monthOf = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const dayOf = new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" });

  // The three facts under the band: training size, brand base, layers. Templates without their number.
  const facts: [string, string][] = [
    [train, m.log.train.replace("{n} ", "")],
    [kbCount, m.log.kb.replace("{n} ", "")],
    [m.log.layers.split(" ")[0], `${m.log.layers.split(" ").slice(1).join(" ")} ${m.log.perLink}`],
  ];

  const slides = LAYERS.map((key) => {
    const layer = m.layers[key];
    return { key, name: layer.name, text: fill(layer.text, { kb: kbCount }), tech: layer.tech, readout: layer.readout as [string, string][] };
  });

  return (
    <>
      <SiteNav t={t} locale={locale} path="/methodology" section="methodology" />
      <main>
        <Band image="/collage/banner-methodik.png" crumb={m.label} title={s.titles.methodology} lead={m.lead}>
          <div className="facts three">
            {facts.map(([b, label]) => (
              <div key={label} className="fact">
                <b>{b}</b>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </Band>

        {/* ---------- Results ---------- */}
        <section className="block">
          <div className="wrap">
            <p className="crumb">{m.resultsLabel}</p>
            <h2>{measured ? m.resultsTitle : t.beta.measurementTitle}</h2>
            <div className="two">
              <div>
                <p className="lead">{measured ? m.resultsLead : t.beta.measurementPending}</p>
                {measured && <p className="small">{t.beta.measurementPending}</p>}
              </div>
              {run && (
                <dl className="facts">
                  {[
                    [at(70).recall, phishing, m.results.dangerous],
                    [at(35).recall, phishing, m.results.flagged],
                    [at(70).fpr, legitimate, m.results.falseAlarms],
                  ].map(([rate, n, label]) => (
                    <div key={label} className="fact">
                      <dd>
                        <b>{pct(rate as number)}</b>
                      </dd>
                      <dt>
                        <span>
                          {label}, {range(rate as number, n as number)}, {fill(m.log.week, { date: date(run.date, "short") })}
                        </span>
                      </dt>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </div>
        </section>

        {/* ---------- Layers ---------- */}
        <section className="block">
          <div className="wrap">
            <p className="crumb">{m.layersLabel}</p>
            <h2>{m.layersTitle}</h2>
            <p className="lead">{m.layersLead}</p>
            <LayerSlider slides={slides} example={m.example} labels={{ prev: s.prev, next: s.next }} />
          </div>
        </section>

        {/* ---------- Fusion ---------- */}
        <section className="block">
          <div className="wrap two">
            <div>
              <p className="crumb">{m.fusionLabel}</p>
              <h2>{m.fusionTitle}</h2>
              <p className="lead">{m.fusion}</p>
              <div className="bands">
                <span className="safe">{fill(m.bandRange, { from: 0, to: 34 })} {m.bands.safe}</span>
                <span className="warn">{fill(m.bandRange, { from: 35, to: 69 })} {m.bands.suspicious}</span>
                <span className="danger">{fill(m.bandRange, { from: 70, to: 100 })} {m.bands.dangerous}</span>
              </div>
              <p className="small mt-4">{m.bandsUnknown}</p>
            </div>
            <div>
              {/* A worked example, scored by the live fusion code so the numbers can never drift from it. */}
              <div className="panel">
                <div className="head">
                  <span>{m.fusionExample.title}</span>
                </div>
                <div className="body calc">
                  {[[m.fusionExample.start, PRIOR] as const, ...EXAMPLE.map(([k, , w]) => [m.fusionExample[k], w] as const)].map(([label, w]) => (
                    <div key={label}>
                      <span>{label}</span>
                      <b className={w > 0 ? "text-danger" : "text-safe"}>{signed(w)}</b>
                    </div>
                  ))}
                  <div className="sum">
                    <span>{m.fusionExample.sum}</span>
                    <b>{signed(example.logit)}</b>
                  </div>
                  <div className="res">
                    <span>{m.fusionExample.result}</span>
                    <b>
                      {example.score} / 100, {m.bands[example.verdict as keyof typeof m.bands]}
                    </b>
                  </div>
                </div>
              </div>
              <details className="mock mt-[18px]">
                <summary className="cursor-pointer list-none px-4 py-2.5 text-[12px] text-ink-muted hover:text-ink">{m.fusionExample.formula}</summary>
                <pre className="border-t border-hairline">
                  {`logit   = prior + Σ_layer clamp(Σ weights, −4, 4.5)
p       = 1 / (1 + e^(−logit))
          // list hit ⇒ p ≥ 0.98
verdict = dangerous  if p ≥ .70
          suspicious if p ≥ .35`}
                </pre>
              </details>
            </div>
          </div>
        </section>

        {/* ---------- Model ---------- */}
        <section className="block">
          <div className="wrap two">
            <div>
              <p className="crumb">{m.modelLabel}</p>
              <h2>{m.modelTitle}</h2>
              {m.model.map((p) => (
                <p key={p} className="text-ink-muted">
                  {p}
                </p>
              ))}
              <div className="table">
                {m.modelFacts.map((f, i) => (
                  <div key={f} className="row">
                    <span className="num">{pad(i + 1)}</span>
                    <span className="row-name normal-case tracking-normal font-light">{fill(f, { n: train, features: card.features.length })}</span>
                    <span className="row-meta" />
                  </div>
                ))}
              </div>
            </div>
            <div>
              <DomainReader readings={READINGS} t={m.reader} />
              <div className="panel mt-[18px]">
                <div className="body">
                  {!measured && <p className="small">{t.beta.measurementPending}</p>}
                  <p className="mb-0 font-mono text-[12px] text-ink-faint">{fill(m.modelLine, { trees: card.iterations, features: card.features.length, n: train })}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- Wording model for German messages ---------- */}
        <section className="block">
          <div className="wrap two">
            <div>
              <p className="crumb">{m.wordingLabel}</p>
              <h2>{m.wordingTitle}</h2>
              {m.wording.map((p) => (
                <p key={p} className="text-ink-muted">
                  {p}
                </p>
              ))}
              <div className="table">
                {m.wordingFacts.map((f, i) => (
                  <div key={f} className="row">
                    <span className="num">{pad(i + 1)}</span>
                    <span className="row-name normal-case tracking-normal font-light">{f}</span>
                    <span className="row-meta" />
                  </div>
                ))}
              </div>
            </div>
            <div className="panel">
              <div className="head">
                <span>{m.wordingLabel}</span>
                <span>{wordingMeasured ? date(wordingCard.created) : ""}</span>
              </div>
              <div className="body">
                {!wordingMeasured && <p className="small mb-0">{t.beta.measurementPending}</p>}
                {wordingMeasured &&
                  (() => {
                    const g = wordingCard.evaluation_in_mailharpoon.german_test_time_split;
                    return [
                      [m.wordingBars.suspicious, g.with_wording_layer.at_least_suspicious, g.today.at_least_suspicious],
                      [m.wordingBars.dangerous, g.with_wording_layer.dangerous, g.today.dangerous],
                      [m.wordingBars.falseAlarms, g.with_wording_layer.false_suspicious, g.today.false_suspicious],
                    ].map(([label, value, before]) => (
                      <div key={label as string} className="mb-6 last:mb-0">
                        <p className="flex items-baseline gap-3">
                          <span className="font-display text-4xl font-light whitespace-nowrap text-ink tabular">{pct(value as number)}</span>
                          <span className="text-[14px] text-ink">{label}</span>
                        </p>
                        <GrowBar value={value as number} />
                        <p className="small mt-2 mb-0">{fill(m.wordingBars.before, { pct: pct(before as number) })}</p>
                      </div>
                    ));
                  })()}
                {wordingMeasured && <p className="mt-5 mb-0 border-t border-hairline pt-4 font-mono text-[12px] text-ink-faint">{m.wordingBars.note}</p>}
              </div>
            </div>
          </div>
        </section>

        {/* ---------- Improvement loop ---------- */}
        <section className="block">
          <div className="wrap">
            <p className="crumb">{m.loopLabel}</p>
            <h2>{m.loopTitle}</h2>
            <p className="lead">{m.loopLead}</p>
            <div className="two">
              <div className="steps">
                {m.loop.slice(0, 2).map(([title, text], i) => (
                  <div key={title} className="step">
                    <span className="n">{pad(i + 1)}_</span>
                    <div>
                      <h3>{title}</h3>
                      <p>{fill(text, { phishing, legitimate })}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="steps">
                {m.loop.slice(2).map(([title, text], i) => (
                  <div key={title} className="step">
                    <span className="n">{pad(i + 3)}_</span>
                    <div>
                      <h3>{title}</h3>
                      <p>{fill(text, { phishing, legitimate })}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {!measured && (
              <div className="mt-12">
                <h3>{m.historyTitle}</h3>
                <p className="small mt-3">{t.beta.measurementPending}</p>
              </div>
            )}
            {run && (
              <div className="two mt-12">
                <div>
                  <h3>{m.historyTitle}</h3>
                  <p className="small mt-3">{fill(m.historyLead, { phishing, legitimate })}</p>
                  <div className="mt-6 overflow-x-auto">
                    <table className="w-full border border-hairline text-left font-mono text-[12px] [hyphens:auto]">
                      <caption className="crumb plain mb-2 text-left">{date(run.date)}</caption>
                      <thead className="bg-surface-2 text-[11px] text-ink-muted uppercase">
                        <tr>
                          <th className="p-2 align-bottom font-normal sm:p-3">{m.threshold}</th>
                          <th className="p-2 align-bottom font-normal sm:p-3">{m.recall}</th>
                          <th className="p-2 align-bottom font-normal sm:p-3">{m.fpr}</th>
                          {candidate && <th className="hidden p-2 align-bottom font-normal text-violet sm:table-cell sm:p-3">{m.candidate}</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {run.metrics.map((r, i) => (
                          <tr key={r.threshold} className="border-t border-hairline">
                            <td className="p-2 text-accent sm:p-3">
                              {r.threshold} <span className="block text-ink-faint sm:inline">{m.thresholdNames[r.threshold]}</span>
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
                    <p className="small mt-3">
                      <span className="mr-2 font-mono text-[12px] text-violet sm:hidden">■ {m.candidate}</span>
                      {m.candidateNote}
                    </p>
                  )}
                </div>
                <figure className="panel m-0 flex min-w-0 flex-col">
                  <figcaption className="head">
                    <span className="flex items-center gap-2">
                      <span className="size-2.5 bg-accent" aria-hidden /> {m.historyCaught}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="size-2.5 bg-warn" aria-hidden /> {m.historyFalse}
                    </span>
                  </figcaption>
                  <div className="body flex flex-1 flex-col">
                    {/* On phones the weekly bars need more room than the screen has; the chart scrolls sideways instead of being cut off. */}
                    <div className="-mx-1 flex flex-1 flex-col overflow-x-auto px-1 pb-1" tabIndex={0} role="group" aria-label={m.historyTitle}>
                      <div className="flex min-w-[34rem] flex-1 flex-col sm:min-w-0">
                        <ol className="flex min-h-56 flex-1 items-end gap-3 border-b border-hairline-strong sm:gap-6">
                          {history.map((run, i) => {
                            const r = run.metrics.find((x) => x.threshold === 70)!;
                            return (
                              <li key={run.date} className={`flex h-full flex-1 flex-col justify-end ${i === breakAt ? "border-l-2 border-dashed border-hairline-strong pl-2" : ""}`}>
                                <div className="flex flex-1 items-end justify-center gap-1.5">
                                  {[
                                    [r.recall, "bg-accent", "text-ink"],
                                    [r.fpr, "bg-warn", "text-ink-muted"],
                                  ].map(([v, bar, text]) => (
                                    <div key={bar as string} className="flex h-full w-full max-w-10 flex-col justify-end">
                                      <span className={`mb-1 text-center font-mono text-[12px] ${text}`}>{Math.round((v as number) * 100)}</span>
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
                            <li key={run.date} className="flex-1 text-center font-mono text-[11px] text-ink-faint">
                              {date(run.date, "short")}
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                    {breakAt > 0 && <p className="small mt-3 mb-0">{fill(m.historyBreak, { date: date(history[breakAt].date) })}</p>}
                  </div>
                </figure>
              </div>
            )}

            <div className="mt-12 border-t border-hairline pt-10">
              <p className="crumb">{m.changelogTitle}</p>
              <p className="lead">{measured ? m.changelogLead : t.beta.changelogPending}</p>
              <div className="mt-4">
                {changelog.map(([day, text]) => (
                  <article key={text} className="news">
                    <time dateTime={day} className="when">
                      {monthOf.format(new Date(day)).replace(/\.$/, "")}
                      <b>{dayOf.format(new Date(day)).replace(/\.$/, "")}</b>
                    </time>
                    <div>
                      <p className="mb-0">{text}</p>
                      <span className="row-meta">{date(day)}</span>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ---------- Limits ---------- */}
        <section className="block">
          <div className="wrap">
            <p className="crumb">{m.limitsLabel}</p>
            <h2>{m.limitsTitle}</h2>
            <p className="lead">{m.limitsLead}</p>
            <div className="table">
              {m.limits.map(([title, text], i) => (
                <div key={title} className="row">
                  <span className="num">{pad(i + 1)}</span>
                  <span className="row-name">
                    {title}
                    <span className="row-desc">{fill(text, { kb: kbCount })}</span>
                  </span>
                  <span className="row-meta" />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Research ---------- */}
        <section className="block">
          <div className="wrap">
            <p className="crumb">{m.sourcesLabel}</p>
            <h2>{m.sourcesTitle}</h2>
            <p className="lead">{m.sourcesLead}</p>
            <div className="table">
              {SOURCES.map(([venue, label, href], i) => (
                <a key={href} href={href} target="_blank" rel="noreferrer" className="row">
                  <span className="num">{pad(i + 1)}</span>
                  <span className="row-name normal-case tracking-normal font-light">{label} ↗</span>
                  <span className="row-meta">{venue}</span>
                </a>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter t={t} locale={locale} />
    </>
  );
}
