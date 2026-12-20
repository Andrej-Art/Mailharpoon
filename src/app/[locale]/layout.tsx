import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { notFound } from "next/navigation";
import { getDict, isLocale, locales } from "@/i18n";
import { ogLocale, REPO_URL, SITE_NAME, SITE_URL } from "@/lib/seo";
import { Notice } from "@/components/os/Notice";
import { Analytics } from "@/components/Analytics";
import { statsNoticeSentence } from "@/lib/analytics";
import "../globals.css";

const geist = Geist({ subsets: ["latin", "latin-ext"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-geist-mono", display: "swap" });

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDict(locale);
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: t.meta.title, template: "%s | Mailharpoon" },
    description: t.meta.description,
    applicationName: SITE_NAME,
    authors: [{ name: "Andrej Artuschenko", url: REPO_URL }],
    alternates: { canonical: `/${locale}`, languages: { de: "/de", en: "/en", "x-default": "/en" } },
    openGraph: { siteName: SITE_NAME, title: t.meta.ogTitle, description: t.meta.description, locale: ogLocale[locale], type: "website", url: `/${locale}` },
    twitter: { card: "summary_large_image", title: t.meta.ogTitle, description: t.meta.description },
    robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
    formatDetection: { telephone: false, email: false },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#100c16" },
    { media: "(prefers-color-scheme: light)", color: "#f7f6fa" },
  ],
};

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html suppressHydrationWarning lang={locale} className={`${geist.variable} ${geistMono.variable}`}>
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
