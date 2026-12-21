import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteNav } from "@/components/Site";
import { Band, Plate } from "@/components/Plate";
import { MCP_EXAMPLE, mcpPage } from "@/content/mcp-page";
import { webRiskInUse } from "@/lib/webrisk-advisory";
import { getDict, isLocale, locales } from "@/i18n";
import { ogLocale, REPO_URL, SITE_URL } from "@/lib/seo";

export const generateStaticParams = () => locales.map((locale) => ({ locale }));

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const p = mcpPage(locale);
  return {
    title: p.meta.title,
    description: p.meta.description,
    alternates: { canonical: `/${locale}/mcp`, languages: { de: "/de/mcp", en: "/en/mcp", "x-default": "/en/mcp" } },
    openGraph: { title: p.meta.title, description: p.meta.description, url: `/${locale}/mcp`, type: "website", locale: ogLocale[locale] },
    twitter: { card: "summary_large_image", title: p.meta.title, description: p.meta.description },
  };
}

const ENDPOINT = `${SITE_URL}/api/mcp`;
const DOCS = `${REPO_URL}#mcp-server-for-ai-agents`;
const GUARD_DOCS = `${REPO_URL}/tree/main/integrations/claude-code`;
const GUARD_INSTALL = "/plugin install mailharpoon-guard --marketplace Andrej-Art/Mailharpoon";
/** Sources are web addresses, or "repo:<path>" for a file in this repository. */
const sourceHref = (s: string) => (s.startsWith("repo:") ? `${REPO_URL}/blob/main/${s.slice(5).split("/").map(encodeURIComponent).join("/")}` : s);

const SETUP = {
  claude: `claude mcp add --transport http mailharpoon ${ENDPOINT} \\\n  --header "Authorization: Bearer mh_live_…"`,
  other: JSON.stringify({ mcpServers: { mailharpoon: { url: ENDPOINT, headers: { Authorization: "Bearer mh_live_…" } } } }, null, 2),
  local: "git clone https://github.com/Andrej-Art/Mailharpoon\ncd Mailharpoon && npm ci\nclaude mcp add mailharpoon -- npm --prefix \"$PWD\" run -s mcp",
};

const DECISION: Record<string, string> = { allow: "safe", ask: "warn", deny: "danger" };

/** A terminal mock with a caption in the corner. */
function Term({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="mock">
      <div className="mbar" aria-hidden>
        <i />
        <i />
        <i />
      </div>
      <pre tabIndex={0} aria-label={label}>
        {children}
      </pre>
      <span className="schema">{label}</span>
    </div>
  );
}

export default async function McpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const s = t.site;
  const p = mcpPage(locale);
  const example = MCP_EXAMPLE[locale];
  const result = JSON.stringify(example.result, null, 2);
  const [before, after] = result.split(`"${example.result.decision}"`);

  return (
    <>
      <SiteNav t={t} locale={locale} path="/mcp" section="mcp" />
      <main>
        <Band image="/collage/banner-agenten.png" crumb={p.label} title={s.titles.mcp} lead={p.lead}>
          {/* Google's terms: whoever promises protection with Web Risk says first that it is not perfect. */}
          {webRiskInUse() && <p className="small max-w-[54ch]">{t.hero.protectionNotice}</p>}
          <p className="flex flex-wrap items-center gap-3">
            <Link href={`/${locale}/kontakt?topic=mcp_access`} className="btn">
              {p.cta} →
            </Link>
            <a href={DOCS} target="_blank" rel="noreferrer" className="link">
              {p.ctaDocs}
            </a>
          </p>
        </Band>

        {/* ---------- Why ---------- */}
        <section className="block">
          <div className="wrap">
            <p className="crumb">{p.whyTitle}</p>
            <h2>{s.agentsWhy}</h2>
            <p className="lead">{p.whyLead}</p>
            <div className="cards3">
              {p.why.map((w, i) => (
                <article key={w.head}>
                  <span className="num">#{i + 1}</span>
                  <h3>{w.head}</h3>
                  <p>{w.text}</p>
                  {w.sources.map(([label, href]) => (
                    <a key={href} href={sourceHref(href)} target="_blank" rel="noreferrer" className="row-meta hover:text-accent">
                      {label} ↗
                    </a>
                  ))}
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- How it works and the two tools ---------- */}
        <section className="block">
          <div className="wrap two">
            <div>
              <p className="crumb">{p.flowTitle}</p>
              <div className="steps">
                {p.flow.map(([h, text], i) => (
                  <div key={h} className="step">
                    <span className="n">0{i + 1}_</span>
                    <div>
                      <h3>{h}</h3>
                      <p>{text}</p>
                    </div>
                  </div>
                ))}
              </div>
              <p className="crumb mt-8">{p.toolsTitle}</p>
              <div className="tools2">
                {p.tools.map((tool) => (
                  <div key={tool.name}>
                    <b>{tool.name}</b>
                    <p>{tool.what}</p>
                    <span>{tool.params}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="crumb">{p.exampleTitle}</p>
              <Term label={p.exampleNote.split(".")[0]}>
                {`> ${example.call}\n${before}`}
                <b>{`"${example.result.decision}"`}</b>
                {after}
              </Term>
              <p className="crumb mt-7">{p.decisionsTitle}</p>
              <div className="strip stacked">
                {p.decisions.map(([k, text]) => (
                  <div key={k} className="cell">
                    <span className={`v ${DECISION[k]}`}>{k}</span>
                    <p>{text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ---------- Tool or guard ---------- */}
        <section id="guard" className="block scroll-mt-16">
          <div className="wrap two">
            <div>
              <p className="crumb">{p.guardTitle}</p>
              <h2>{s.guardTitle}</h2>
              <p className="lead">{p.guardLead}</p>
              <div className="table">
                {p.guardRows.map(([k, text]) => (
                  <div key={k} className="row">
                    <span className={`num text-${DECISION[k]}`}>{k}</span>
                    <span className="row-name">
                      {text.split(/[,.:]/)[0]}
                      <span className="row-desc">{text}</span>
                    </span>
                    <span className="row-meta" />
                  </div>
                ))}
              </div>
              <p className="small mt-4">{p.guardNote}</p>
              <p className="small">
                {p.guardCovers}{" "}
                <a href={GUARD_DOCS} target="_blank" rel="noreferrer" className="text-ink underline decoration-hairline-strong underline-offset-4 hover:text-accent">
                  {p.guardDocs} ↗
                </a>
              </p>
            </div>
            <div>
              <p className="crumb">{p.setupTitle}</p>
              <div className="plugin-id">
                <Image src="/brand/mailharpoon-mark.png" alt="" width={96} height={96} />
                <span>
                  <b>mailharpoon-guard</b>
                  <small>{p.guardInstall}</small>
                </span>
              </div>
              <Term label={`${p.setupClaude}, ${p.guardInstall}`}>{`$ ${SETUP.claude}\n\n$ ${GUARD_INSTALL}`}</Term>
              <p className="small">
                {p.setupLead} <span className="font-mono break-all text-ink">{ENDPOINT}</span>
              </p>
              <p className="crumb mt-6">{p.setupOther}</p>
              <Term label={p.setupOther}>{SETUP.other}</Term>
              <p className="crumb mt-6">{p.setupLocal}</p>
              <Term label={p.setupLocal}>{SETUP.local}</Term>
              <Plate src="/collage/eye-screens.png" width={1344} height={756} className="mt-[18px]" />
            </div>
          </div>
        </section>

        {/* ---------- Cloud or self-hosted ---------- */}
        <section className="block">
          <div className="wrap">
            <p className="crumb">{p.optionsTitle}</p>
            <h2>{p.optionsTitle}</h2>
            <p className="lead">{p.optionsLead}</p>
            <div className="cards3">
              {p.options.map((o) => (
                <article key={o.name}>
                  <span className="num">{o.tag}</span>
                  <h3>{o.name}</h3>
                  <ul>
                    {o.items.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                  {o.link === "docs" ? (
                    <a href={DOCS} target="_blank" rel="noreferrer" className="btn ghost self-start">
                      {o.cta} ↗
                    </a>
                  ) : (
                    <Link href={`/${locale}/kontakt?topic=${o.link === "more" ? "more_quota" : "mcp_access"}`} className="btn ghost self-start">
                      {o.cta} →
                    </Link>
                  )}
                </article>
              ))}
            </div>
            <p className="small mt-4">{p.optionsNote}</p>
          </div>
        </section>

        {/* ---------- Access and privacy ---------- */}
        <section className="block">
          <div className="wrap two">
            <div>
              <p className="crumb">{p.accessTitle}</p>
              <div className="table">
                {p.access.map((x, i) => (
                  <div key={x} className="row">
                    <span className="num">0{i + 1}</span>
                    <span className="row-name normal-case tracking-normal font-light">{x}</span>
                    <span className="row-meta" />
                  </div>
                ))}
              </div>
              <p className="mt-6">
                <Link href={`/${locale}/kontakt?topic=mcp_access`} className="btn">
                  {p.cta} →
                </Link>
              </p>
            </div>
            <div>
              <p className="crumb">{p.privacyTitle}</p>
              <div className="table">
                {p.privacy.map((x, i) => (
                  <div key={x} className="row">
                    <span className="num">0{i + 1}</span>
                    <span className="row-name normal-case tracking-normal font-light">{x}</span>
                    <span className="row-meta" />
                  </div>
                ))}
              </div>
              <p className="mt-6">
                <Link href={`/${locale}/datenschutz`} className="link pl-0">
                  {p.privacyLink} →
                </Link>
              </p>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter t={t} locale={locale} />
    </>
  );
}
