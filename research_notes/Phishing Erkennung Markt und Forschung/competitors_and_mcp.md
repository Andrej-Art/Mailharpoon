# Competitive landscape: phishing URL scanning, URL reputation APIs and security MCP servers (as of Dec 2026)

Research date: 2026-12-12. Method: web search (many results are search-engine summaries of vendor pages; direct fetches of urlscan.io and mcpservers.org were blocked by this session's network allowlist, so those details are from search snippets and third-party pages). Pricing data points carry the date of the source where known. Everything below that lacks a source is listed under "Gaps".

## 1. URL scanners and URL reputation APIs: what they offer, how they detect, pricing, API access

### Takeaway
The URL-reputation API market is split into (a) large threat-intel platforms with free but non-commercial tiers and expensive, quote-based commercial tiers (VirusTotal/Google Threat Intelligence, Netcraft, OpenPhish), (b) cheap, metered blocklist lookups (Google Web Risk at $0.50 per 1,000 calls) and (c) sandbox/rendering scanners (urlscan.io, Cloudflare URL Scanner, CheckPhish) that return raw technical artifacts rather than an explained, end-user-readable verdict. None of the sources found positions itself on "explainable risk score in German for non-experts", which is Mailharpoon's main angle.

### Cited Findings

**VirusTotal / Google Threat Intelligence (GTI)**
- Free Public API is limited to 500 requests/day and 4 requests/minute and "must not be used in commercial products or services". — [VirusTotal docs: Public vs Premium API](https://docs.virustotal.com/reference/public-vs-premium-api)
- The Premium API has no fixed rate limits; limits come from the licensed tier, it has an SLA, and pricing is by quote only. — [VirusTotal docs](https://docs.virustotal.com/reference/public-vs-premium-api); [VirusTotal docs: higher quota](https://docs.virustotal.com/docs/higher-quota)
- In October 2025 VirusTotal restructured access into tiers, including a free Community tier. — [VirusTotal blog, 8 Oct 2025](https://blog.virustotal.com/2025/10/simpler-access-for-stronger-virustotal.html)
- A reseller-type summary lists a "VT Lite" tier from about $5,000/year for low-volume API use. I could not verify this on VirusTotal's own pricing page. — [apis.io VirusTotal plans](https://apis.io/plans/virustotal/virustotal-plans-pricing/)
- Vendr reports a median buyer spend of about $20,592/year (range about $10.5k to $266k, based on 12 purchases). — [Vendr marketplace: VirusTotal](https://www.vendr.com/marketplace/virustotal)
- Anecdotal quotes from a Logpoint community user: about €7,200/yr for 1k API calls/day, €18,000/yr for 5k/day and about €28,800/yr for 10k/day. Undated, treat as indicative only. — [Logpoint community](https://community.logpoint.com/use-cases-84/soar-virustotal-api-integration-338)
- Detection approach (from general knowledge of the product and its API docs): it aggregates verdicts from many AV/URL engines plus community data. The result is a multi-engine count, not an explanation aimed at end users.

**urlscan.io** (Germany-based sandbox/rendering scanner; I could not fetch the official page, so the company location is from my background knowledge and not verified here)
- The pricing page lists Free, Automate, Professional and Enterprise tiers ("API Only", "API Threat Hunting"). The search snippet showed no prices. — [urlscan.io pricing](https://urlscan.io/pricing/)
- A Japanese reseller says the older API plans were replaced by a four-tier "urlscan Subscription Plan", and that the Historical URL Scan Archive and URL Submission Feed were discontinued. Secondary source. — [tegakari.net](https://www.tegakari.net/?p=21795)
- A third-party tracker (updated May 2026) lists the free tier as 50 private, 1,000 unlisted and 5,000 public scans per day. Unverified. — [agentdeals.dev](https://agentdeals.dev/vendor/urlscan-io)
- SourceForge lists a "starting price" of $500/month without naming the plan. Unconfirmed. — [SourceForge](https://www.sourceforge.net/software/product/urlscan.io)
- urlscan.io does not appear to publish its own MCP server; all MCP servers found are third-party wrappers (see section 3). — [search results incl. glama.ai, composio.dev, playbooks.com](https://composio.dev/toolkits/urlscanio)

**Google Safe Browsing / Google Web Risk**
- The Safe Browsing API is free but for non-commercial use only. Google points commercial users to Web Risk. — [Google Safe Browsing usage limits](https://developers.google.com/safe-browsing/v4/usage-limits); [Safe Browsing Terms](https://developers.google.com/safe-browsing/terms)
- Safe Browsing terms require hedged warning wording and Google attribution, and say list data should only be treated as unsafe if it was updated within the last 30 minutes. — [Safe Browsing Permitted Use](https://developers.google.com/safe-browsing/reference/Appropriate.Usage)
- Web Risk Lookup API (uris.search): the first 100,000 calls/month are free, then $0.50 per 1,000 calls up to 10M/month; above that, contact sales. The Update API (hashes.search) costs $50 per 1,000 calls. threatLists.computeDiff is free and Submission API pricing is via sales. — [Google Cloud Web Risk pricing](https://cloud.google.com/web-risk/pricing)
- A worked example from Google: 500k Lookup calls cost $200/month. — [Web Risk pricing](https://cloud.google.com/web-risk/pricing)

**Cloudflare (URL Scanner / Radar)**
- The URL Scanner is available in the Cloudflare dashboard Security Center, on Cloudflare Radar (free) and via the API (account-scoped `urlscanner/v2/scan`, needs an account token). Up to 100 URLs can be submitted in one call. — [Cloudflare Radar URL Scanner docs](https://developers.cloudflare.com/radar/investigate/url-scanner/); [Cloudflare blog: Radar URL Scanner early access](https://blog.cloudflare.com/radar-url-scanner-early-access)
- Cloudflare says dashboard customers get higher API limits. The search did not surface the limit numbers. — [Cloudflare blog: building URL scanner](https://blog.cloudflare.com/building-urlscanner/)
- The URL Scanner got improvements in a changelog entry dated 2026-03-26. — [Cloudflare changelog](https://developers.cloudflare.com/changelog/post/2026-03-26-url-scanner-improvements/index.md)
- Radar API data is licensed CC BY-NC 4.0, i.e. non-commercial. — [Cloudflare Radar docs](https://developers.cloudflare.com/radar/)

**Bolster / CheckPhish**
- A free CheckPhish API key gives 25 free scans/day. All API requests are limited to 20 requests/minute. — [Bolster KB: CheckPhish APIs](https://bolster.ai/kbarticles/scan-apis-for-checkphish-users)
- Premium Scan is capped at 20 scans/day per brand and falls back to normal scans after that. — [Bolster KB: phishing & fraudulent site detection APIs](https://bolster.ai/kbarticles/phishing-and-fraudulent-site-detection-apis)
- The free plan covers typosquat monitoring. Other sources and takedowns require a trial or custom/enterprise pricing. — [Bolster KB: CheckPhish domain monitoring](https://bolster.ai/kbarticles/using-checkphish-domain-monitoring); [G2 CheckPhish pricing](https://www.g2.com/products/checkphish/pricing)

**IPQualityScore (IPQS)**
- It offers a Malicious URL Scanner API with risk scoring, plus a free web tool and a free tier/trial. — [IPQS Malicious URL Scanner API docs](https://www.ipqualityscore.com/documentation/malicious-url-scanner-api/overview); [IPQS plans](https://www.ipqualityscore.com/plans)
- Pricing is unclear and the sources conflict. TrustRadius lists no plans in one place and $499/month in another; SoftwareAdvice says "pricing on request". A third-party FinOps profile says it is subscription-based and metered in URL lookups per month. — [TrustRadius](https://www.trustradius.com/products/ipqualityscore-llc/pricing); [SoftwareAdvice](https://www.softwareadvice.com/identity-verification/ipqualityscore-profile/); [apis.io FinOps](https://apis.io/finops/ipqualityscore/ipqualityscore-finops/)

**OpenPhish (commercial)**
- Feeds are sold on an annual flat fee in three paid tiers (Premium, Premium Plus, Platinum) plus custom datasets. Prices are not published, and buyers must request them from a company email. There is a free Premium Gov feed for law enforcement and an academic program. — [OpenPhish KB](https://openphish.com/kb.html); [OpenPhish feeds](https://openphish.com/phishing_feeds.html)

**Netcraft**
- Phishing/threat feeds are licensed via sales with no public pricing. Netcraft's feed is used to protect Microsoft customers. — [Netcraft threat feeds](https://www.netcraft.com/solutions/by-service/cyber-threat-feeds/); [Netcraft blog: feed for Microsoft](https://www.netcraft.com/blog/netcraft_phishing_feed_to_protect_microsoft_customers)
- A forum repost says Netcraft launched a free real-time API for infrastructure providers covering attacks it takes down. I could not confirm this on netcraft.com. — [FreeBSD forums repost](https://forums.freebsd.org/threads/netcraft-launches-new-real-time-threat-api-to-improve-and-accelerate-collaboration-with-infrastructure-providers.97178/latest)

**Consumer AI scam checkers (accept screenshots, texts, links; closest to Mailharpoon's B2C UX)**
- Bitdefender Scamio is a free AI scam-detection chatbot on WhatsApp, Facebook Messenger, Discord and the web. Scamio Pro (in the paid Scam Protection Pro tier) checks QR codes, text, email and links. — [Bitdefender Scam Protection](https://www.bitdefender.com/en-no/consumer/scam-protection); [Malwarebytes "best scam detection tools 2026"](https://www.malwarebytes.com/solutions/best-scam-detection-tools)
- Norton Genie is free with on-demand AI analysis, and Norton has extended it into automated scam detection within its suite. — [Tom's Guide comparison](https://www.tomsguide.com/computing/online-security/i-tried-3-ai-powered-scam-detectors-to-help-keep-me-safe-online-and-theres-a-clear-winner)
- Trend Micro ScamCheck analyses images/screenshots, text/email, URLs and phone numbers, with country-specific pricing. — [Trend Micro ScamCheck](https://www.trendmicro.com/en_hk/forHome/products/trend-micro-scam-check.html)
- Malwarebytes Scam Guard's free tier accepts screenshots, links, phone numbers and emails. — [Malwarebytes](https://www.malwarebytes.com/solutions/best-scam-detection-tools)
- Caveat: these sources are vendor marketing plus one Tom's Guide test. I found no independent 2026 accuracy benchmark.

**German/DACH public and consumer resources**
- Verbraucherzentrale "Phishing-Radar" is a list of current phishing warnings (e.g. Postbank, ELSTER, WhatsApp), not an interactive link checker. Users can forward suspicious mail to phishing@verbraucherzentrale.nrw for evaluation. — [Verbraucherzentrale Phishing-Radar](https://www.verbraucherzentrale.de/phishing-radar); [VZ: Merkmale von Phishing-Mails](https://www.verbraucherzentrale.de/wissen/digitale-welt/phishingradar/phishingmails-woran-sie-sie-erkennen-und-worauf-sie-achten-muessen-6073)
- For link checking, the Verbraucherzentrale recommends "TORPEDO", a free tool from the SECUSO research group at KIT (Karlsruhe), which warns about suspicious links. — [Verbraucherzentrale](https://www.verbraucherzentrale.de/wissen/digitale-welt/phishingradar/phishingmails-woran-sie-sie-erkennen-und-worauf-sie-achten-muessen-6073)

### Inferences
- Commercial use of the "free" big-name feeds is restricted. VirusTotal Public API, Google Safe Browsing and Cloudflare Radar data (CC BY-NC) are all non-commercial. A paid Mailharpoon API that embeds these signals needs licensed equivalents (e.g. Web Risk at $0.50/1k), which affects unit economics and should be checked by legal.
- Price anchors for a Mailharpoon API: Web Risk's $0.50 per 1,000 lookups sets the floor for blocklist-only checks. VirusTotal's paid tiers start at roughly €5–7k/year and IPQS's reported ~$499/month mark the "SMB-pro" band. Live rendering and explanation justify a premium over pure blocklist lookups.
- Consumer AI scam checkers (Scamio, Genie, ScamCheck, Scam Guard) already cover "paste text/screenshot and get a verdict" for free. Mailharpoon's B2C differentiation therefore rests on transparency (layer-by-layer explanation), German-first UX and privacy, not on the input modality itself.
- In Germany the public bodies (Verbraucherzentrale, KIT TORPEDO) offer warnings and education, not an explained live URL risk score. That is a credible gap and a potential partnership channel (e.g. linking from awareness content).

### Gaps
- Not researched due to tool-call limits: Microsoft Defender SmartScreen (no public API), Sucuri SiteCheck, PhishTank (status of new registrations/API), PhishFort, Zvelo, Webroot BrightCloud, Cisco Umbrella/Talos, Palo Alto Advanced URL Filtering, Kaspersky, F-Secure, Avira, G DATA, BSI. No sourced pricing or feature facts are included for them.
- urlscan.io: official prices and quotas could not be read (urlscan.io was blocked by the session's network allowlist). Check urlscan.io/pricing directly.
- Cloudflare URL Scanner API quotas and pricing for paid plans were not found.
- No independent accuracy benchmarks (2025–2026) comparing these URL scanners were found.

## 2. Email-security and AI-native phishing protection vendors with URL analysis (incl. DACH)

### Takeaway
Email security is consolidating fast. Proofpoint bought the German vendor Hornetsecurity (closed Dec 2025, reported $1.8B), Varonis bought SlashNext (Sept 2025, up to $150M), and AI-native players Abnormal (~$5.1B valuation) and Sublime ($150M Series C, Oct 2025) are heavily funded. These sell per-seat, sales-led platforms protecting the mailbox. None sells a lightweight, explainable, per-check URL/message API for SMBs or AI agents, and the DACH market loses an independent German champion with Hornetsecurity now part of Proofpoint.

### Cited Findings
- **Proofpoint + Hornetsecurity:** the acquisition was announced May 2025 and completed 8 Dec 2025. SecurityWeek reported a $1.8B price and nearly $200M ARR for Hornetsecurity, which serves 12,000+ channel partners/MSPs. — [Proofpoint press release (completion)](https://www.proofpoint.com/us/newsroom/press-releases/proofpoint-completes-acquisition-hornetsecurity); [Proofpoint press release (agreement)](https://www.proofpoint.com/us/newsroom/press-releases/proofpoint-signs-definitive-agreement-acquire-hornetsecurity); [heise](https://heise.de/-10385327); [SecurityWeek Hornetsecurity topic](https://www.securityweek.com/topics/hornetsecurity/)
- **Varonis + SlashNext:** announced 2 Sept 2025, valued at up to $150M including retention awards. SlashNext ("AI-native email security", claims best detection of advanced phishing) is being folded into Varonis' Managed Data Detection & Response. — [Varonis blog](https://www.varonis.com/blog/varonis-to-acquire-slash-next-email-security); [SecurityWeek](https://www.securityweek.com/varonis-acquires-email-security-firm-slashnext/); [Bloomberg](https://www.bloomberg.com/news/articles/2025-09-02/varonis-to-buy-email-security-firm-slashnext-for-150-million)
- **Abnormal (Abnormal AI):** $250M Series D at a $5.1B valuation (Aug 2024). Sacra reports $200M+ ARR. — [Business Wire](https://www.businesswire.com/news/home/20240806031539/en/AI-Native-Human-Behavior-Security-Leader-Abnormal-Security-Announces-250-Million-Series-D-Financing-at-5.1-Billion-Valuation); [SecurityWeek](https://www.securityweek.com/abnormal-security-raises-250-million-at-5-1-billion-valuation/)
- **Sublime Security:** $150M Series C (Oct 2025, led by Georgian), total raised >$240M. Sacra estimates a ~$926M post-money valuation. — [SecurityWeek](https://www.securityweek.com/sublime-security-raises-150-million-for-email-security-platform/); [Help Net Security](https://www.helpnetsecurity.com/2025/10/28/sublime-security-150m-funding/); [Sacra](https://sacra.com/research/sublime-security)
- Sublime's AI agents include an Autonomous Security Analyst (triages user-reported mail) and the Autonomous Detection Engineer "ADÉ" (Sept 2025), which turns attack telemetry into "transparent and auditable" detections. It works on Microsoft 365, Google Workspace or IMAP. — [Help Net Security](https://www.helpnetsecurity.com/2025/09/12/sublime-security-autonomous-detection-engineer-ade/); [Sublime blog](https://sublime.security/blog/sublimes-ai-agents-are-just-the-tip-of-the-platform/)
- **IRONSCALES:** Sacra says it has 17,000+ customers. No funding data was found. — [Sacra (via search summary)](https://sacra.com/c/sublime-security/)
- **Material Security** built an MCP server with four tools (list_issues, get_issue, patch_issue, get_message) so agents can query and triage email security issues. — [Material Security: why we built an MCP server](https://material.security/resources/why-we-built-an-mcp-server)
- **NoSpamProxy (Net at Work, Paderborn):** offers URL Safeguard (link rewriting, click-time checks), Protection ATP, the "32Guards" reputation analysis (can score whole URL-shortener services such as is.gd) and "AI-based analysis methods". — [NoSpamProxy Protection ATP](https://www.nospamproxy.de/en/product/protection-atp/); [NoSpamProxy: link wrapping as attack vector](https://www.nospamproxy.de/en/link-wrapping-as-an-attack-vector/); [NoSpamProxy: 32Guards vs short URLs](https://www.nospamproxy.de/en/32guards-offers-protection-against-dangerous-short-urls/)
- **Retarus (Munich):** offers a free phishing filter based on two external databases, static and dynamic analysis, and "Patient Zero Detection" for post-delivery warnings about already-delivered phishing. — [Retarus email security](https://www.retarus.com/uk/tag/email-security)
- European email-security lists group SEPPmail and xorlab as Swiss providers (EU adequacy decision). — [europeanpurpose.com](https://europeanpurpose.com/de/kategorie/europaeische-e-mail-sicherheit-anti-phishing-software)
- Analyst coverage: KuppingerCole published a 2025 Leadership Compass for Email Security (distributed by Cisco and Sophos). — [KuppingerCole LC 2025 via Cisco](https://www.cisco.com/c/dam/en/us/products/collateral/security/secure-email/2025-kuppingercole-leadership-compass-for-email-security.pdf)

### Inferences
- Large email-security platforms are gateway or API-integrated mailbox products bought per seat by IT/security teams. Mailharpoon should not compete head-on but position as (a) a complementary "second opinion / user-reported phish triage" service with explanations, (b) an API/MCP for SOCs, MSPs and AI agents, and (c) a tool for SMBs too small for Proofpoint/Abnormal.
- With Hornetsecurity now under US-owned Proofpoint, "German-made, EU-hosted, GDPR-native" becomes more of a differentiator in DACH (procurement teams increasingly ask about digital sovereignty). Remaining German competitors are NoSpamProxy and Retarus, which are gateway products rather than explainable checkers.
- Sublime's "transparent and auditable" detections and its explicit AI agents show that explainability is becoming a selling point at the high end. Mailharpoon can bring it to the low end and to non-experts.
- Material's MCP server shows that email-security vendors are starting to expose MCP interfaces, but for their own console data (issues/messages), not as a public URL-verdict service.

### Gaps
- Not researched in detail due to tool-call limits: Check Point Harmony Email (Avanan), Mimecast, Perception Point (I could not confirm any 2025 acquisition), Darktrace/Email, Tessian (now part of Proofpoint), G DATA, SEPPmail link analysis. Per-seat pricing for any of these vendors was not collected.
- IRONSCALES funding/valuation and recent (2026) funding events for Abnormal were not found.
- No Gartner Magic Quadrant / Forrester Wave 2025–2026 details for email security were accessed.

## 3. Existing MCP servers for security, threat intel and URL/phishing checks

### Takeaway
MCP coverage of threat intel exists through official servers from Google (GTI, backed by VirusTotal), VirusTotal itself and Cloudflare (Radar URL scanning via the unified Cloudflare MCP server), plus a long tail of hobby or small-vendor phishing-check MCPs (urlDNA, PreClick, PhishClean, scamgate, PhishTank and Web-Risk wrappers, phishunt). Most official servers expose raw threat-intel data for analysts. The small phishing-check servers mostly do heuristics or wrap a single blocklist. No server found combines live rendering, multi-layer scoring and natural-language (German) explanations, and none is a German/EU-hosted commercial offering.

### Cited Findings
- **Google Threat Intelligence MCP** (part of Google's open-source `mcp-security` collection, which also covers SecOps/SOAR/SCC): provides IoC, malware and threat-actor intelligence and tools to search campaigns, actors, malware families and vulnerabilities. It runs via `uvx gti_mcp` and needs a VirusTotal API key (`VT_APIKEY`). — [Google mcp-security: GTI MCP](https://google.github.io/mcp-security/servers/gti_mcp.html); [Usage guide](https://google.github.io/mcp-security/usage_guide.html); [PyPI gti-mcp](https://pypi.org/project/gti-mcp/)
- **VirusTotal's own MCP server** is published on PyPI (`vt-mcp`) with MCP Registry identity `io.github.VirusTotal/virustotal-mcp`. — [PyPI vt-mcp](https://pypi.org/project/vt-mcp)
- **Community VirusTotal MCP servers** exist, e.g. one with 11 tools for files/URLs/IPs/domains, and BurtTheCoder's npm/Smithery package. — [glama.ai VirusTotal MCP](https://glama.ai/mcp/servers/h2kihewkl3); [augmentcode mcp-virustotal](https://www.augmentcode.com/mcp/mcp-virustotal)
- Inference from the above: because the VirusTotal Public API is non-commercial (section 1), these MCP servers are only usable commercially with a paid VT/GTI licence. — [VirusTotal docs](https://docs.virustotal.com/reference/public-vs-premium-api)
- **Cloudflare:** the Radar MCP server (`radar.mcp.cloudflare.com/mcp`) offered traffic insights and URL scans. Cloudflare's repo says it is deprecated in favour of the unified Cloudflare MCP server (`mcp.cloudflare.com/mcp`), with OAuth auth, usable from Claude, Windsurf, the AI Playground and others. Cloudflare launched 13 MCP servers in 2025. — [Cloudflare docs: MCP servers for Cloudflare](https://developers.cloudflare.com/agents/model-context-protocol/mcp-servers-for-cloudflare); [Cloudflare blog: thirteen new MCP servers](https://blog.cloudflare.com/th-th/thirteen-new-mcp-servers-from-cloudflare); [InfoQ, June 2025](https://www.infoq.com/news/2025/06/cloudflare-ai-new-mcp-servers/); [Cequence gateway docs: Cloudflare Radar](https://docs.aigateway.cequence.ai/docs/remote-mcp-servers/cloudflare-radar)
- **urlscan.io MCP:** no official server found. Third-party options include a Glama-listed MIT-licensed Python server with 15 tools, a Docker image (`hackerdogs/scan-url-mcp`) and hosted gateways (Pipeworx, Composio, Boomi). — [glama.ai](https://glama.ai/mcp/servers/m5kpzhdgt8); [Docker Hub](https://hub.docker.com/r/hackerdogs/scan-url-mcp); [Composio](https://composio.dev/toolkits/urlscanio); [Boomi](https://help.boomi.com/docs/Atomsphere/Connect/MCPConnectors/urlscanio); [claudemarketplaces Pipeworx](https://claudemarketplaces.com/mcp/io.github.pipeworx-io/urlscan-io)
- **urlDNA MCP** (github.com/urldna/mcp, Apache-2.0, Python, hosted at mcp.urldna.io): includes a lightweight `fast_check` tool for phishing detection. — [mcpservers.org urlDNA](https://mcpservers.org/servers/urldna/mcp); [awesome.ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Furldna%2Fmcp)
- **PreClick (cybrlab-ai):** a URL security scanner and MCP server that lets agents analyse URLs for phishing and malware before navigation. It is also listed on Smithery as `urlcheck-mcp`. The detail page could not be fetched (network allowlist), so pricing and method are unknown. — [mcpservers.org PreClick](https://mcpservers.org/servers/cybrlab-ai/preclick-mcp); [Smithery urlcheck-mcp](https://smithery.ai/server/cybrlab-ai/urlcheck-mcp)
- **PhishClean MCP** (npm `phishclean-mcp`): heuristic checks (domain spoofing, suspicious TLDs) for Claude Desktop, Claude Code and Cursor. — [mcp.so PhishClean](https://mcp.so/servers/phishclean-mcp); [DEV.to](https://dev.to/chidambaram_07/phishclean-now-has-an-mcp-server-2h9h)
- **scamgate:** a self-hosted MCP with a `check_url` tool returning an allow/ask/deny verdict plus risk score, with no network calls during the check (purely local heuristics). — [glama.ai scamgate](https://glama.ai/mcp/servers/odaiameera/scamgate)
- **PhishTank MCP** (`check_url` against the PhishTank DB) and **url-safety-validator-mcp** (a hosted `check_url` wrapper around Google Web Risk). — [glama.ai PhishTank MCP](https://glama.ai/mcp/servers/qnb6rqycko); [socket.dev url-safety-validator-mcp](https://socket.dev/npm/package/url-safety-validator-mcp)
- **phishunt.io** has a page dedicated to AI agents ("phishunt for AI agents") and a public API, and positions itself against OpenPhish. — [phishunt agents](https://phishunt.io/agents/); [phishunt API](https://phishunt.io/api/); [phishunt vs OpenPhish](https://phishunt.io/vs/openphish/)
- **contrastapi** on Glama exposes a `phishing_check` tool. — [glama.ai contrastapi phishing_check](https://glama.ai/mcp/servers/UPinar/contrastapi/tools/phishing_check)
- **email-guard-mcp** (npm, community) checks inbound mail for prompt injection and spoofing before an agent acts on it, with about 320 weekly downloads. — [socket.dev email-guard-mcp](https://socket.dev/npm/package/email-guard-mcp)
- Directory caveat: listings on MCP directories are not certifications or "official" badges. — [claudemarketplaces.com listing](https://claudemarketplaces.com/mcp/io.usefulapi/urlscan)

### Inferences
- The "phishing check for AI agents" niche is crowded with small, low-trust projects but lacks a credible commercial offering with an SLA, a privacy commitment and explanations. Mailharpoon could be the first serious, EU-hosted, explainable phishing-verdict MCP. A useful positioning is "pre-click/pre-action guard for agents" (cf. PreClick, email-guard-mcp), where agentic browsing and email-handling agents ask "is this URL/message safe to act on?" before acting.
- Official big-vendor MCPs (GTI/VirusTotal, Cloudflare) target SOC analysts and require the vendor's licence and account. Mailharpoon's MCP should return compact, structured verdicts (score, top reasons, recommended action, language parameter de/en) that an LLM can relay to an end user directly, which is a different job from raw IoC lookups.
- Listing in the official MCP Registry (namespace like `io.github.<org>/...` as VirusTotal does), Smithery, Glama and mcp.so is cheap distribution. The competition found there is mostly hobby-grade.

### Gaps
- Shodan MCP, Google SecOps MCP details and the official MCP registry's full list of security servers were not researched.
- Pricing, usage and quality (tests, maintenance, stars) of PreClick, urlDNA MCP, PhishClean and scamgate were not verified.
- I found no source quantifying demand or usage of security MCP servers (downloads etc.), apart from email-guard-mcp at about 320 downloads/week.

## 4. GetApp/Capterra "AI Cybersecurity Software" and related categories

### Takeaway
GetApp's cybersecurity category with the AI/ML filter lists about 190 products and is dominated by sponsored listings. Phishing-relevant entries are mostly email-security platforms (PowerDMARC, FactorX.ai, PhishTitan, Bolster) and phishing-simulation/awareness tools (CanIPhish from €/$0.45 per user/month). Listing Mailharpoon there is feasible, but the category is a paid-placement marketplace.

### Cited Findings
- The GetApp cybersecurity + "AI/Machine Learning" filter shows about 190–193 products (count varies across snapshots). — [GetApp cybersecurity AI/ML](https://www.getapp.com/security-software/cybersecurity/f/ai-machine-learning/)
- Email security AI/ML listings include PowerDMARC (cloud email security against spam, spoofing and phishing) and FactorX.ai ("AI-native email security platform" for Microsoft 365/Gmail with behavioural AI against phishing, BEC and ransomware). — [GetApp email security AI/ML](https://www.getapp.com/security-software/email-security/f/ai-machine-learning/)
- PhishTitan is listed with AI-driven, multi-layer phishing detection. — [GetApp PhishTitan](https://www.getapp.com/security-software/a/phishtitan/)
- CanIPhish ("AI-first phishing simulation and security awareness training") is listed from 0.45 per user/month. — [GetApp CanIPhish](https://www.getapp.com/security-software/a/caniphish/)
- Bolster has a GetApp profile. — [GetApp Bolster](https://www.getapp.com/security-software/a/bolster/)
- GetApp also has "phishing protection" (email security) and "security awareness training" categories. — [GetApp phishing protection](https://www.getapp.com/security-software/email-security/f/phishing-protection/); [GetApp security awareness training](https://getapp.com/all-software/security-awareness-training/)
- GetApp discloses that vendors pay for sponsored profiles, so rankings are partly paid placement. — [GetApp (disclosure on category pages)](https://www.getapp.com/security-software/cybersecurity/f/ai-machine-learning/)

### Inferences
- Mailharpoon fits best in GetApp/Capterra "Phishing protection" and "Security awareness training" (explanations as micro-training) rather than generic "AI cybersecurity".
- Awareness-training vendors (KnowBe4, SoSafe and CanIPhish; KnowBe4/SoSafe not researched here) are a natural adjacency. Mailharpoon's explanations could serve as just-in-time training, a "report & explain" button that complements simulation platforms.

### Gaps
- The full product list of the GetApp "AI Cybersecurity Software" category page (getapp.com/security-software/cybersecurity/) was not fetched. Only the AI/ML filter pages surfaced in search. Capterra and G2 category contents were not reviewed.
- German awareness-training vendors (e.g. SoSafe, Cologne) were not researched.

## 5. Pricing models and the gaps Mailharpoon could fill

### Takeaway
Pricing in the market falls into four models: free consumer chatbots (Scamio, Genie, Scam Guard), freemium API with low daily quotas (CheckPhish 25/day, VT 500/day non-commercial, urlscan free tier), metered pay-per-call (Web Risk $0.50/1k) and quote-based annual enterprise licences (VT/GTI ~$5k–$20k+ median, OpenPhish, Netcraft, Bolster, email-security per-seat). The clearest openings for Mailharpoon are explainability in German, EU hosting/GDPR, a transparent self-serve mid-tier price for commercial API/MCP use, and an agent-ready MCP verdict service.

### Cited Findings (pricing summary, dates as available)
| Product | Free tier | Paid model | Source/date |
|---|---|---|---|
| VirusTotal / GTI | 500 req/day, 4/min, non-commercial | Quote; "VT Lite" reportedly from ~$5k/yr; Vendr median ~$20.6k/yr | [VT docs](https://docs.virustotal.com/reference/public-vs-premium-api); [apis.io](https://apis.io/plans/virustotal/virustotal-plans-pricing/); [Vendr](https://www.vendr.com/marketplace/virustotal); tiers changed Oct 2025 [VT blog](https://blog.virustotal.com/2025/10/simpler-access-for-stronger-virustotal.html) |
| Google Web Risk | 100k lookups/month | $0.50 per 1k lookups (to 10M), Update API $50/1k | [Google Cloud](https://cloud.google.com/web-risk/pricing) (current page, accessed Dec 2026) |
| Google Safe Browsing | Free | Non-commercial only | [Google](https://developers.google.com/safe-browsing/v4/usage-limits) |
| urlscan.io | ~50 private/1k unlisted/5k public scans per day (unverified, May 2026) | Tiered subscription; Enterprise custom; "$500/mo" unconfirmed | [agentdeals.dev](https://agentdeals.dev/vendor/urlscan-io); [SourceForge](https://www.sourceforge.net/software/product/urlscan.io) |
| Cloudflare URL Scanner | Free on Radar; API with account | Higher limits for dashboard customers; Radar data CC BY-NC | [Cloudflare docs](https://developers.cloudflare.com/radar/investigate/url-scanner/) |
| CheckPhish (Bolster) | 25 scans/day, 20 req/min | Custom enterprise | [Bolster KB](https://bolster.ai/kbarticles/scan-apis-for-checkphish-users) |
| IPQS URL Scanner | Free tool/trial | Subscription by lookups; ~$499/mo reported (unclear tier) | [TrustRadius](https://www.trustradius.com/compare-products/ipqualityscore-llc) |
| OpenPhish | Free community feed (per directories) | Annual flat fee, 3 tiers, prices on request | [OpenPhish KB](https://openphish.com/kb.html) |
| Netcraft feeds | Free takedown API for providers (unconfirmed) | Sales-led | [Netcraft](https://www.netcraft.com/solutions/by-service/cyber-threat-feeds/) |
| Bitdefender Scamio | Free chatbot | Scamio Pro in paid Scam Protection Pro | [Bitdefender](https://www.bitdefender.com/en-no/consumer/scam-protection) |
| Norton Genie | Free | Part of Norton suite | [Tom's Guide](https://www.tomsguide.com/computing/online-security/i-tried-3-ai-powered-scam-detectors-to-help-keep-me-safe-online-and-theres-a-clear-winner) |
| Trend Micro ScamCheck | Partly free | Country-specific pricing | [Trend Micro](https://www.trendmicro.com/en_hk/forHome/products/trend-micro-scam-check.html) |
| CanIPhish (awareness) | — | from 0.45/user/month | [GetApp](https://www.getapp.com/security-software/a/caniphish/) |

### Inferences (gap analysis for Mailharpoon)
- **Explainability:** API products return engine counts, blocklist hits or raw rendering artifacts (VT, Web Risk, urlscan, Cloudflare). Consumer chatbots give short verdicts. Only Sublime markets "transparent and auditable" detections, and only for enterprise mail ([Help Net Security](https://www.helpnetsecurity.com/2025/09/12/sublime-security-autonomous-detection-engineer-ade/)). A layer-by-layer explanation with a 0–100 score is a real differentiator, especially for non-expert employees and helpdesks.
- **German language and DACH focus:** none of the international scanners or the MCP servers found advertise German-language explanations. DACH public offerings (Verbraucherzentrale Phishing-Radar, KIT TORPEDO) are warning lists or link-preview tools, not live multi-layer analysis.
- **Privacy/GDPR/EU hosting:** the big APIs are US-owned (Google, Cloudflare, Bolster, IPQS), and Hornetsecurity is now under Proofpoint. With VirusTotal's public tier, submitted URLs/files are visible to the community and subscribers (well known, but not verified in this research). An EU-hosted, no-retention or opt-in-sharing mode is a sellable feature for German companies, works councils (Betriebsrat) and DPOs.
- **Commercial licensing gap:** free tiers of VT, Safe Browsing and Radar data are non-commercial. A transparent, self-serve commercial price (e.g. a monthly plan with included scans) fills the gap between "free but forbidden for business" and "$5k+/yr quote".
- **Message + screenshot checks:** consumer tools have these (Scamio, ScamCheck, Scam Guard), while B2B APIs mostly accept only URLs or domains. Offering message/screenshot analysis via API and MCP is a B2B gap.
- **MCP:** official threat-intel MCPs need vendor licences and return analyst data. Phishing-check MCPs are hobby-grade. A production MCP with SLA, EU hosting and explanation output would currently be rare (based on registries searched: Glama, mcp.so, Smithery, mcpservers.org).
- **Risks:** large vendors could add explanations and MCP quickly (Cloudflare and Google already ship MCP; Sublime already pushes transparency). Mailharpoon's moat must come from DACH focus, privacy, UX and price transparency rather than from data scale. Mailharpoon may also need licensed feeds (Web Risk, OpenPhish, etc.) as one of its layers, which affects margins.

### Gaps
- Exact current (Dec 2026) list prices for urlscan.io, IPQS, Bolster, OpenPhish, Netcraft and per-seat pricing for email-security vendors were not obtainable from public sources in this session.
- No data was found on what German SMBs currently pay for phishing-link checking, or on willingness to pay.
- No source confirmed whether any consumer scam checker (Scamio, Genie, ScamCheck) offers a public B2B API or MCP.
