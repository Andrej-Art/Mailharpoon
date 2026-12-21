import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyField } from "@/components/CopyField";
import { Band } from "@/components/Plate";
import { SiteFooter, SiteNav } from "@/components/Site";
import { getDict, isLocale, locales } from "@/i18n";
import { abs } from "@/lib/seo";

export const generateStaticParams = () => locales.map((locale) => ({ locale }));

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const r = getDict(locale).news.rssPage;
  return { title: r.title, description: r.lead, alternates: { canonical: `/${locale}/news/rss` }, robots: { index: false } };
}

/** Explains the RSS feed to people who have never used one; the feed itself stays plain XML for reader apps. */
export default async function RssPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const r = t.news.rssPage;
  const feed = abs(`/${locale}/news/feed.xml`);
  // Subscribe links of common readers: one click and the reader shows the feed ready to follow.
  const apps: [string, string, string][] = [
    ["Feedly", `https://feedly.com/i/subscription/feed/${encodeURIComponent(feed)}`, r.apps.feedly],
    ["Inoreader", `https://www.inoreader.com/?add_feed=${encodeURIComponent(feed)}`, r.apps.inoreader],
  ];

  return (
    <>
      <SiteNav t={t} locale={locale} path="/news/rss" section="news" />
      <main>
        <Band image="/collage/banner-aktuelles.png" crumb={t.news.rss} title={r.title} lead={r.lead} caption={t.site.figs.aktuelles} />
        <section className="block">
          <div className="wrap two">
            <div>
              <p className="crumb">{r.addressLabel}</p>
              <CopyField value={feed} label={r.copy} copied={r.copied} />
              <p className="small mt-3">{r.addressHint}</p>
              <p className="mt-8 flex flex-wrap items-center gap-4">
                <Link href={`/${locale}/news`} className="btn ghost">
                  {r.back}
                </Link>
                <a href={`/${locale}/news/feed.xml`} className="link">
                  {r.raw}
                </a>
              </p>
            </div>
            <div>
              <p className="crumb">{r.oneClick}</p>
              <div className="table">
                {apps.map(([name, href, note], i) => (
                  <a key={name} href={href} target="_blank" rel="noreferrer" className="row">
                    <span className="num">0{i + 1}</span>
                    <span className="row-name">
                      {name} ↗<span className="row-desc">{note}</span>
                    </span>
                    <span className="row-meta" />
                  </a>
                ))}
              </div>
              <p className="crumb mt-8">{r.stepsLabel}</p>
              <div className="steps">
                {r.steps.map((step, i) => (
                  <div key={step} className="step">
                    <span className="n">0{i + 1}_</span>
                    <div>
                      <p>{step}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter t={t} locale={locale} />
    </>
  );
}
