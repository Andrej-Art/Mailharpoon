import type { Metadata, Viewport } from "next";
import { Antonio, IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { notFound } from "next/navigation";
import { getDict, isLocale, locales } from "@/i18n";
import { ogImage, ogLocale, REPO_URL, SITE_NAME, SITE_URL } from "@/lib/seo";
import { Notice } from "@/components/os/Notice";
import { Analytics } from "@/components/Analytics";
import { statsNoticeSentence } from "@/lib/analytics";
import "../globals.css";

// The family type of iSecNewton: Antonio for headlines, buttons and big numbers, IBM Plex Sans for
// running text, IBM Plex Mono for labels, crumbs, numbers and code. Self-hosted through next/font.
const antonio = Antonio({ subsets: ["latin", "latin-ext"], weight: ["200", "300", "400", "500"], variable: "--font-antonio", display: "swap" });
const plexSans = IBM_Plex_Sans({ subsets: ["latin", "latin-ext"], weight: ["400", "500"], variable: "--font-plex-sans", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin", "latin-ext"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDict(locale);
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: t.meta.title, template: "%s, Mailharpoon" },
    description: t.meta.description,
    applicationName: SITE_NAME,
    authors: [{ name: "Andrej Artuschenko", url: REPO_URL }],
    alternates: { canonical: `/${locale}`, languages: { de: "/de", en: "/en", "x-default": "/en" } },
    openGraph: { siteName: SITE_NAME, title: t.meta.ogTitle, description: t.meta.description, locale: ogLocale[locale], type: "website", url: `/${locale}`, images: [ogImage(locale, t.meta.ogAlt)] },
    twitter: { card: "summary_large_image", title: t.meta.ogTitle, description: t.meta.description, images: [ogImage(locale, t.meta.ogAlt)] },
    // The mark, the harpoon through the letter, as the browser icon; the 512 also serves as the touch icon.
    icons: {
      icon: [
        { url: "/favicon-48.png", sizes: "48x48", type: "image/png" },
        { url: "/favicon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/favicon-512.png", sizes: "512x512", type: "image/png" }],
    },
    robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
    formatDetection: { telephone: false, email: false },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#070b26" },
    { media: "(prefers-color-scheme: light)", color: "#f3f4f8" },
  ],
};

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html suppressHydrationWarning lang={locale} className={`${antonio.variable} ${plexSans.variable} ${plexMono.variable}`}>
      <head>
        {/* Apply a stored light/dark choice before first paint so the page never flashes. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("mh-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-dvh overflow-x-clip">
        {children}
        <Notice n={{ ...getDict(locale).notice, body: getDict(locale).notice.body + statsNoticeSentence(locale) }} locale={locale} />
        <Analytics />
      </body>
    </html>
  );
}
