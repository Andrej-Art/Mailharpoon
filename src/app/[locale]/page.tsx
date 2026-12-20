import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { FaqChat } from "@/components/FaqChat";
import { ChecksDemo, HowDemo, RescuePlan, SpotDemo } from "@/components/HomeDemos";
import { BetaNotice } from "@/components/BetaNotice";
import { Scanner } from "@/components/Scanner";
import { SiteFooter, SiteNav } from "@/components/Site";
import { Window } from "@/components/os/Window";
import { GUIDES, guidePath } from "@/content/guides";
import { fill, getDict, isLocale } from "@/i18n";
import { abs, JsonLd, REPO_URL, SITE_NAME } from "@/lib/seo";
import { evalCounts, latestEval } from "@/lib/eval";
import { wilson } from "@/lib/eval-stats";
import { showsRun } from "@/content/measurements";
import { getThreatStats } from "@/lib/threat-stats";
import { cachedTrends, trendEvidence } from "@/lib/trends/cached";
import { defang } from "@/lib/trends/store";
import { webRiskInUse } from "@/lib/webrisk-advisory";

// Matches the trends cache, so the list in the side window stays current.
export const revalidate = 600;

function H2({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="text-[clamp(1.6rem,3.4vw,2.4rem)] leading-[1.15] font-bold tracking-tight">
      {children}
    </h2>
  );
}

/** One half of the weekly test: a 10 × 10 grid with one square per link, coloured by verdict. */
function TestPanel({
  kicker,
  title,
  cell,
  date,
  value,
  label,
  range,
  total,
  locale,
  parts,
}: {
  kicker: string;
  title: string;
  cell: string;
  date: string;
  value: string;
  label: string;
  range: string;
  total: number;
  locale: string;
  parts: [number, string, string][];
}) {
  const percent = new Intl.NumberFormat(locale, { style: "percent" });
  // One square per percent, whatever the sample size; rounding leftovers go to the largest part.
  const pcts = parts.map(([n]) => Math.round((n / Math.max(total, 1)) * 100));
  pcts[pcts.indexOf(Math.max(...pcts))] += 100 - pcts.reduce((a, b) => a + b, 0);
  const cells = parts.flatMap(([, cls], i) => Array.from({ length: Math.max(pcts[i], 0) }, () => cls));
  return (
    <div className="bg-void p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-sans text-[14px] tracking-wide text-harpoon uppercase">{kicker}</p>
        <span className="font-mono text-[14px] text-dim">{date}</span>
      </div>
      <h3 className="mt-2 text-xl font-bold">{title}</h3>
      <p className="mt-1 text-sm text-muted">{cell}</p>
      <div className="mt-5 grid items-center gap-6 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
        <div className="grid w-full max-w-52 grid-cols-10 gap-[3px]" role="img" aria-label={parts.map(([, , name], i) => `${name}: ${percent.format(pcts[i] / 100)}`).join(", ")}>
          {cells.map((cls, i) => (
            <span key={i} className={`aspect-square ${cls}`} />
          ))}
        </div>
        <div>
          <p className="font-mono text-5xl leading-none font-semibold tabular-nums">{value}</p>
          <p className="mt-2 text-[15px] leading-snug text-fg">{label}</p>
          <p className="mt-1 text-[14px] leading-snug text-dim">{range}</p>
          <ul className="mt-4 space-y-1.5">
            {parts.map(([, cls, name], i) => (
              <li key={name} className="flex items-center gap-2 font-mono text-[14px] text-muted">
                <span className={`size-2.5 ${cls}`} aria-hidden />
                <span className="flex-1">{name}</span>
                <span className="text-fg">{percent.format(pcts[i] / 100)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const os = t.os;
  const [threats, trends] = await Promise.all([getThreatStats(), cachedTrends().catch(() => null)]);
  const stamp = new Intl.DateTimeFormat(locale, { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(new Date());
  const clicked = GUIDES.find((g) => g.id === "clicked")!;
  // Measured rates only from runs cleared for publication (src/content/measurements.ts).
  const run = latestEval && showsRun(latestEval.date) ? latestEval : null;
  const measured = run !== null;
  const counts = run && evalCounts(run);
  const evalDate = run ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(run.date)) : "";
  const evalVars = { ...counts, date: evalDate };
  // The 95 % Wilson range in whole percent, so the weekly sample is not shown as more precise than it is.
  const percent = new Intl.NumberFormat(locale, { style: "percent" });
  const share = (k: number, n: number) => percent.format(n ? k / n : 0);
  const range = (k: number, n: number) => {
    const w = wilson(k, n);
    return fill(t.stats.range, { low: percent.format(w.low), high: percent.format(w.high) });
  };


  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "WebApplication",
              name: SITE_NAME,
              url: abs(`/${locale}`),
              description: t.meta.description,
              applicationCategory: "SecurityApplication",
              operatingSystem: "Any",
              browserRequirements: "Requires JavaScript",
              inLanguage: locale,
              isAccessibleForFree: true,
              featureList: [t.hero.tabs.url, t.hero.tabs.message, t.hero.tabs.qr, ...Object.values(t.layers.items).map((x) => x.title)],
            },
            { "@type": "Organization", name: SITE_NAME, url: abs("/"), logo: abs("/mark.svg"), sameAs: [REPO_URL] },
            {
              "@type": "FAQPage",
              mainEntity: t.faq.items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
            },
          ],
        }}
      />
      <SiteNav t={t} locale={locale} />

      <main>
        {/* ---------- Hero: the scanner is the first thing on the page ---------- */}
        <section id="scanner" className="relative scroll-mt-20">
          <div className="mx-auto grid max-w-[1200px] gap-6 px-3 pt-6 pb-10 sm:px-5 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-8 lg:pt-14 lg:pb-14">
            <div className="win min-w-0 animate-rise p-5 sm:p-8 lg:p-10">
              <p className="eyebrow">{os.tagline}</p>
              <BetaNotice label={t.beta.label} text={t.beta.site} className="mt-3" />
              <h1 className="mt-3 text-[clamp(2.1rem,5vw,3.5rem)] leading-[1.08] font-bold tracking-[-0.025em]">
                {t.hero.title1} <span className="text-accent">{t.hero.title2}</span>
              </h1>
              <p className="mt-4 measure text-[clamp(1.0625rem,1.6vw,1.25rem)] leading-[1.6] text-ink-muted">{t.hero.lead}</p>
              <div className="mt-7">
                <Scanner t={t} locale={locale} />
              </div>
              <p className="mt-5 flex measure items-start gap-2.5 text-[15px] leading-snug text-ink-muted">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-safe" aria-hidden /> {t.hero.privacy}
              </p>
              {/* Google's terms: whoever promises protection with Web Risk says first that it is not perfect. */}
              {webRiskInUse() && <p className="mt-3 measure text-[14px] leading-snug text-ink-muted">{t.hero.protectionNotice}</p>}
              {threats && (
                <p className="mt-5 flex items-center gap-2 border-t border-hairline pt-4 text-[15px] text-ink-muted lg:hidden">
                  <span className="size-2 rounded-full bg-danger" aria-hidden />
                  {fill(os.threatLine, { n: threats.activePhishing.toLocaleString(locale) })}
                </p>
              )}
            </div>

            {/* Beside the scanner: the mascot and what is circulating right now. */}
            <aside className="hidden space-y-6 lg:block">
              <Image src="/logo.png" alt="" width={512} height={438} className="mx-auto w-full max-w-[240px]" />
              <div className="win p-5">
                <p className="eyebrow">{os.threatTitle}</p>
                <p className="mt-1 text-[14px] text-ink-faint">{fill(os.updated, { time: stamp })}</p>
                {trends?.domains.length ? (
                  // Domains are text, never links, so nobody opens them by accident.
                  <ol className="mt-3 divide-y divide-hairline">
                    {trends.domains.slice(0, 3).map((e) => (
                      <li key={e.name} className="py-2.5">
                        <p className="font-mono text-[14px] break-all text-danger">{defang(e.name)}</p>
                        <p className="mt-0.5 text-[14px] text-ink-faint">{[e.brand, ...trendEvidence(t.news, e)].filter(Boolean).join(" · ")}</p>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-3 text-[15px] leading-snug">
                    {threats ? fill(os.threatLine, { n: threats.activePhishing.toLocaleString(locale) }) : os.threatUnknown}
                  </p>
                )}
                <Link href={`/${locale}/news`} className="mt-2 flex min-h-11 items-center gap-1.5 border-t border-hairline pt-2 text-[15px] font-semibold text-accent hover:underline">
                  {os.trendsAll} <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            </aside>
          </div>
          <div id="report-slot" className="relative mx-auto max-w-[1200px] scroll-mt-20 px-3 pb-14 empty:hidden sm:px-5" />
        </section>

        <div className="mx-auto max-w-[1200px] space-y-10 px-3 pt-6 sm:space-y-16 sm:px-5 sm:pt-10">
          {/* ---------- How it works ---------- */}
          <Window id="how" title={os.windows.how}>
            <HowDemo t={t.how}>
              <H2>{t.how.title}</H2>
            </HowDemo>
          </Window>

          {/* ---------- Checks ---------- */}
          <Window title={os.windows.layers}>
            <ChecksDemo t={t.layers}>
              <H2>{t.layers.title}</H2>
              <p className="mt-4 text-muted">{t.layers.lead}</p>
            </ChecksDemo>
            <Link href={`/${locale}/methodology`} className="mt-6 inline-flex items-center gap-2 font-mono text-[14px] text-muted hover:text-harpoon pointer-coarse:min-h-11">
              {t.layers.link} <ArrowRight className="size-4" />
            </Link>
          </Window>

          {/* ---------- Stats ---------- */}
          <Window title={os.windows.stats}>
            <div className="grid gap-4 lg:grid-cols-2 lg:items-end">
              <H2>{measured ? t.stats.title : t.beta.measurementTitle}</H2>
              <p className="max-w-xl text-muted lg:justify-self-end">{measured ? fill(t.stats.lead, evalVars) : t.beta.measurementPending}</p>
            </div>
            {counts && (
            <div className="mt-8 grid gap-px border border-line bg-line lg:grid-cols-2">
              <TestPanel
                kicker={t.stats.phish.kicker}
                title={fill(t.stats.phish.title, evalVars)}
                cell={t.stats.cell}
                date={fill(t.stats.date, evalVars)}
                value={share(counts.flagged, counts.phishing)}
                label={t.stats.phish.label}
                range={range(counts.flagged, counts.phishing)}
                total={counts.phishing}
                locale={locale}
                parts={[
                  [counts.caught, "bg-bad", t.stats.phish.legend[0]],
                  [counts.caughtSuspicious, "bg-warn", t.stats.phish.legend[1]],
                  [counts.missed, "border border-line-strong", t.stats.phish.legend[2]],
                ]}
              />
              <TestPanel
                kicker={t.stats.legit.kicker}
                title={fill(t.stats.legit.title, evalVars)}
                cell={t.stats.cell}
                date={fill(t.stats.date, evalVars)}
                value={share(counts.notDangerous, counts.legitimate)}
                label={t.stats.legit.label}
                range={range(counts.notDangerous, counts.legitimate)}
                total={counts.legitimate}
                locale={locale}
                parts={[
                  [counts.legitSafe, "bg-ok", t.stats.legit.legend[0]],
                  [counts.falseSuspicious, "bg-warn", t.stats.legit.legend[1]],
                  [counts.falseAlarms, "bg-bad", t.stats.legit.legend[2]],
                ]}
              />
            </div>
            )}
            <div className={`grid gap-px border-x border-b border-line bg-line ${measured ? "" : "mt-8 border-t"} sm:grid-cols-2 lg:grid-cols-[1fr_1.3fr]`}>
              {t.stats.more.map(({ value, label }) => (
                <div key={label} className="bg-void p-6">
                  <p className="font-mono text-4xl leading-none font-semibold tabular-nums">{value}</p>
                  <p className="mt-3 text-sm leading-snug text-muted">{label}</p>
                </div>
              ))}
              <div className="flex flex-col justify-between gap-5 bg-panel-2 p-6">
                <div>
                  <p className="flex items-center gap-2 font-semibold">
                    <span className="size-2.5 bg-harpoon" aria-hidden /> {t.stats.ctaTitle}
                  </p>
                  <p className="mt-2 text-body text-muted">{t.stats.ctaText}</p>
                </div>
                <Link href={`/${locale}/methodology`} className="btn btn-primary self-start">
                  {t.stats.link} <ArrowRight className="size-4" />
                </Link>
              </div>
            </div>
          </Window>

          {/* ---------- Spot phishing + incident response, each with a small animated example ---------- */}
          <Window id="learn" title={os.windows.learn}>
            <SpotDemo t={t.learn}>
              <H2>{t.learn.title}</H2>
            </SpotDemo>
          </Window>

          <Window id="help" title={os.windows.help}>
            <RescuePlan t={t.help}>
              <H2>{t.help.title}</H2>
              <p className="mt-3 text-muted">{t.help.lead}</p>
              <Link href={guidePath(locale, clicked)} className="btn mt-6">
                {t.help.more} <ArrowRight className="size-4" />
              </Link>
            </RescuePlan>
          </Window>

          {/* ---------- Guides ---------- */}
          <Window id="guides" title={os.windows.guides}>
            <H2>{t.guides.title}</H2>
            <ul className="mt-8 grid gap-4 md:grid-cols-2">
              {GUIDES.map((g) => (
                <li key={g.id}>
                  <Link href={guidePath(locale, g)} className="group flex h-full flex-col rounded-[12px] border border-hairline bg-surface-2 p-6 hover:border-accent">
                    <span className="font-sans text-[14px] text-dim">
                      {g.minutes} {t.guides.minutes}
                    </span>
                    <h3 className="mt-4 text-[17px] leading-snug font-semibold group-hover:text-harpoon">{g.content[locale].h1}</h3>
                    <p className="mt-2 flex-1 text-body text-muted">{g.content[locale].description}</p>
                    <span className="mt-5 font-sans text-[14px] text-harpoon">{t.guides.read} →</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Window>

          {/* ---------- FAQ ---------- */}
          <Window id="faq" title={os.windows.faq}>
            <FaqChat items={t.faq.items as [string, string][]} t={t.faq.chat}>
              <H2>{t.faq.title}</H2>
            </FaqChat>
          </Window>

          {/* ---------- Closing call to action: paste a link right here, it opens in the scanner above ---------- */}
          <Window title={os.windows.alert} hideTitle bodyClassName="relative overflow-hidden p-0">
            <div className="relative grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] lg:gap-14 lg:px-14 lg:py-12">
              <div className="relative mx-auto w-48 sm:w-60 lg:w-full">
                <Image src="/logo.png" alt="" width={512} height={438} className="relative w-full" />
              </div>
              <div className="min-w-0">
                <p className="text-[clamp(1.9rem,4.5vw,3rem)] leading-[1.1] font-bold tracking-tight text-ink">{t.cta.title}</p>
                <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">{t.cta.sub}</p>
                {/* A plain form: works without JavaScript and hands the link to the scanner, which checks ?url= on load. */}
                <form action={`/${locale}#scanner`} method="get" className="mt-7 flex max-w-3xl flex-col gap-2 sm:flex-row">
                  <label className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-[10px] border border-control bg-void px-4 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent">
                    <span className="font-mono text-harpoon" aria-hidden>
                      &gt;
                    </span>
                    <input
                      type="text"
                      name="url"
                      required
                      inputMode="url"
                      autoComplete="off"
                      placeholder={t.cta.placeholder}
                      aria-label={t.cta.placeholder}
                      className="min-w-0 flex-1 bg-transparent py-3 font-mono text-[16px] text-ink outline-none placeholder:text-ink-faint"
                    />
                  </label>
                  <button type="submit" className="btn btn-primary min-h-14 shrink-0 justify-center">
                    {t.cta.button} <ArrowRight className="size-4" />
                  </button>
                </form>
              </div>
            </div>
          </Window>
        </div>
      </main>

      <SiteFooter t={t} locale={locale} />
    </>
  );
}
