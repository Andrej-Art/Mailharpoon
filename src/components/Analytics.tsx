import Script from "next/script";
import { Analytics as VercelAnalytics } from "@vercel/analytics/next";
import { analyticsHost, analyticsProvider } from "@/lib/analytics";
import { SITE_URL } from "@/lib/seo";

/** Cookie-free visitor statistics, rendered only when NEXT_PUBLIC_ANALYTICS selects a provider (src/lib/analytics.ts). */
export function Analytics() {
  const provider = analyticsProvider();
  if (provider === "vercel") return <VercelAnalytics />;
  if (provider === "plausible") {
    const host = analyticsHost();
    return <Script defer data-domain={new URL(SITE_URL).hostname} data-api={`${host}/api/event`} src={`${host}/js/script.js`} strategy="afterInteractive" />;
  }
  return null;
}
