import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Band, CheckCta, Plate } from "@/components/Plate";
import { SiteFooter, SiteNav } from "@/components/Site";
import { GUIDES, guidePath } from "@/content/guides";
import { getDict, isLocale, locales } from "@/i18n";
import { abs, JsonLd, SITE_NAME } from "@/lib/seo";

export const generateStaticParams = () => locales.map((locale) => ({ locale }));

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDict(locale);
  return { title: t.guides.title, description: t.site.guidesLead, alternates: { canonical: `/${locale}/ratgeber`, languages: { de: "/de/ratgeber", en: "/en/ratgeber", "x-default": "/en/ratgeber" } } };
}

/** The guides, the warning signs of a phishing link, and the questions people ask most. */
export default async function GuidesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const s = t.site;
  const date = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "FAQPage",
              mainEntity: t.faq.items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: SITE_NAME, item: abs(`/${locale}`) },
                { "@type": "ListItem", position: 2, name: t.nav.guides, item: abs(`/${locale}/ratgeber`) },
              ],
            },
          ],
        }}
      />
      <SiteNav t={t} locale={locale} path="/ratgeber" section="guides" />
      <main>
        <Band image="/collage/banner-ratgeber.png" crumb={t.nav.guides} title={s.titles.guides} lead={s.guidesLead} caption={s.figs.ratgeber} />

        {/* ---------- The four guides ---------- */}
        <section className="block">
          <div className="wrap">
            <p className="crumb">{s.guidesLabel}</p>
            <h2>{s.guidesTitle}</h2>
            <div className="table guides">
              {GUIDES.map((g, i) => (
                <Link key={g.id} href={guidePath(locale, g)} className="row">
                  <span className="num">#{i + 1}</span>
                  <span className="row-name">
                    {g.content[locale].h1}
                    <span className="row-desc">{g.content[locale].description}</span>
                  </span>
                  <span className="row-meta">
                    {g.minutes} {t.guides.minutes} · {t.guides.updated} {date(g.updated)}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- The warning signs ---------- */}
        <section className="block">
          <div className="wrap">
            <p className="crumb">{t.os.windows.learn}</p>
            <h2>{t.learn.title}</h2>
            <div className="table">
              {t.learn.items.map(([title, body], i) => (
                <div key={title} className="row">
                  <span className="num">0{i + 1}</span>
                  <span className="row-name">
                    {title}
                    <span className="row-desc">{body}</span>
                  </span>
                  <span className="row-meta" />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- FAQ ---------- */}
        <section id="faq" className="block scroll-mt-16">
          <div className="wrap two">
            <div>
              <p className="crumb">{t.faq.label}</p>
              <h2>{t.faq.title}</h2>
              <div className="faq">
                {t.faq.items.map(([q, a], i) => (
                  <details key={q} open={i === 0}>
                    <summary>
                      <span className="num">#{i + 1}</span>
                      {q}
                    </summary>
                    <p>{a}</p>
                  </details>
                ))}
              </div>
              <p className="small mt-4">
                {s.faqContact[0]} <Link href={`/${locale}/kontakt`} className="text-accent underline underline-offset-4">{s.faqContact[1]}</Link>
                {s.faqContact[2]}
              </p>
            </div>
            <div>
              <Plate src="/collage/chase.png" width={585} height={920} ratio="4 / 5" caption={s.figs.chase} />
            </div>
          </div>
        </section>
        <CheckCta t={{ ...t.cta, label: s.ctaLabel }} locale={locale} />
      </main>
      <SiteFooter t={t} locale={locale} />
    </>
  );
}
