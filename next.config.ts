import type { NextConfig } from "next";
import { analyticsCspSources, analyticsHost, analyticsProvider } from "./src/lib/analytics";

// Visitor statistics (src/lib/analytics.ts): Vercel is same-origin, Plausible needs its host for script and beacon.
const stats = analyticsCspSources(analyticsProvider(), analyticsHost());
const csp = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' lets the in-browser OCR (Tesseract.js, public/tesseract/) compile WebAssembly; it allows no JavaScript eval.
  ["script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'", ...stats.script].join(" ") + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  ["connect-src 'self'", ...stats.connect].join(" "),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Keep the legacy v1 code and ML pipeline out of the serverless bundle.
  outputFileTracingExcludes: { "*": ["legacy/**", "ml/**", "images/**"] },
  // Headless Chromium for the rendered page check. The package locates its compressed
  // binary by relative path, so it must stay outside the bundle and be traced explicitly.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  // The page worker (src/lib/page-worker) is started from a file of its own, built before next build.
  outputFileTracingIncludes: {
    "/api/scan": ["./node_modules/@sparticuz/chromium/bin/**", "./dist-worker/page-worker.cjs", "./dist-worker/page-worker.licenses.txt"],
    "/api/mcp": ["./node_modules/@sparticuz/chromium/bin/**", "./dist-worker/page-worker.cjs", "./dist-worker/page-worker.licenses.txt"],
  },
  async headers() {
    return [
      // OCR engine and models: large, rarely changing, cached for a week.
      { source: "/tesseract/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
    ];
  },
};

export default nextConfig;
