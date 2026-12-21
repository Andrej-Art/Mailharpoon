import type { Locale } from "@/i18n";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://mailharpoon.vercel.app").replace(/\/$/, "");
export const SITE_NAME = "Mailharpoon";
export const REPO_URL = "https://github.com/Andrej-Art/Mailharpoon";

export const abs = (path: string) => `${SITE_URL}${path}`;
export const ogLocale: Record<Locale, string> = { de: "de_DE", en: "en_US" };
/** The Open Graph card of a language: the brand card and the motto, 1200 × 630, from public/brand. */
export const ogImage = (locale: Locale, alt: string) => ({ url: `/brand/og-${locale}.png`, width: 1200, height: 630, alt });

/** Serialises JSON-LD safely for a <script> tag. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
