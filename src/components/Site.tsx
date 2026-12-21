import Image from "next/image";
import Link from "next/link";
import { legalPagesLive } from "@/content/legal";
import type { Dict, Locale } from "@/i18n";
import { REPO_URL } from "@/lib/seo";
import { TopBar, type NavLink } from "./TopBar";

/** Pages the header can mark as the current one. */
export type NavSection = "help" | "guides" | "news" | "methodology" | "mcp" | "contact";

/** The pages in the top bar, in the order of the mock. */
export function navLinks(t: Dict, locale: Locale): NavLink[] {
  return [
    { href: `/${locale}/notfallplan`, label: t.nav.help, section: "help" },
    { href: `/${locale}/ratgeber`, label: t.nav.guides, section: "guides" },
    { href: `/${locale}/news`, label: t.nav.news, section: "news" },
    { href: `/${locale}/methodology`, label: t.nav.methodology, section: "methodology" },
    { href: `/${locale}/mcp`, label: t.nav.mcp, section: "mcp" },
  ];
}

/**
 * Announcement bar and top bar. `path` is the page's path without the locale, used by the language
 * switch; `section` marks the current page in the navigation.
 */
export function SiteNav({ t, locale, path = "", section }: { t: Dict; locale: Locale; path?: string; section?: NavSection }) {
  const other = locale === "de" ? "en" : "de";
  const home = path === "";
  return (
    <>
      <div className="bar">
        <span>{t.site.announce}</span>
        <Link href={home ? `/${locale}/news` : `/${locale}`}>{home ? t.site.announceNews : t.site.announceCheck}</Link>
      </div>
      <header className="top">
        <TopBar
          locale={locale}
          links={navLinks(t, locale)}
          current={section}
          contact={{ href: `/${locale}/kontakt`, label: t.nav.contact, section: "contact" }}
          scan={{ href: `/${locale}#scanner`, label: t.nav.scan }}
          other={{ locale: other, href: `/${other}${path}`, label: t.site.otherLanguage }}
          by={{ lead: t.site.by, name: t.site.byName }}
          beta={t.beta.label}
          menu={t.nav.menu}
          theme={{ light: t.nav.lightMode, dark: t.nav.darkMode }}
        />
      </header>
    </>
  );
}

/** Footer: endorsement, four columns, disclaimer and licence line. */
export function SiteFooter({ t, locale }: { t: Dict; locale: Locale }) {
  const s = t.site;
  const legal = legalPagesLive();
  const cols: [string, [string, string, boolean?][]][] = [
    [s.cols.check, [[`/${locale}`, s.links.checkLink], [`/${locale}?tab=message`, s.links.checkMessage], [`/${locale}/news`, s.links.warnings]]],
    [s.cols.know, [[`/${locale}/notfallplan`, t.nav.help], [`/${locale}/ratgeber`, t.nav.guides], [`/${locale}/methodology`, s.links.methodology]]],
    [s.cols.agents, [[`/${locale}/mcp`, s.links.mcp], [`/${locale}/mcp#guard`, s.links.plugin], [REPO_URL, s.links.source, true]]],
    [
      s.cols.legal,
      [
        ...(legal ? ([[`/${locale}/impressum`, t.footer.imprint], [`/${locale}/datenschutz`, t.footer.privacy]] as [string, string][]) : []),
        [`/${locale}/kontakt`, t.footer.contact],
        [`${REPO_URL}/blob/main/NOTICE.md`, s.links.licenses, true],
      ],
    ],
  ];
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="endorse">
          {/* The iSecNewton badge, not the Mailharpoon card: the sentence is about the company. */}
          <Image src="/collage/badge.png" alt="" width={192} height={192} />
          <div>
            {s.endorse}
            <small>{s.endorseSub}</small>
          </div>
        </div>
        <div className="foot-cols">
          {cols.map(([title, links]) => (
            <div key={title}>
              <h4>{title}</h4>
              {links.map(([href, label, external]) =>
                external ? (
                  <a key={href} href={href} target="_blank" rel="noreferrer">
                    {label} ↗
                  </a>
                ) : (
                  <Link key={href} href={href}>
                    {label}
                  </Link>
                ),
              )}
            </div>
          ))}
        </div>
        <p className="fine">{t.footer.disclaimer}</p>
        <p className="fine">
          {t.footer.rights}. {t.footer.made}
        </p>
      </div>
    </footer>
  );
}
