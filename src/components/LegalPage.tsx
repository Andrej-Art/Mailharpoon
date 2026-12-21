import { notFound } from "next/navigation";
import { Band } from "@/components/Plate";
import { SiteFooter, SiteNav } from "@/components/Site";
import { legalPagesLive, type LegalSection } from "@/content/legal";
import type { Dict, Locale } from "@/i18n";

/** Impressum and privacy policy: the legal band, then plain sections in reading width. */
export function LegalPage({ t, locale, path, title, lead, updated, sections }: { t: Dict; locale: Locale; path: string; title: string; lead: string; updated?: string; sections: LegalSection[] }) {
  if (!legalPagesLive()) notFound();
  return (
    <>
      <SiteNav t={t} locale={locale} path={path} />
      <main>
        <Band image="/collage/banner-rechtliches.png" crumb={t.site.legalLabel} title={`${title}.`} lead={lead} caption={t.site.figs.rechtliches}>
          {updated && <p className="crumb plain">{updated}</p>}
        </Band>
        <section className="block">
          <div className="wrap legal-text">
            {sections.map((s) => (
              <section key={s.h}>
                <h3>{s.h}</h3>
                {s.p?.map((x, i) => (
                  <p key={`p${i}`}>{x}</p>
                ))}
                {s.list && (
                  <ul>
                    {s.list.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                )}
                {s.after?.map((x, i) => (
                  <p key={`a${i}`}>{x}</p>
                ))}
              </section>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter t={t} locale={locale} />
    </>
  );
}
