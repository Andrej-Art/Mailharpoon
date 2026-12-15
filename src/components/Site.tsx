import Link from "next/link";
import { legalPagesLive } from "@/content/legal";
import type { Dict, Locale } from "@/i18n";
import { LangSwitch } from "./LangSwitch";
import { ThemeToggle } from "./os/ThemeToggle";

const REPO = "https://github.com/Andrej-Art/Mailharpoon";

/** Logo mark: a harpoon fired out of a terminal bracket pair. */
export function Mark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} shapeRendering="crispEdges" aria-hidden>
      <defs>
        <linearGradient id="mh-neon" x1="16" y1="48" x2="48" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ff2e97" />
          <stop offset="1" stopColor="#9d5cff" />
        </linearGradient>
      </defs>
      <path d="M14 10H6v44h8M50 10h8v44h-8" fill="none" stroke="currentColor" strokeWidth="5" />
      <path d="M18 46 44 20" stroke="url(#mh-neon)" strokeWidth="6" strokeLinecap="square" />
      <path d="M32 18h14v14" fill="none" stroke="url(#mh-neon)" strokeWidth="6" />
      <path d="M24 46h-8v-8" fill="none" stroke="url(#mh-neon)" strokeWidth="5" />
    </svg>
  );
}

export function SectionLabel({ name, n }: { name: string; n: number }) {
  return (
    <p className="label">
      [ <span className="text-fg">{name}</span> / {String(n).padStart(3, "0")} ]
    </p>
  );
}

/** Menu entries in two groups: sections of the home page in the order they appear there, then pages of their own. */
function navGroups(t: Dict, locale: Locale) {
  const home: [string, string][] = [
    [`/${locale}#scanner`, t.nav.scanner],
    [`/${locale}#how`, t.nav.how],
    [`/${locale}#help`, t.nav.help],
    [`/${locale}#guides`, t.nav.guides],
    [`/${locale}#faq`, t.nav.faq],
  ];
  const pages: [string, string][] = [
    [`/${locale}/news`, t.nav.news],
    [`/${locale}/methodology`, t.nav.methodology],
    [`/${locale}/mcp`, t.nav.mcp],
    [`/${locale}/kontakt`, t.nav.contact],
  ];
  return { home, pages };
}

/** Top bar: logo, the few pages people look for, one primary action. Everything else is in the menu. */
export function SiteNav({ t, locale, path = "" }: { t: Dict; locale: Locale; path?: string }) {
  const other = locale === "de" ? "en" : "de";
  const { home, pages } = navGroups(t, locale);
  const current = (href: string) => href === `/${locale}${path}`;
  // The bar shows the help sections and the pages of their own except contact; the menu shows all.
  const bar = [...home.slice(2, 4), ...pages.slice(0, 3)];
  const menuLink = "flex min-h-11 items-center rounded-[8px] px-3 hover:bg-surface-2";
  return (
    <header className="sticky top-0 z-50 border-b border-hairline bg-surface/95 backdrop-blur-md">
      <nav className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-3 px-3 text-[15px] font-medium sm:px-5">
        <div className="flex min-w-0 items-center gap-3 xl:gap-4">
          <Link href={`/${locale}`} className="focus-ring flex min-h-11 shrink-0 items-center gap-2.5 rounded-[10px] px-1.5">
            <Mark size={26} className="text-ink" />
            <span className="text-[17px] font-bold tracking-tight text-ink">Mailharpoon</span>
            <span className="hidden rounded-full bg-accent-soft px-2 text-[14px] leading-6 font-semibold text-accent sm:inline">Beta</span>
          </Link>
          <div className="hidden items-center xl:flex">
            {bar.map(([href, label]) => (
              <Link key={href} href={href} aria-current={current(href) ? "page" : undefined} className="focus-ring navlink">
                {label}
              </Link>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Link href={`/${locale}#scanner`} className="btn btn-primary mr-2 hidden min-h-11 px-4 text-[15px] sm:inline-flex">
            {t.nav.scan}
          </Link>
          <a href={REPO} target="_blank" rel="noreferrer" aria-label="GitHub" title="GitHub" className="focus-ring hidden size-11 place-items-center rounded-[10px] text-ink-muted hover:bg-surface-2 hover:text-ink sm:grid">
            <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden>
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
            </svg>
          </a>
          <ThemeToggle labels={{ light: t.nav.lightMode, dark: t.nav.darkMode }} />
          <LangSwitch to={other} href={`/${other}${path}`} />
          <details className="group relative">
            <summary className="focus-ring flex min-h-11 cursor-pointer list-none items-center rounded-[10px] border border-control px-3.5 text-ink group-open:bg-surface-2">
              {t.nav.menu}
            </summary>
            <div className="win absolute right-0 mt-2 w-72 p-2 shadow-[0_12px_32px_rgb(0_0_0/0.25)]">
              <p className="eyebrow px-3 pt-2 pb-1">{t.nav.home}</p>
              {home.map(([href, label]) => (
                <Link key={href} href={href} className={`${menuLink} text-ink`}>
                  {label}
                </Link>
              ))}
              <p className="eyebrow mt-2 border-t border-hairline px-3 pt-3 pb-1">{t.nav.pages}</p>
              {pages.map(([href, label]) => (
                <Link key={href} href={href} aria-current={current(href) ? "page" : undefined} className={`${menuLink} ${current(href) ? "text-accent" : "text-ink"}`}>
                  {label}
                </Link>
              ))}
            </div>
          </details>
        </div>
      </nav>
    </header>
  );
}

/** Footer: all pages, legal links, disclaimer. */
export function SiteFooter({ t, locale }: { t: Dict; locale: Locale }) {
  return (
    <footer className="mt-24 border-t border-hairline bg-surface">
      <div className="mx-auto grid max-w-[1200px] gap-8 px-4 py-12 sm:px-5 md:grid-cols-[1.5fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2.5 text-lg font-bold">
            <Mark size={28} className="text-fg" />
            Mailharpoon
          </div>
          <p className="mt-3 max-w-sm text-[15px] text-ink-muted">{t.footer.tagline}</p>
          <p className="mt-3 max-w-sm text-[14px] text-ink-faint">{t.footer.disclaimer}</p>
        </div>
        <ul className="text-[15px] text-ink-muted">
          {[...navGroups(t, locale).home, ...navGroups(t, locale).pages].map(([href, label]) => (
            <li key={href}>
              <Link className="inline-flex min-h-10 items-center hover:text-ink" href={href}>
                {label}
              </Link>
            </li>
          ))}
        </ul>
        <ul className="text-[15px] text-ink-muted">
          <li><a className="inline-flex min-h-10 items-center hover:text-ink" href={REPO} target="_blank" rel="noreferrer">GitHub ↗</a></li>
          {legalPagesLive() && (
            <>
              <li><Link className="inline-flex min-h-10 items-center hover:text-ink" href={`/${locale}/impressum`}>{t.footer.imprint}</Link></li>
              <li><Link className="inline-flex min-h-10 items-center hover:text-ink" href={`/${locale}/datenschutz`}>{t.footer.privacy}</Link></li>
            </>
          )}
          <li className="py-2 text-[14px] text-ink-faint">{t.footer.rights}</li>
          <li className="py-2 text-[14px] text-ink-faint">{t.footer.made}</li>
        </ul>
      </div>
    </footer>
  );
}
