import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NewsFeed, type NewsCard } from "@/components/NewsFeed";
import { Band } from "@/components/Plate";
import { ScrollList } from "@/components/ScrollList";
import { SiteFooter, SiteNav } from "@/components/Site";
import { fill, getDict, isLocale } from "@/i18n";
import { getNews } from "@/lib/news/news";
import { NEWS_SOURCES } from "@/lib/news/sources";
import { abs, JsonLd, ogImage, ogLocale, SITE_NAME } from "@/lib/seo";
import { cachedTrends, trendEvidence } from "@/lib/trends/cached";
import { defang, type TrendEntry } from "@/lib/trends/store";

// New items are summarised once and cached; feeds and the page refresh every 15 minutes.
export const revalidate = 900;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDict(locale);
  const n = t.news;
  const url = `/${locale}/news`;
  return {
    title: n.metaTitle,
    description: n.description,
    alternates: {
      canonical: url,
      languages: { de: "/de/news", en: "/en/news", "x-default": "/en/news" },
      types: { "application/rss+xml": [{ url: `${url}/feed.xml`, title: n.feedTitle }] },
    },
    openGraph: { siteName: SITE_NAME, title: n.metaTitle, description: n.description, locale: ogLocale[locale], type: "website", url, images: [ogImage(locale, t.meta.ogAlt)] },
    twitter: { card: "summary_large_image", title: n.metaTitle, description: n.description, images: [ogImage(locale, t.meta.ogAlt)] },
  };
}

export default async function News({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const n = t.news;
  const s = t.site;
  const [items, trends] = await Promise.all([getNews(), cachedTrends().catch(() => null)]);
  const tz = { timeZone: "Europe/Berlin" } as const;
  const month = new Intl.DateTimeFormat(locale, { ...tz, month: "short" });
  const dayOf = new Intl.DateTimeFormat(locale, { ...tz, day: "numeric" });
  const ymd = new Intl.DateTimeFormat("en-CA", tz);
  const today = items.filter((i) => ymd.format(new Date(i.published)) === ymd.format(new Date())).length;
  const cards: NewsCard[] = items.map((item) => {
    const sum = item.summary;
    return {
      id: item.id,
      link: item.link,
      headline: sum ? (locale === "de" ? sum.headline_de : sum.headline_en) : item.title,
      summary: sum ? (locale === "de" ? sum.summary_de : sum.summary_en) : null,
      topic: sum?.topic ?? null,
      source: item.sourceName,
      foreign: item.sourceLang === locale ? null : locale === "de" ? n.sourceEn : n.sourceDe,
      warning: item.warning,
      published: item.published,
      month: month.format(new Date(item.published)).replace(/\.$/, ""),
      day: dayOf.format(new Date(item.published)).replace(/\.$/, ""),
    };
  });
  // Domains are text, never links, so nobody opens them by accident.
  const domainRow = (e: TrendEntry) => (
    <li key={e.name}>
      <div>
        <b>{defang(e.name)}</b>
        <span>{[e.brand, ...trendEvidence(n, e)].filter(Boolean).join(" · ")}</span>
      </div>
    </li>
  );
  const stamp = new Intl.DateTimeFormat(locale, { ...tz, day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date());
  const facts: [number, string][] = [
    [today, n.statToday],
    [items.filter((i) => i.warning).length, n.statWarnings],
    [NEWS_SOURCES.length, n.statSources],
  ];

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              name: n.metaTitle,
              description: n.description,
              url: abs(`/${locale}/news`),
              inLanguage: locale,
              dateModified: new Date().toISOString(),
              isPartOf: { "@type": "WebSite", name: SITE_NAME, url: abs(`/${locale}`) },
              about: ["Phishing", "Cybersecurity", n.topics.scam, n.topics.fake_shop, n.topics.data_leak],
              mainEntity: {
                "@type": "ItemList",
                itemListElement: items.map((item, i) => ({
                  "@type": "ListItem",
                  position: i + 1,
                  url: item.link,
                  name: item.summary ? (locale === "de" ? item.summary.headline_de : item.summary.headline_en) : item.title,
                })),
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: SITE_NAME, item: abs(`/${locale}`) },
                { "@type": "ListItem", position: 2, name: t.nav.news, item: abs(`/${locale}/news`) },
              ],
            },
          ],
        }}
      />
      <SiteNav t={t} locale={locale} path="/news" section="news" />
      <main>
        <Band image="/collage/banner-aktuelles.png" crumb={n.label} title={s.titles.news} lead={`${n.lead} ${fill(n.updated, { time: stamp })}.`} caption={s.figs.aktuelles}>
          <dl className="facts three">
            {facts.map(([value, label]) => (
              <div key={label} className="fact">
                <dd>
                  <b>{value}</b>
                </dd>
                <dt>
                  <span>{label}</span>
                </dt>
              </div>
            ))}
          </dl>
        </Band>
        <section className="block">
          <div className="wrap two wide-left">
            <div>
              {cards.length === 0 ? <p className="lead">{n.empty}</p> : <NewsFeed items={cards} n={n} />}
              {items.some((i) => i.summary) && <p className="small mt-8">{n.aiNote}</p>}
            </div>
            <div>
              {trends && (
                <section className="panel" aria-labelledby="trends">
                  <div className="head">
                    <span id="trends">{n.trendTitle}</span>
                  </div>
                  <div className="body">
                    <p className="small">{n.trendShort}</p>
                    {trends.domains.length === 0 ? (
                      <p className="small mb-0">{fill(n.trendEmpty, { n: trends.minPeople })}</p>
                    ) : (
                      <ScrollList label={n.trendTitle} className="domains max-h-[16rem] pr-2">
                        {trends.domains.map(domainRow)}
                      </ScrollList>
                    )}
                    <details className="mt-3">
                      <summary className="cursor-pointer text-[13px] text-ink-muted underline decoration-hairline-strong underline-offset-4 hover:text-ink">{n.trendHow}</summary>
                      {trends.brands.length > 0 && (
                        <p className="small mt-3">
                          <span className="crumb plain mr-2 mb-0 inline">{n.trendBrands}</span>
                          {trends.brands.map((e, i) => (
                            <span key={e.name}>
                              {i > 0 && ", "}
                              <b className="text-ink">{e.name}</b> ({fill(n.trendPeople, { n: e.people })})
                            </span>
                          ))}
                        </p>
                      )}
                      <p className="small mt-3 mb-0">{fill(n.trendLead, { n: trends.minPeople, days: trends.days })}</p>
                    </details>
                  </div>
                </section>
              )}
              <div className="panel mt-[18px]">
                <div className="head">
                  <span>{n.ctaTitle}</span>
                </div>
                <div className="body">
                  <p className="small">{n.subscribeText}</p>
                  <p className="mb-0 flex flex-wrap items-center gap-3">
                    <Link href={`/${locale}#scanner`} className="btn">
                      {n.cta}
                    </Link>
                    <Link href={`/${locale}/news/rss`} className="link">
                      {n.rss}
                    </Link>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter t={t} locale={locale} />
    </>
  );
}
