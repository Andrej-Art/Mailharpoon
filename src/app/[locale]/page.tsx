import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HeroStage } from "@/components/HeroStage";
import { Plate } from "@/components/Plate";
import { Scanner } from "@/components/Scanner";
import { SiteFooter, SiteNav } from "@/components/Site";
import { MCP_EXAMPLE, mcpPage } from "@/content/mcp-page";
import { fill, getDict, isLocale } from "@/i18n";
import { abs, JsonLd, REPO_URL, SITE_NAME } from "@/lib/seo";
import { cachedTrends, trendEvidence } from "@/lib/trends/cached";
import { defang } from "@/lib/trends/store";
import { webRiskInUse } from "@/lib/webrisk-advisory";

// Matches the trends cache, so the list in the threat box stays current.
export const revalidate = 600;

const DOCS = `${REPO_URL}#mcp-server-for-ai-agents`;
// The checks of the "how we spot a fake" table, in the order of the layers.
const LAYER_KEYS = ["intel", "reputation", "lexical", "brand", "page", "network", "visual", "ai"] as const;

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const s = t.site;
  const p = mcpPage(locale);
  const trends = await cachedTrends().catch(() => null);
  const stamp = new Intl.DateTimeFormat(locale, { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(new Date());
  // The checks shown on this installation (the AI layer and the visual check only with an AI provider).
  const checks = LAYER_KEYS.filter((k) => k in t.layers.items);
  const demo = t.how.demo;
  const example = MCP_EXAMPLE[locale];
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "WebApplication",
              name: SITE_NAME,
              url: abs(`/${locale}`),
              description: t.meta.description,
              applicationCategory: "SecurityApplication",
              operatingSystem: "Any",
              browserRequirements: "Requires JavaScript",
              inLanguage: locale,
              isAccessibleForFree: true,
              featureList: [t.hero.tabs.url, t.hero.tabs.message, t.hero.tabs.qr, ...Object.values(t.layers.items).map((x) => x.title)],
            },
            { "@type": "Organization", name: SITE_NAME, url: abs("/"), logo: abs("/brand/mailharpoon-card-sticker.png"), sameAs: [REPO_URL] },
          ],
        }}
      />
      <SiteNav t={t} locale={locale} />

      <main>
        {/* ---------- Hero: the check field in the centre, the collage around it ---------- */}
        <section id="scanner" className="hero scroll-mt-16">
          <HeroStage />
          <div className="wrap hero-center">
            <p className="crumb">
              {t.os.tagline} &nbsp;·&nbsp; <span className="tag accent">{t.beta.label}</span>&nbsp; {s.free}
            </p>
            <h1>
              {t.hero.title1}
              <br />
              <em>{t.hero.title2}</em>
            </h1>
            <Scanner t={t} locale={locale} />
            <p className="privacy">
              <i aria-hidden />
              {t.hero.privacy}
            </p>
            {/* Google's terms: whoever promises protection with Web Risk says first that it is not perfect. */}
            {webRiskInUse() && <p className="privacy text-[12px] text-ink-faint">{t.hero.protectionNotice}</p>}
          </div>
          <p className="scene-cap">
            <i />
            {s.figs.hero}
          </p>
          {/* Shown only while a permitted source or Mailharpoon's own checks fill it; an empty box would read like an error. */}
          {trends?.domains.length ? (
            <aside className="hud">
              <p className="crumb">
                {t.os.threatTitle} · {fill(t.os.updated, { time: stamp })}
              </p>
              <div className="hud-rows">
                {/* Domains are text, never links, so nobody opens them by accident. */}
                {trends.domains.slice(0, 3).map((e) => (
                  <span key={e.name} className="contents">
                    <span className="domain">{defang(e.name)}</span>
                    <span className="why">{[e.brand, ...trendEvidence(t.news, e)].filter(Boolean).join(" · ")}</span>
                  </span>
                ))}
              </div>
              <Link href={`/${locale}/news`}>{t.os.trendsAll} →</Link>
            </aside>
          ) : null}
        </section>

        {/* ---------- The three decisions ---------- */}
        <div className="strip">
          {(["safe", "warn", "danger"] as const).map((k, i) => (
            <div key={k} className="cell">
              <span className={`v ${k}`}>
                {s.strip[k][0]} <small>· {["allow", "ask", "deny"][i]}</small>
              </span>
              <p>{s.strip[k][1]}</p>
            </div>
          ))}
        </div>

        {/* The result of a check renders here, below the hero, in the same layout as the mock. */}
        <section id="report-slot" className="block scroll-mt-16 empty:hidden" />

        {/* ---------- How to check a link ---------- */}
        <section id="how" className="block">
          <span className="bgword" aria-hidden>
            {t.os.windows.how}
          </span>
          <div className="wrap two">
            <div>
              <p className="crumb">{t.os.windows.how}</p>
              <h2>{t.how.title}</h2>
              <div className="steps">
                {t.how.steps.map(([title, body], i) => (
                  <div key={title} className="step">
                    <span className="n">{pad(i + 1)}_</span>
                    <div>
                      <h3>{title}</h3>
                      <p>{body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="panel" aria-hidden>
                <div className="head">
                  <span>{demo.label}</span>
                  <span>02 / 03</span>
                </div>
                <div className="body">
                  <div className="field">
                    <input type="text" value={demo.link} readOnly tabIndex={-1} />
                    <span className="btn border-0 border-l border-hairline-strong">{demo.check}</span>
                  </div>
                  <div className="chips">
                    {demo.layers.map((l, i) => (
                      <span key={l} className={i < 2 ? "live" : undefined}>
                        ■ {l}
                      </span>
                    ))}
                  </div>
                  <p className="cursor mb-0">{demo.scanning.replace(/\s*…$/, "")} </p>
                </div>
              </div>
              <Plate src="/collage/eye-screens.png" width={1344} height={756} caption={s.figs.eye} className="mt-[18px]" />
            </div>
          </div>
        </section>

        {/* ---------- How we spot a fake ---------- */}
        <section id="checks" className="block">
          <span className="bgword" aria-hidden>
            {t.os.windows.layers}
          </span>
          <div className="wrap two">
            <div>
              <p className="crumb">{t.os.windows.layers}</p>
              <h2>{t.layers.title}</h2>
              <p className="lead">{t.layers.lead}</p>
              <div className="table">
                {checks.map((k, i) => (
                  <div key={k} className="row">
                    <span className="num">{pad(i + 1)}</span>
                    <span className="row-name">
                      {t.layers.items[k].title}
                      <span className="row-desc">{t.layers.items[k].text}</span>
                    </span>
                    <span className="row-meta">{s.layerMeta[k]}</span>
                  </div>
                ))}
              </div>
              <Link href={`/${locale}/methodology`} className="link mt-4 pl-0">
                {t.layers.link} →
              </Link>
            </div>
            <div>
              <div className="panel">
                <div className="head">
                  <span>{t.layers.example}</span>
                  <span>02 / {pad(checks.length)}</span>
                </div>
                <div className="body age">
                  <div>
                    <b>{t.layers.demo.reputation.real}</b>
                    <i>{t.layers.demo.reputation.realAge}</i>
                    <span className="bar-ok" />
                  </div>
                  <div className="bad">
                    <b>{t.layers.demo.reputation.fake}</b>
                    <i>{t.layers.demo.reputation.fakeAge}</i>
                    <span className="bar-bad" />
                  </div>
                  <p className="small mb-0">{t.layers.demo.reputation.note}</p>
                </div>
              </div>
              <Plate src="/collage/checks.png" width={1600} height={900} caption={s.figs.checks} className="mt-[18px]" />
            </div>
          </div>
        </section>

        {/* ---------- For AI agents ---------- */}
        <section id="agents" className="block">
          <span className="bgword" aria-hidden>
            {t.nav.mcp}
          </span>
          <div className="wrap two">
            <div>
              <p className="crumb">{t.nav.mcp}</p>
              <h2>{s.agentsTitle}</h2>
              <p className="lead">{p.lead}</p>
              <div className="mock">
                <div className="mbar" aria-hidden>
                  <i />
                  <i />
                  <i />
                </div>
                <pre>
                  {`$ claude mcp add --transport http mailharpoon \\\n    ${abs("/api/mcp")}\n\n> ${example.call}\n{\n  "decision": `}
                  <b>{`"${example.result.decision}"`}</b>
                  {`,\n  "score": ${example.result.score},\n  "summary": "${example.result.summary}",\n  "reasons": [${example.result.reasons.map((x) => `\n    "${x.text}"`).join(",")}\n  ]\n}`}
                </pre>
                <span className="schema">{p.exampleTitle}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link href={`/${locale}/mcp`} className="btn">
                  {p.cta} →
                </Link>
                <a href={DOCS} target="_blank" rel="noreferrer" className="link">
                  {p.ctaDocs}
                </a>
              </div>
            </div>
            <div>
              <Plate src="/collage/chase.png" width={585} height={920} ratio="4 / 5" caption={s.figs.chase} />
            </div>
          </div>
        </section>

        {/* ---------- Brand: the card, the mark and the motto ---------- */}
        <section id="brand" className="block">
          <span className="bgword" aria-hidden>
            {s.brand.word}
          </span>
          <div className="wrap">
            <p className="crumb">{s.brand.crumb}</p>
            <h2>{s.brand.title}</h2>
            <p className="lead">{s.brand.lead}</p>
            <div className="brandset">
              <div className="bs-card">
                <Image src="/brand/mailharpoon-card-sticker.png" alt={s.brand.cardAlt} width={250} height={330} sizes="250px" />
              </div>
              <div className="bs-mark">
                <Image src="/brand/mailharpoon-mark.png" alt={s.brand.markAlt} width={160} height={160} />
                <span className="crumb">{s.brand.mark}</span>
              </div>
              <div className="bs-text">
                <p className="motto">
                  {t.hero.title1}
                  <br />
                  <em>{t.hero.title2}</em>
                </p>
                <p className="small">{s.brand.note}</p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter t={t} locale={locale} />
    </>
  );
}
