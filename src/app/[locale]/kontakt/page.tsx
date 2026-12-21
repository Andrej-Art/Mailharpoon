import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContactForm } from "@/components/ContactForm";
import { Band, Plate } from "@/components/Plate";
import { SiteFooter, SiteNav } from "@/components/Site";
import { OPERATOR } from "@/content/legal";
import { getDict, isLocale, locales } from "@/i18n";

export const generateStaticParams = () => locales.map((locale) => ({ locale }));

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const c = getDict(locale).contact;
  return { title: c.title, description: c.lead, alternates: { canonical: `/${locale}/kontakt`, languages: { de: "/de/kontakt", en: "/en/kontakt" } }, robots: { index: false } };
}

export default async function ContactPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const c = t.contact;
  const s = t.site;
  return (
    <>
      <SiteNav t={t} locale={locale} path="/kontakt" section="contact" />
      <main>
        <Band image="/collage/banner-kontakt.png" crumb={c.title} title={s.titles.contact} lead={c.lead} caption={s.figs.kontakt} />
        <section className="block">
          <div className="wrap two">
            <div>
              <ContactForm t={c} locale={locale} email={OPERATOR.email} />
            </div>
            <div>
              <div className="panel">
                <div className="head">
                  <span>{s.direct.title}</span>
                </div>
                <div className="body">
                  <p>
                    {s.direct.lead}{" "}
                    <a href={`mailto:${OPERATOR.email}`} className="font-mono text-ink hover:text-accent">
                      {OPERATOR.email}
                    </a>
                  </p>
                  <p className="small mb-0">{s.direct.note}</p>
                </div>
              </div>
              <Plate src="/collage/chase.png" width={585} height={920} ratio="4 / 5" caption={s.figs.chase} className="mt-[18px]" />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter t={t} locale={locale} />
    </>
  );
}
