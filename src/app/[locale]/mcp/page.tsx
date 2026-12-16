import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ArrowUpRight, Bot, Check, Gauge, KeyRound, Server, ShieldAlert, ShieldCheck, Terminal, TriangleAlert, Wrench, type LucideIcon } from "lucide-react";
import { SiteFooter, SiteNav } from "@/components/Site";
import { Window } from "@/components/os/Window";
import { MCP_EXAMPLE, MCP_PAGE } from "@/content/mcp-page";
import { getDict, isLocale, locales } from "@/i18n";
import { REPO_URL, SITE_URL } from "@/lib/seo";

export const generateStaticParams = () => locales.map((locale) => ({ locale }));

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const p = MCP_PAGE[locale];
  return {
    title: p.meta.title,
    description: p.meta.description,
    alternates: { canonical: `/${locale}/mcp`, languages: { de: "/de/mcp", en: "/en/mcp", "x-default": "/en/mcp" } },
  };
}

const ENDPOINT = `${SITE_URL}/api/mcp`;
const DOCS = `${REPO_URL}#mcp-server-for-ai-agents`;
const REPORT = `${REPO_URL}/blob/main/reports/${encodeURIComponent("Phishing MCPs im Vergleich.md")}`;
const GUARD_DOCS = `${REPO_URL}/tree/main/integrations/claude-code`;
const GUARD_INSTALL = "/plugin install mailharpoon-guard --marketplace Andrej-Art/Mailharpoon";
/** Sources are web addresses, or "repo:<path>" for a file in this repository. */
const sourceHref = (s: string) => (s.startsWith("repo:") ? `${REPO_URL}/blob/main/${s.slice(5).split("/").map(encodeURIComponent).join("/")}` : s);

const SETUP = {
  claude: `claude mcp add --transport http mailharpoon ${ENDPOINT} \\\n  --header "Authorization: Bearer mh_live_…"`,
  other: JSON.stringify({ mcpServers: { mailharpoon: { url: ENDPOINT, headers: { Authorization: "Bearer mh_live_…" } } } }, null, 2),
  local: "git clone https://github.com/Andrej-Art/Mailharpoon\ncd Mailharpoon && npm ci\nclaude mcp add mailharpoon -- npm --prefix \"$PWD\" run -s mcp",
};

const DECISION_STYLE: Record<string, string> = {
  allow: "border-ok/60 text-ok",
  ask: "border-warn/60 text-warn",
  deny: "border-bad/60 text-bad",
};

function H2({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-3 text-[clamp(1.4rem,3vw,2rem)] leading-tight font-bold tracking-tight">
      <Icon className="size-6 shrink-0 text-harpoon" aria-hidden />
      {children}
    </h2>
  );
}

/** Code block, reachable by keyboard so it can be scrolled; named by its caption or by `name`. */
function Code({ label, name, children }: { label?: string; name?: string; children: string }) {
  return (
    <figure className="min-w-0">
      {label && <figcaption className="label mb-2">{label}</figcaption>}
      <pre tabIndex={0} aria-label={label ?? name} className="focus-ring overflow-x-auto rounded-[10px] bg-surface-2 p-4 font-mono text-[14px] leading-relaxed text-fg">
        <code>{children}</code>
      </pre>
    </figure>
  );
}

export default async function McpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDict(locale);
  const p = MCP_PAGE[locale];

  return (
    <>
      <SiteNav t={t} locale={locale} path="/mcp" />
      <main className="mx-auto max-w-6xl space-y-14 px-4 pt-10 pb-4">
        <nav aria-label="Breadcrumb" className="label flex flex-wrap gap-2">
          <Link href={`/${locale}`} className="hover:text-fg">{t.nav.home}</Link>
          <span>/</span>
          <span>{t.nav.mcp}</span>
        </nav>

        <Window as="article" title="MCP" hideTitle>
          <div className="max-w-3xl p-1 sm:p-4">
            <p className="label flex items-center gap-2"><Bot className="size-4 text-harpoon" aria-hidden />{p.label}</p>
            <h1 className="mt-4 text-[clamp(2.2rem,5.4vw,3.6rem)] leading-[1.05] font-bold tracking-tight">{p.title}</h1>
            <p className="mt-6 measure text-[clamp(1.15rem,1.6vw,1.3rem)] leading-[1.6] text-muted">{p.lead}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={`/${locale}/kontakt?topic=mcp_access`} className="focus-ring inline-flex items-center gap-2 border border-harpoon bg-harpoon min-h-11 px-5 py-2.5 font-sans text-[15px] font-semibold text-void">
                {p.cta} <ArrowRight className="size-4" aria-hidden />
              </Link>
              <a href={DOCS} target="_blank" rel="noreferrer" className="focus-ring inline-flex items-center gap-2 border border-line-strong min-h-11 px-5 py-2.5 font-sans text-[15px] font-semibold hover:border-harpoon hover:text-harpoon">
                {p.ctaDocs} <ArrowUpRight className="size-4" aria-hidden />
              </a>
            </div>
          </div>
        </Window>

        <Window title={p.whyTitle} hideTitle>
          <div className="space-y-6">
            <H2 icon={TriangleAlert}>{p.whyTitle}</H2>
            <p className="measure text-[18px] leading-[1.65] text-muted">{p.whyLead}</p>
            <div className="grid gap-4 md:grid-cols-3">
              {p.why.map((w) => (
                <section key={w.head} className="flex flex-col border border-line-strong bg-panel-2 p-5">
                  <h3 className="font-mono text-[clamp(1.3rem,2.4vw,1.7rem)] leading-tight font-bold text-harpoon">{w.head}</h3>
                  <p className="mt-4 flex-1 text-[18px] leading-[1.65] text-muted">{w.text}</p>
                  <ul className="mt-5 text-[15px]">
                    {w.sources.map(([label, href]) => (
                      <li key={href}>
                        <a href={sourceHref(href)} target="_blank" rel="noreferrer" className="inline-block py-2.5 text-fg underline decoration-line-strong underline-offset-4 hover:text-harpoon">{label} ↗</a>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </Window>

        <Window title={p.flowTitle}>
          <ol className="grid gap-4 md:grid-cols-3">
            {p.flow.map(([h, text], i) => (
              <li key={h} className="border border-line-strong bg-panel-2 p-5">
                <span className="font-mono text-[14px] text-harpoon">0{i + 1}</span>
                <h3 className="mt-2 text-lg font-bold">{h}</h3>
                <p className="mt-2 text-[18px] leading-[1.65] text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </Window>

        <Window title={p.toolsTitle} hideTitle>
          <div className="space-y-8">
            <H2 icon={Wrench}>{p.toolsTitle}</H2>
            <div className="grid gap-4 md:grid-cols-2">
              {p.tools.map((tool) => (
                <section key={tool.name} className="border border-line-strong p-5">
                  <h3 className="font-mono text-lg text-harpoon">{tool.name}</h3>
                  <p className="mt-3 text-[18px] leading-[1.65] text-muted">{tool.what}</p>
                  <p className="mt-4 font-mono text-[14px] text-muted">{tool.params}</p>
                </section>
              ))}
            </div>
            <div>
              <h3 className="text-xl font-bold">{p.decisionsTitle}</h3>
              <dl className="mt-4 grid gap-3 md:grid-cols-3">
                {p.decisions.map(([k, text]) => (
                  <div key={k} className={`border p-4 ${DECISION_STYLE[k]}`}>
                    <dt className="font-mono text-[16px] font-bold">{k}</dt>
                    <dd className="mt-2 text-[18px] leading-[1.65] text-fg">{text}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div>
              <h3 className="text-xl font-bold">{p.exampleTitle}</h3>
              <div className="mt-4">
                <Code name={p.exampleTitle}>{`${MCP_EXAMPLE[locale].call}\n\n${JSON.stringify(MCP_EXAMPLE[locale].result, null, 2)}`}</Code>
              </div>
              <p className="measure mt-2 text-body text-muted">{p.exampleNote}</p>
            </div>
          </div>
        </Window>

        <Window title={p.guardTitle} hideTitle>
          <div className="space-y-6">
            <H2 icon={ShieldAlert}>{p.guardTitle}</H2>
            <p className="measure text-[18px] leading-[1.65] text-muted">{p.guardLead}</p>
            <dl className="grid gap-3 md:grid-cols-3">
              {p.guardRows.map(([k, text]) => (
                <div key={k} className={`border p-4 ${DECISION_STYLE[k]}`}>
                  <dt className="font-mono text-[16px] font-bold">{k}</dt>
                  <dd className="mt-2 text-[18px] leading-[1.65] text-fg">{text}</dd>
                </div>
              ))}
            </dl>
            <p className="measure text-[18px] leading-[1.65] text-muted">{p.guardNote}</p>
            <Code label={p.guardInstall}>{GUARD_INSTALL}</Code>
            <p className="measure text-body text-muted">
              {p.guardCovers}{" "}
              <a href={GUARD_DOCS} target="_blank" rel="noreferrer" className="text-fg underline decoration-line-strong underline-offset-4 hover:text-harpoon">{p.guardDocs} ↗</a>
            </p>
          </div>
        </Window>

        <Window title={p.setupTitle} hideTitle>
          <div className="space-y-6">
            <H2 icon={Terminal}>{p.setupTitle}</H2>
            <p className="text-[18px] leading-[1.65] text-muted">{p.setupLead} <span className="font-mono break-all text-fg">{ENDPOINT}</span></p>
            <div className="grid gap-6 lg:grid-cols-2">
              <Code label={p.setupClaude}>{SETUP.claude}</Code>
              <Code label={p.setupOther}>{SETUP.other}</Code>
            </div>
            <Code label={p.setupLocal}>{SETUP.local}</Code>
          </div>
        </Window>

        <Window title={p.measureTitle} hideTitle>
          <div className="space-y-6">
            <H2 icon={Gauge}>{p.measureTitle}</H2>
            <p className="measure text-[18px] leading-[1.65] text-muted">{p.measureLead}</p>
            <div className="grid gap-4 md:grid-cols-2">
              {p.measure.map(([what, ours, others]) => (
                <div key={what} className="border border-line-strong bg-panel-2 p-5">
                  <p className="text-[18px] leading-[1.65] text-fg">{what}</p>
                  <p className="mt-4 flex items-baseline gap-4">
                    <span className="font-mono text-[clamp(2rem,4vw,2.8rem)] leading-none font-bold text-harpoon">{ours}</span>
                    <span className="font-mono text-lg text-dim">{others}</span>
                  </p>
                </div>
              ))}
            </div>
            <p className="measure text-body text-muted">
              {p.measureNote}{" "}
              <a href={REPORT} target="_blank" rel="noreferrer" className="text-fg underline decoration-line-strong underline-offset-4 hover:text-harpoon">{p.measureLink} ↗</a>
            </p>
          </div>
        </Window>

        <Window title={p.optionsTitle} hideTitle>
          <div className="space-y-6">
            <H2 icon={Server}>{p.optionsTitle}</H2>
            <p className="measure text-[18px] leading-[1.65] text-muted">{p.optionsLead}</p>
            <div className="grid gap-4 md:grid-cols-3">
              {p.options.map((o) => {
                const cta = "focus-ring mt-6 inline-flex items-center justify-center gap-2 border border-line-strong min-h-11 px-5 py-2.5 font-sans text-[15px] font-semibold hover:border-harpoon hover:text-harpoon";
                return (
                  <section key={o.name} className="flex flex-col border border-line-strong bg-panel-2 p-5">
                    <h3 className="text-lg font-bold">{o.name}</h3>
                    <p className="mt-2 font-mono text-[14px] text-harpoon">{o.tag}</p>
                    <ul className="mt-5 flex-1 space-y-2 text-[18px] leading-[1.65] text-muted">
                      {o.items.map((x) => (
                        <li key={x} className="flex gap-2">
                          <Check className="mt-1 size-4 shrink-0 text-harpoon" aria-hidden />
                          {x}
                        </li>
                      ))}
                    </ul>
                    {o.link === "docs" ? (
                      <a href={DOCS} target="_blank" rel="noreferrer" className={cta}>
                        {o.cta} <ArrowUpRight className="size-4" aria-hidden />
                      </a>
                    ) : (
                      <Link href={`/${locale}/kontakt?topic=${o.link === "more" ? "more_quota" : "mcp_access"}`} className={cta}>
                        {o.cta} <ArrowRight className="size-4" aria-hidden />
                      </Link>
                    )}
                  </section>
                );
              })}
            </div>
            <p className="measure text-body text-muted">{p.optionsNote}</p>
          </div>
        </Window>

        <div className="grid gap-10 lg:grid-cols-2">
          <Window title={p.accessTitle} hideTitle>
            <H2 icon={KeyRound}>{p.accessTitle}</H2>
            <ul className="mt-5 space-y-3 text-[18px] leading-[1.65] text-muted">
              {p.access.map((x) => <li key={x}>{x}</li>)}
            </ul>
            <Link href={`/${locale}/kontakt?topic=mcp_access`} className="mt-6 inline-flex items-center gap-2 text-harpoon hover:underline">
              {p.cta} <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Window>
          <Window title={p.privacyTitle} hideTitle>
            <H2 icon={ShieldCheck}>{p.privacyTitle}</H2>
            <ul className="mt-5 space-y-3 text-[18px] leading-[1.65] text-muted">
              {p.privacy.map((x) => <li key={x}>{x}</li>)}
            </ul>
            <Link href={`/${locale}/datenschutz`} className="mt-6 inline-flex items-center gap-2 text-harpoon hover:underline">
              {p.privacyLink} <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Window>
        </div>
      </main>
      <SiteFooter t={t} locale={locale} />
    </>
  );
}
