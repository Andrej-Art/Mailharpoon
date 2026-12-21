import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GUIDES, guideBySlug, guidePath } from "@/content/guides";
import { Band, CheckCta } from "@/components/Plate";
import { SiteFooter, SiteNav } from "@/components/Site";
import { ReadingProgress } from "@/components/ReadingProgress";
import { getDict, isLocale, locales } from "@/i18n";
import { abs, JsonLd, ogImage, ogLocale, SITE_NAME } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return locales.flatMap((locale) => GUIDES.map((g) => ({ locale, slug: g.content[locale].slug })));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const g = guideBySlug(locale, slug);
  if (!g) return {};
  const c = g.content[locale];
  return {
    title: { absolute: c.title },
    description: c.description,
    alternates: {
      canonical: guidePath(locale, g),
      languages: { de: guidePath("de", g), en: guidePath("en", g), "x-default": guidePath("en", g) },
    },
    openGraph: { type: "article", title: c.title, description: c.description, url: guidePath(locale, g), locale: ogLocale[locale], modifiedTime: g.updated, images: [ogImage(locale, getDict(locale).meta.ogAlt)] },
  };
}

export default async function GuidePage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const g = guideBySlug(locale, slug);
  if (!g) notFound();
  const t = getDict(locale);
  const s = t.site;
  const c = g.content[locale];
  const others = GUIDES.filter((x) => x.id !== g.id);
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" });
  // Headings like "3. Some step" are shown with the number set apart; a guide without numbers is numbered here.
  const numbered = c.sections.some((x) => /^\d+\.\s/.test(x.h2));
  const sections = c.sections.map((x, i) => {
    const m = x.h2.match(/^(\d+)\.\s+(.*)$/);
    const n = m ? m[1].padStart(2, "0") : numbered ? undefined : String(i + 1).padStart(2, "0");
    return { ...x, id: `${locale === "de" ? "abschnitt" : "section"}-${i + 1}`, n, title: m ? m[2] : x.h2 };
  });
  // The title breaks before its last two words, which carry the pink line.
  const words = c.h1.split(" ");
  const cut = Math.max(1, words.length - 2);
  const title: [string, string] = [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Article",
              headline: c.h1,
              description: c.description,
              inLanguage: locale,
              dateModified: g.updated,
              datePublished: g.updated,
              mainEntityOfPage: abs(guidePath(locale, g)),
              author: { "@type": "Person", name: "Andrej Artuschenko" },
              publisher: { "@type": "Organization", name: SITE_NAME, logo: { "@type": "ImageObject", url: abs("/brand/mailharpoon-card-sticker.png") } },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: SITE_NAME, item: abs(`/${locale}`) },
                { "@type": "ListItem", position: 2, name: t.nav.guides, item: abs(`/${locale}/ratgeber`) },
                { "@type": "ListItem", position: 3, name: c.h1, item: abs(guidePath(locale, g)) },
              ],
            },
          ],
        }}
      />
      <SiteNav t={t} locale={locale} path={`/${g.content[locale === "de" ? "en" : "de"].slug}`} section="guides" />

      <ReadingProgress target="guide" />
      <main>
        <Band
          image="/collage/banner-ratgeber.png"
          crumb={`${t.nav.guides} · ${t.guides.updated} ${date(g.updated)} · ${g.minutes} ${t.guides.minutes}`}
          title={title}
          lead={c.intro}
          caption={s.figs.ratgeber}
        />

        <section id="guide" className="block">
          <div className="wrap two wide-left">
            {/* The sections as numbered steps; the table of contents stays beside them. */}
            <div className="steps">
              {sections.map((x) => (
                <article key={x.id} id={x.id} className="step scroll-mt-20">
                  <span className="n">{x.n ? `${x.n}_` : "✓"}</span>
                  <div className="min-w-0">
                    <h2 className="mb-1.5 text-[24px] leading-[1.1] font-normal">{x.title}</h2>
                    {x.body.map((p) => (
                      <p key={p}>{p}</p>
                    ))}
                    {x.list && (
                      <ul>
                        {x.list.map((li) => (
                          <li key={li}>{li}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </article>
              ))}
            </div>
            <nav aria-label={t.guides.toc} className="panel lg:sticky lg:top-20">
              <div className="head">
                <span>{t.guides.toc}</span>
                <span>{String(sections.length).padStart(2, "0")}</span>
              </div>
              <ol className="body grid gap-1">
                {sections.map((x) => (
                  <li key={x.id}>
                    <a href={`#${x.id}`} className="flex items-baseline gap-3 py-1 text-[14px] text-ink-muted hover:text-ink">
                      <span className="num mb-0 w-6 shrink-0 text-accent">{x.n ?? "›"}</span>
                      <span>{x.title}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </div>
        </section>

        <CheckCta t={{ ...t.cta, label: s.ctaLabel, button: t.guides.related }} locale={locale} />

        <section className="block">
          <div className="wrap">
            <p className="crumb">{t.guides.more}</p>
            <div className="table guides">
              {others.map((o, i) => (
                <Link key={o.id} href={guidePath(locale, o)} className="row">
                  <span className="num">#{i + 1}</span>
                  <span className="row-name">
                    {o.content[locale].h1}
                    <span className="row-desc">{o.content[locale].description}</span>
                  </span>
                  <span className="row-meta">
                    {o.minutes} {t.guides.minutes}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>

      <SiteFooter t={t} locale={locale} />
    </>
  );
}
