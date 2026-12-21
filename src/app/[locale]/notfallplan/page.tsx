import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Band, CheckCta, Plate } from "@/components/Plate";
import { RescuePlan } from "@/components/RescuePlan";
import { SiteFooter, SiteNav } from "@/components/Site";
import { GUIDES, guidePath } from "@/content/guides";
import { getDict, isLocale, locales } from "@/i18n";

export const generateStaticParams = () => locales.map((locale) => ({ locale }));

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const h = getDict(locale).help;
  return { title: h.title, description: h.lead, alternates: { canonical: `/${locale}/notfallplan`, languages: { de: "/de/notfallplan", en: "/en/notfallplan", "x-default": "/en/notfallplan" } } };
}

/** What to do after a click: pick what happened, follow the steps. */
export default async function EmergencyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const s = t.site;
  const clicked = GUIDES.find((g) => g.id === "clicked")!;
  return (
    <>
      <SiteNav t={t} locale={locale} path="/notfallplan" section="help" />
      <main>
        <Band image="/collage/banner-notfallplan.png" crumb={t.nav.help} title={s.titles.help} lead={t.help.lead} caption={s.figs.notfallplan} />
        <section className="block">
          <div className="wrap two">
            <div>
              <RescuePlan t={t.help}>
                <p className="crumb">{t.help.plan.ask}</p>
              </RescuePlan>
              <Plate src="/collage/eye-screens.png" width={1344} height={756} caption={s.figs.eye} className="mt-[18px]" />
            </div>
            <div>
              <p className="crumb">{s.stepLabel}</p>
              <div className="steps">
                {t.help.steps.map(([title, body], i) => (
                  <div key={title} className="step">
                    <span className="n">0{i + 1}_</span>
                    <div>
                      <h3>{title}</h3>
                      <p>{body}</p>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-6">
                <Link href={guidePath(locale, clicked)} className="btn ghost">
                  {t.help.more}
                </Link>
              </p>
            </div>
          </div>
        </section>
        <CheckCta t={{ ...t.cta, label: s.ctaLabel }} locale={locale} />
      </main>
      <SiteFooter t={t} locale={locale} />
    </>
  );
}
