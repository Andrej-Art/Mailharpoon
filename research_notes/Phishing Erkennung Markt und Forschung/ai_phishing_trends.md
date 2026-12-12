# KI-Phishing (AI-powered phishing): offense, defense, data and positioning, as of Dec 2026

Research date: 2026-12-12. Scope: 2023–2026, with DACH/EU emphasis. Vendor statistics are flagged **[VENDOR]**. Where secondary sources disagree, both versions are given.

Note on access: the two reference pages (seppmail.com, stellarcyber.ai) could not be fetched directly because both hosts are blocked by this session's network settings. Their content below comes from search-engine summaries. Treat it as approximate and re-check it manually.

---

## 1. What do the two reference pages (SEPPmail KI-Phishing, Stellar Cyber AI-powered phishing) say?

### Takeaway
Both pages are vendor-education ("explainer") SEO pages. Stellar Cyber's page defines AI phishing, explains how LLMs scale and personalise lures, recommends behaviour-based/cross-channel detection, and funnels readers to its Open XDR platform. I could not retrieve SEPPmail's page content. The only SEPPmail AI-phishing messaging found is its German MD calling for "KI-resiliente E-Mail-Sicherheit".

### Cited Findings
- Stellar Cyber page title (DE): "Was ist KI-gestütztes Phishing und wie erhöhen LLMs das Phishing-Risiko?". It exists in about 18 languages, which marks it as an SEO/learn hub asset — [Stellar Cyber DE](https://stellarcyber.ai/de/learn/what-is-ai-powered-phishing/); [EN](https://stellarcyber.ai/learn/what-is-ai-powered-phishing/)
- The page defines AI-powered phishing as "a cyberattack method where generative AI tools are used to craft hyper-realistic and personalized phishing emails" — [Stellar Cyber EN](https://stellarcyber.ai/learn/what-is-ai-powered-phishing/) (via search summary)
- Core claim: "With LLMs now able to produce masses of phishing messages in mere minutes, alongside inferring avenues of customization for each victim, attackers' toolkits have never been so well-stocked." — [Stellar Cyber EN](https://stellarcyber.ai/learn/what-is-ai-powered-phishing/)
- The Italian version's subheading suggests a section on "click rates are driven by two levers" (likely personalisation and volume/automation) — [Stellar Cyber IT](https://stellarcyber.ai/it/learn/what-is-ai-powered-phishing/)
- Recommended defenses: "Behavior-based analytics, cross-channel correlation, and user activity monitoring" — [Stellar Cyber EN](https://stellarcyber.ai/learn/what-is-ai-powered-phishing/)
- Product pitch: the page says Stellar Cyber detects these attacks "by correlating phishing indicators across email, endpoint, and network layers within its Open XDR platform" and offers "integrated network and endpoint defenses that keep attackers out, even if they worm their way past an employee". It was first published in June 2024 and last modified in February 2026 — [Stellar Cyber EN](https://stellarcyber.ai/learn/what-is-ai-powered-phishing/)
- SEPPmail: the only AI-phishing messaging found was Günter Esch (MD, SEPPmail Deutschland GmbH) in an it-daily.net piece on a coming "E-Mail-Krise 2026". He urges companies to invest in "KI-resiliente E-Mail-Sicherheit" — [it-daily.net](https://www.it-daily.net/it-sicherheit/cloud-security/droht-2026-die-e-mail-krise/?page=37)
- Competing German-language "KI-Phishing" explainers that rank for the topic include PowerDMARC ("Was ist KI-Phishing?"), Mimecast ("Der Einsatz von KI in Phishing-E-Mails"), Proofpoint ("KI-gestützte E-Mail-Sicherheit: Fähigkeiten, Grenzen…"), KnowBe4 DE blog, web.de blog ("Achtung! KI-Phishing") and t3n. This shows the DE SERP is crowded with vendor content — [PowerDMARC](https://powerdmarc.com/de/ai-phishing/); [Mimecast DE](https://www.mimecast.com/de/threat-intelligence-hub/ai-generated-messages/); [Proofpoint DE](https://www.proofpoint.com/de/threat-reference/ai-email-security); [web.de](https://web.de/blog/posts/phishing-mittels-ki/685/); [t3n](https://t3n.de/news/ki-generierte-phishing-mails-schuetzen-1707881/)

### Inferences
- Stellar Cyber's page follows the usual template: definition, why LLMs raise risk, attack types, detection approaches, then a product CTA. It is enterprise/SOC-oriented (XDR). SEPPmail sells secure email gateways and encryption (Swiss/DACH), so its KI-Phishing page most likely pitches its gateway or filter. That could not be verified.
- Neither page appears to target end users or SMBs with a hands-on tool ("check this link/message now"). A consumer/SMB scanner like Mailharpoon can occupy that slot: an interactive "Ist diese Nachricht KI-Phishing?" checker plus up-to-date DACH-specific data, which the enterprise pages lack.

### Gaps
- The full text, headings, statistics and CTAs of https://www.seppmail.com/de/ki-phishing/ could not be retrieved because the host is blocked in this session. Someone needs to read it manually.
- The German Stellar Cyber page was not read in full, so its exact heading structure and statistics are unverified.

---

## 2. Studies on the effectiveness of LLM-generated phishing

### Takeaway
The evidence shifted between 2023 and 2025. In 2023, human experts still slightly beat AI (IBM: 14% vs 11% clicks). By late 2024, fully automated AI spear phishing matched human experts (Heiding/Schneier et al.: 54% vs 54%, against a 12% control). By March 2025, Hoxhunt's AI agent beat its human red team by 24%. This last result comes from vendor-internal, unreplicated tests. AI's main advantage is cost and scale: roughly 30x cheaper, and minutes instead of hours.

### Cited Findings
- **Heiding, Lermen, Kao, Schneier, Vishwanath (arXiv 2412.00586, Nov/Dec 2024):** 101 participants in four groups. Click-through rates were 12% for the control (generic phishing), 54% for human-expert emails, 54% for fully AI-automated emails and 56% for AI with a human in the loop. The AI performed "on par with human experts and 350% better than the control group" — [arXiv 2412.00586](https://arxiv.org/abs/2412.00586); [Malwarebytes DE summary, Jan 2025](https://www.malwarebytes.com/de/blog/news/2025/01/ai-supported-spear-phishing-fools-more-than-50-of-targets)
  - Human experts cost about 30x more than the AI-automated pipeline — [Malwarebytes, Jan 2025](https://www.malwarebytes.com/blog/news/2025/01/ai-supported-spear-phishing-fools-more-than-50-of-targets)
  - Defensive result in the same paper: Claude 3.5 Sonnet detected the phishing intent at 100% in initial tests and 97.25% on a larger dataset, with no false positives — [arXiv 2412.00586](https://arxiv.org/html/2412.00586v1) (later version; via search summary)
  - The later paper version is hosted on Schneier's site, "Evaluating Large Language Models' Ability to Automate…", dated Feb 2026 — [schneier.com PDF](https://www.schneier.com/wp-content/uploads/2026/02/Evaluating-Large-Language-Models-Ability-to-Automate.pdf)
  - Caution: some secondary sources (e.g. a Morgan Lewis summary of CrowdStrike's 2025 report) present "54% vs 12%" as "LLM vs human-written" phishing. In fact the 12% is a generic-phishing control, not human-expert email. ASIS attributes it to "a 2024 study", which is Heiding et al. — [ASIS](https://www.asisonline.org/security-management-magazine/latest-news/today-in-security/2025/march/vishing/); [Morgan Lewis](https://www.morganlewis.com/ja/blogs/sourcingatmorganlewis/2025/08/key-takeaways-from-the-crowdstrike-global-threat-report-2025)
- **IBM X-Force Red (Oct 2023):** five prompts produced a convincing phishing email with ChatGPT in about 5 minutes, against about 16 hours for IBM's human social engineers (excluding infrastructure setup). Click rates were 14% for the human email and 11% for the AI email. Sample size is reported as either ~800 (VentureBeat/SecurityIntelligence) or ~1,600 employees in an A/B test at a healthcare company (Axios). The sources conflict — [IBM X-Force](https://www.ibm.com/think/x-force/ai-vs-human-deceit-unravelling-new-age-phishing-tactics); [Axios](https://www.axios.com/2023/10/24/chatgpt-written-phishing-emails); [VentureBeat](https://venturebeat.com/ai/ibm-x-force-pits-chatgpt-against-humans-whos-better-at-phishing)
- **Hoxhunt AI vs human red team (2023–2025) [VENDOR, in-house, not independently replicated]:**
  - 2023: humans were better, with a 4.2% failure rate for human-written simulations against 2.9% for AI.
  - Nov 2024: the gap narrowed. AI was better at fooling novices and worse against skilled users.
  - March 2025: the AI agent "JKR" was **24% more effective** than elite human red teams. About 70,000 simulations were run in each of the Nov 2024 and Mar 2025 studies — [Hoxhunt blog](https://hoxhunt.com/blog/ai-powered-phishing-vs-humans); [SecurityWeek](https://www.securityweek.com/ai-now-outsmarts-humans-in-spear-phishing-analysis-shows/); [SiliconANGLE, 3 Apr 2025](https://siliconangle.com/2025/04/03/ai-phishing-hits-skynet-moment-agents-outperform-human-red-teams/)
  - Hoxhunt says absolute failure rates are less informative than the relative comparison, and argues behaviour-based training works against both AI and human phish — [Hoxhunt](https://hoxhunt.com/blog/ai-powered-phishing-vs-humans)
- **Europol IOCTA 2025 ("Steal, deal and repeat"):** "LLMs and other forms of generative AI are improving the efficacy of social engineering techniques", mainly by tailoring messages to victims (including cultural context) and automating criminal processes. Help Net Security says the report cites LLM-written phishing having higher success than human-written. That figure could not be confirmed in Europol's text — [Help Net Security, Jun 2025](https://www.helpnetsecurity.com/2025/06/12/europol-internet-organised-crime-threat-assessment-iocta-2025/); [EU Commission](https://home-affairs.ec.europa.eu/news/europol-published-report-how-cybercriminals-trade-and-exploit-data-2025-06-16_en); [eucrim](https://eucrim.eu/news/iocta-2025/)
- **"Next-Generation Phishing: How LLM Agents Empower Cyber Attackers" (arXiv 2411.13874):** LLM-rephrased phishing emails (GPT-4, Llama 3; "LLM-Nazario" dataset) reduced detection accuracy across Gmail's spam filter, SpamAssassin, Proofpoint and classical ML classifiers — [arXiv 2411.13874](https://arxiv.org/abs/2411.13874)

### Inferences
- The defensible public claim is: "KI-generiertes Spear-Phishing ist so wirksam wie das von menschlichen Experten, aber rund 30x billiger und in Minuten statt Stunden erstellt." Heiding et al. supports this. Avoid "AI is 4x more effective than humans", which misreads the 54% vs 12% figure.
- The Heiding paper also shows LLMs detect intent well (97%+). That is a useful proof point for an LLM-assisted message-analysis feature.

### Gaps
- No independent, peer-reviewed replication of Hoxhunt's 2025 result was found.
- No 2026 peer-reviewed field study on AI-phishing click rates in a German-speaking population was found.

---

## 3. Statistics 2024–2026 (volume, AI share, reports)

### Takeaway
Vendor numbers on "AI share" range widely: about 10% (Verizon partner data, 2025) to 82.6% (KnowBe4) to ">80%" (ENISA, citing vendor data). This reflects different definitions ("some AI use" versus "synthetically generated text"). Neutral sources (APWG, Verizon, BKA) show phishing volume roughly flat to slightly down overall, and phishing's share as an initial access vector "barely moved". AI mainly raises quality and scale per attacker rather than producing an explosion in observed counts. The big "since ChatGPT" growth figures (+1,265%, +4,151%) are vendor marketing statistics.

### Cited Findings
**Volume and growth (vendor):**
- SlashNext 2023 State of Phishing: +1,265% malicious phishing emails since Q4 2022 (ChatGPT launch) **[VENDOR]** — [Infosecurity Magazine](https://www.infosecurity-magazine.com/news/chatgpt-linked-rise-phishing/?web_view=true)
- SlashNext 2024 Mid-Year Assessment (22 May 2024): **+4,151%** malicious phishing messages since ChatGPT's launch (Nov 2022); +856% malicious email/messaging threats over 12 months; +217% credential-harvesting phishing and +29% BEC in six months **[VENDOR]**. A later SlashNext mid-year 2024/25 release cites +341% BEC/advanced phishing in six months — [SOCRadar summary](https://socradar.io/phishing-in-2024-4151-increase-since-chatgpt/); [MediaPost](https://www.mediapost.com/publications/article/396338/ai-phishing-bait-technology-drives-massive-surge.html); [PRNewswire 341%](https://prnewswire.com/news-releases/slashnext-mid-year-state-of-phishing-report-shows-341-increase-in-bec-and-advanced-phishing-attacks-302152148.html)

**AI share of phishing:**
- KnowBe4 Phishing Threat Trends Report Vol. 5 (Mar 2025): **82.6%** of phishing emails analysed (about 15 Sep 2024 – 14 Feb 2025) "exhibited some use of AI". Polymorphic tactics appeared in **76.4%** of campaigns. "92% of polymorphic attacks utilize AI" is also cited, and the denominators are unclear. Phishing emails rose 17.3% against the prior six months **[VENDOR]** — [KnowBe4 press](https://www.knowbe4.com/press/new-knowbe4-report-reveals-a-spike-in-ransomware-payloads-and-ai-powered-polymorphic-phishing-campaigns); [Security Magazine](https://www.securitymagazine.com/articles/101490-82-of-all-phishing-emails-utilized-ai); [MediaPost](https://www.mediapost.com/publications/article/405091/phishing-for-ai-over-80-of-attacks-utilize-artif.html)
- Verizon DBIR 2025: "according to data provided by one of our partners, synthetically generated text in malicious emails has **doubled** over the past two years". DomainTools puts this at roughly **5% → 10%**. Verizon adds that "GenAI has still not taken over the world" — [Verizon DBIR 2025 Exec Summary](https://www.verizongov.com/resources/reports/2025-dbir-executive-summary.pdf); [DomainTools](https://www.domaintools.com/blog/reflections-2025-verizon-dbir)
- ENISA Threat Landscape 2025 (Jul 2024 – Jun 2025, 4,875 incidents): phishing was the leading initial intrusion vector at about **60%**. "AI-supported phishing campaigns reportedly representing more than **80%** of observed social engineering activity worldwide by early 2025." This 80% traces back to vendor data, with the same Sep 2024 – Feb 2025 window as KnowBe4. Threat groups used commercial LLMs and jailbroken or retrained models (WormGPT, EscapeGPT, FraudGPT) — [ENISA press](https://www.enisa.europa.eu/news/etl-2025-eu-consistently-targeted-by-diverse-yet-convergent-threat-groups); [ENISA PDF](https://www.enisa.europa.eu/sites/default/files/2025-11/ENISA%20Threat%20Landscape%202025.pdf); [Infosecurity](https://www.infosecurity-magazine.com/news/phishing-dominates-euwide/); [Security Affairs](https://securityaffairs.com/182978/security/reading-the-enisa-threat-landscape-2025-report.html)
- ENISA Threat Landscape 2026 (covers calendar 2025): social engineering remained a common enabler, "particularly through phishing campaigns, increasingly supported by phishing kits, with an increase in the use of the **ClickFix** technique" — [ENISA ETL v1.3 PDF](https://www.enisa.europa.eu/sites/default/files/2026-09/ENISA%20Threat%20Landscape%202025_v1.3_September2026_0.pdf) (via search summary; edition naming unclear)

**Verizon DBIR 2026:**
- Human element in **62%** of breaches. Social engineering is the 3rd most common pattern at **16%** of breaches. **41%** of social-engineering breaches used vectors other than email (social media, phone). Of AI-assisted initial access vectors, **phishing was 44%**, the largest category, using AI-usage data partly from Anthropic. However, phishing's share as an initial access vector "has barely moved over the past few years". 45% of employees regularly use AI on corporate devices, up from 15% — [Verizon DBIR 2026 PDF](https://www.verizon.com/business/resources/T343/reports/2026-dbir-data-breach-investigations-report.pdf); [Abnormal summary](https://abnormal.ai/blog/blog-verizon-2026-dbir-key-takeaways); [Mimecast](https://www.mimecast.com/blog/2026-verizon-dbir-findings/); [Push Security](https://pushsecurity.com/blog/verizon-dbir-2026-review)
- Median failure rate in phone-based phishing simulations (~2%) was about 40% higher than email (~1.4%) — [Baited blog](https://blog.baited.io/2026/verizon-dbir-2026-social-engineering-mobile-phishing-insider-blind-spot/); [Wikipedia "Phishing"](https://en.wikipedia.org/wiki/Phishing) (secondary)

**APWG:**
- Q4 2025: 853,244 phishing attacks (−4% vs Q3). Q3 2025: 892,494. Q2 2025: 1,130,393. Full year 2025: about 3.8 million, against 3.76 million in 2024 (roughly flat). The APWG Year in Review headline: "Scams explode in 2025 via social media, SMS, email and QR codes". Q1 and Q2 2026 reports also exist (figures not retrieved) — [APWG Q4 2025 PDF](https://docs.apwg.org/reports/apwg_trends_report_q4_2025.pdf); [APWG Year in Review press](https://www.newswire.com/news/apwg-year-in-review-scams-explode-via-social-media-sms-email-and-qr-22733100); [APWG Q2 2026](https://docs.apwg.org/reports/apwg_trends_report_q2_2026.pdf)

**CrowdStrike Global Threat Report 2025 [VENDOR]:**
- **+442%** voice phishing (vishing) between H1 and H2 2024, driven by "AI-driven phishing and impersonation tactics". The blog says LLMs "can generate email content and credential harvesting websites at least as well as humans" — [CrowdStrike press](https://www.crowdstrike.com/en-us/press-releases/crowdstrike-releases-2025-global-threat-report.html); [CrowdStrike blog](https://www.crowdstrike.com/en-us/blog/crowdstrike-2025-global-threat-report-findings/)

**Germany:**
- BSI "Die Lage der IT-Sicherheit in Deutschland 2025" was presented 11 Nov 2025, and Bitkom describes the situation as "angespannt". A BSI staff talk summarising the report says AI increases the dynamics, AI-supported attacks are rising, and only about 10% of companies use AI for defence (secondary; verify against the BSI original) — [Bitkom zum BSI-Lagebericht](https://www.bitkom.org/index%2ephp/Presse/Presseinformation/Bitkom-zum-BSI-Lagebericht); [GI Köln slides](https://rg-koeln.gi.de/fileadmin/RG/Koeln/Vortraege/251124GICyberSecurityBSIPasbrig.pdf)
- BKA Bundeslagebild Cybercrime 2025 (Bundesregierung summary): criminals use AI to make attacks "effizienter und professioneller". A search summary attributes a figure of 382,470 phishing emails in 2025 (about −10% vs 2024) to this source. Its origin and definition are unclear (possibly a reporting-portal count), so verify before use — [Bundesregierung](https://www.bundesregierung.de/breg-de/aktuelles/bundeslagebild-cybercrime-2025-2430048)
- Bitkom Wirtschaftsschutz 2025 (18 Sep 2025, about 1,000 companies): total damage **€289.2 bn**, a record. Cyberattacks account for 70% (about €202 bn). AI attack methods still rarely cause damage: **deepfakes 4%, robo calls 3%** of companies. A web.de report says the share of firms damaged by deepfakes doubled from 4% to 8%, but the reference period is unclear and may be the 2026 study — [Bitkom press](https://www.bitkom.org/Presse/Presseinformation/Russland-China-deutsche-Wirtschaft-Visier); [Bitkom Studienbericht 2025 PDF](https://www.bitkom.org/sites/main/files/2025-12/bitkom-studienbericht-wirtschaftsschutz-2025.pdf); [web.de](https://web.de/magazine/wirtschaft/firmen-beobachten-angriffe-auslaendischer-geheimdienste-42652496)
- Bitkom Wirtschaftsschutz 2026: 76% of total damage from cyberattacks, and **82%** of companies are sure or suspect attackers increasingly use AI — [Bitkom Studienbericht 2026 PDF](https://www.bitkom.org/sites/main/files/2026-09/bitkom-studienbericht-wirtschaftsschutz-2026.pdf) (via search summary)
- Bitkom (on BSI report): 79% of companies train staff on phishing and social engineering, but only 24% train all employees and 20% offer no training — [IHK Schwerin / Bitkom](https://www.ihk.de/schwerin/recht/schutz-fuer-die-wirtschaft-und-cyber-sicherheit/bitkom-bsi-lagebericht-6797218)
- Europol IOCTA 2026, "How encryption, proxies and AI are expanding cybercrime": fraudsters can now personalise social engineering, making it "more convincing and dangerous" — [Europol IOCTA 2026 PDF](https://www.europol.europa.eu/cms/sites/default/files/documents/IOCTA-2026.pdf)

### Inferences
- For credible German content, lead with neutral sources (BSI, BKA, Bitkom, ENISA, Europol, Verizon, APWG), and present KnowBe4/SlashNext/Hoxhunt numbers explicitly as vendor figures. The honest framing is that phishing hasn't exploded in count, but it has become better, more personalised, multilingual and multichannel (SMS, phone, QR, social).
- The ">80% AI" claims and Verizon's ~10% "synthetic text" are not contradictory. They measure different things: "any AI involvement" detected by a vendor classifier versus a partner's estimate of fully synthetic text. Content can turn this into an explainer, "Wie viel Phishing ist wirklich KI?", which positions the vendor as careful with numbers.

### Gaps
- BSI Lagebericht 2025 primary statements on phishing, deepfakes and AI could not be read directly. Exact numbers are missing.
- I did not find an Abnormal or Hoxhunt percentage of "AI-generated" phishing for 2025–2026.
- APWG Q1/Q2 2026 counts were not retrieved.
- The exact Bitkom 2025 vs 2026 deepfake-damage percentages are unresolved (4% vs 8%).

---

## 4. New attack forms

### Takeaway
AI extends phishing beyond text emails. It now covers deepfake video and voice (Arup, $25.6M), voice-cloned vishing (+442% per CrowdStrike), phishing sites generated in seconds with AI site builders (v0, Lovable), uncensored "malicious LLMs" sold on Telegram (WormGPT 4, KawaiiGPT), AI-obfuscated payloads (Microsoft SVG case), and phishing of AI systems themselves (prompt injection in Gemini email summaries, and agentic browsers like Comet entering credentials on phishing pages).

### Cited Findings
**Deepfake video/voice CEO fraud:**
- Arup (Hong Kong, early 2024): an employee was lured by a message from the supposed UK CFO about a confidential transaction. A video conference followed with a deepfaked CFO and other AI-generated "colleagues", built from publicly available footage. The employee made 15 transfers totalling HK$200M (about US$25.6M) to five accounts. Police reported it in Feb 2024, and Arup confirmed it in May 2024. As of early 2025 there had been no arrests and no recovery — [Fortune](https://fortune.com/europe/2024/05/17/arup-deepfake-fraud-scam-victim-hong-kong-25-million-cfo/); [CFO Dive](https://www.cfodive.com/news/scammers-siphon-25m-from-engineering-firm-arup-via-ai-deepfake-cfo/716501/)
- Vishing +442% (H1 to H2 2024), driven by AI-driven impersonation **[VENDOR, CrowdStrike]** — [CrowdStrike](https://www.crowdstrike.com/en-us/press-releases/crowdstrike-releases-2025-global-threat-report.html)
- Germany: deepfakes caused damage at 4% of companies and robo calls at 3% (Bitkom 2025) — [Bitkom](https://www.bitkom.org/Presse/Presseinformation/Russland-China-deutsche-Wirtschaft-Visier)

**AI-generated phishing websites:**
- Okta Threat Intelligence (Jul 2025): attackers used **v0 (Vercel)** to generate convincing login-page clones "in as little as 30 seconds", hosted on Vercel and impersonating Microsoft 365, Okta and crypto firms. Okta also found open-source v0 clones on GitHub. Vercel removed the pages. Okta recommends phishing-resistant, origin-bound authentication — [Okta](https://www.okta.com/blog/threat-intelligence/okta-observes-v0-ai-tool-used-to-build-phishing-sites/); [Okta DE](https://www.okta.com/de-de/blog/threat-intelligence/okta-observes-v0-ai-tool-used-to-build-phishing-sites/); [TechRadar](https://www.techradar.com/pro/security/experts-warn-this-top-genai-tool-is-being-used-to-build-phishing-websites)
- Proofpoint (2025): cybercriminals increasingly abuse the **Lovable** AI site builder to create and host credential phishing (incl. Tycoon MFA phishing kit), wallet drainers and fraud sites. One cluster of "hundreds of domains" was taken down the same week. Lovable then added real-time malicious-creation detection and daily scans — [Proofpoint](https://www.proofpoint.com/node/143445); [Proofpoint JP](https://www.proofpoint.com/jp/blog/threat-insight/cybercriminals-abuse-ai-website-creation-app-phishing)
- KnowBe4 also reports "surged abuse of legitimate platforms" in 2025 **[VENDOR]** — [KnowBe4 press](https://www.knowbe4.com/press/knowbe4-uncovers-surged-abuse-of-legitimate-platforms-by-cybercriminals-in-2025)

**AI-obfuscated payloads:**
- Microsoft Threat Intelligence (24 Sep 2025): a credential-phishing campaign sent from a compromised SMB mailbox carried an SVG named "23mb – PDF- 6 pages.svg". The code was obfuscated with business vocabulary ("revenue", "operations", "risk", "shares") in hidden attributes. Security Copilot judged the code "not something a human would typically write from scratch", citing verbose naming, over-engineered modularity and generic comments, and so likely LLM-generated. Defender for Office 365 blocked it — [Microsoft Security Blog](https://microsoft.com/en-us/security/blog/2025/09/24/ai-vs-ai-detecting-an-ai-obfuscated-phishing-campaign); [The Hacker News](https://thehackernews.com/2025/09/microsoft-flags-ai-driven-phishing-llm.html)

**Malicious LLMs / crimeware AI:**
- Unit 42 (25 Nov 2025): WormGPT (original Jul 2023) and **WormGPT 4** (sold from about 27 Sep 2025 on Telegram and DarknetArmy, Telegram community of 500+) and **KawaiiGPT** are purpose-built models "stripped of ethical constraints". They are marketed with phishing/BEC generation that mimics CEOs and vendors without the grammar errors that used to give phishing away. Vendors don't disclose whether these are fine-tunes or jailbreak wrappers — [Unit 42](https://unit42.paloaltonetworks.com/dilemma-of-ai-malicious-llms/)
- ENISA 2025 also names WormGPT, EscapeGPT and FraudGPT — [Security Affairs](https://securityaffairs.com/182978/security/reading-the-enisa-threat-landscape-2025-report.html)
- KnowBe4 DE blog reports on a "neue KI-gesteuerte Phishing-Plattform", which automates attack campaigns — [KnowBe4 DE](https://www.knowbe4.com/de/blog/neue-ki-gesteuerte-phishing-plattform-automatisiert-angriffskampagnen)

**Phishing the AI (prompt injection, agentic browsers):**
- Gemini for Workspace (0DIN / Mozilla GenAI bug bounty, Marco Figueroa, Jul 2025): hidden zero-font, white-text instructions in an email made "Summarize this email" output a fake "your Gmail password was compromised, call this number" warning. This was a proof of concept with no in-the-wild use confirmed — [BleepingComputer](https://www.bleepingcomputer.com/news/security/google-gemini-flaw-hijacks-email-summaries-for-phishing/); [SecurityWeek](https://www.securityweek.com/google-gemini-tricked-into-showing-phishing-message-hidden-in-email/)
- Guardio "Scamlexity" (Aug 2025) **[VENDOR, sells browser extension]**: Perplexity's **Comet** opened a real phishing link from a fake Wells Fargo email and entered bank credentials without warning. In "PromptFix", a fake CAPTCHA with hidden instructions made the agent click and download a file, and this also worked on ChatGPT Agent Mode. On a fake Walmart shop, Comet auto-filled card details and purchased — [Guardio Labs](https://guard.io/labs/scamlexity-we-put-agentic-ai-browsers-to-the-test-they-clicked-they-paid-they-failed); [The Hacker News](https://thehackernews.com/2025/08/experts-find-ai-browsers-can-be-tricked.html); [Engadget](https://www.engadget.com/ai/ai-browsers-may-be-the-best-thing-that-ever-happened-to-scammers-220315936.html)
- Guardio (Mar 2026): Comet was tricked into a phishing scam "in under four minutes" by iteratively regenerating a phishing page until the agent stops objecting. "Once the fraudster iterates on a web page until it works against a specific AI browser, it works on all users who rely on the same agent." OpenAI (Dec 2025) said prompt injection in agentic browsers is "unlikely to ever" be fully solved. Guardio recommends putting URL reputation and phishing detection inside the agent's decision loop — [The Hacker News, Mar 2026](https://thehackernews.com/2026/03/researchers-trick-perplexitys-comet-ai.html)

**Channel shift:**
- APWG 2025: scams "explode" via social media, SMS, email and QR codes — [APWG](https://www.newswire.com/news/apwg-year-in-review-scams-explode-via-social-media-sms-email-and-qr-22733100)
- Verizon DBIR 2026: 41% of social-engineering breaches used non-email vectors — [Abnormal summary](https://abnormal.ai/blog/blog-verizon-2026-dbir-key-takeaways)
- ENISA: ClickFix and phishing kits increasing — [ENISA](https://www.enisa.europa.eu/sites/default/files/2026-09/ENISA%20Threat%20Landscape%202025_v1.3_September2026_0.pdf)

### Inferences
- The "AI agent as victim" angle is new and under-covered in German content. A URL scanner exposed as an API or MCP tool for AI agents and browsers ("lass deinen KI-Agenten vor dem Klick Mailharpoon fragen") fits Guardio's recommendation to put URL reputation in the agent loop. This is a clear differentiation opportunity.
- AI site builders host phishing on reputable domains (vercel.app, lovable.app). Reputation-only blocking of the parent domain fails here, so subdomain-level and content-level analysis matters.

### Gaps
- No primary sources were retrieved on: Xanthorox, GhostGPT, FraudGPT pricing; AI chatbots embedded in phishing pages; MCP-related phishing/tool-poisoning; typosquatting of AI brands (fake ChatGPT/DeepSeek domains and apps); EchoLeak (M365 Copilot zero-click) details; OpenAI's Atlas browser being phished; quishing statistics 2025–2026.
- No well-documented German deepfake CEO-fraud case for 2025–2026 was found.

---

## 5. Impact on detection: what breaks, what still works, AI-based defenses and their limits

### Takeaway
Content-based cues are fading as reliable signals: spelling and grammar errors, awkward German, generic greetings, and static text signatures (polymorphism). LLM rewording measurably degrades both classical and LLM-based classifiers. Signals that remain robust are those AI can't easily fake: sender authentication, domain age and registration data, brand-to-domain mismatch, hosting and infrastructure patterns, redirect chains, page behaviour (credential forms, CAPTCHA gates, obfuscated scripts), and context (unusual request, urgency, payment change, channel switch). LLM-based analysis is strong at judging intent but can be evaded by rephrasing and is itself vulnerable to prompt injection.

### Cited Findings
- Unit 42: WormGPT 4 output avoids "the grammar errors that usually flag phishing" — [Unit 42](https://unit42.paloaltonetworks.com/dilemma-of-ai-malicious-llms/)
- KnowBe4: polymorphic, AI-varied campaigns (76.4% of campaigns) are designed to bypass signature-based filters **[VENDOR]** — [KnowBe4](https://www.knowbe4.com/press/new-knowbe4-report-reveals-a-spike-in-ransomware-payloads-and-ai-powered-polymorphic-phishing-campaigns)
- PowerDMARC: signature-based tools struggle with constantly changing AI content **[VENDOR]** — [PowerDMARC](https://powerdmarc.com/de/ai-phishing/)
- arXiv 2507.07406 (Jul 2025): LLM-rephrased emails "significantly degrade the performance of both ML and LLM-based detectors". Few-shot rephrasing hurts more than zero-shot, and reflection and beam-search rephrasing keep phishing intent while evading — [arXiv 2507.07406](https://arxiv.org/pdf/2507.07406)
- arXiv 2411.13874: detection accuracy dropped for LLM-rephrased emails across Gmail, SpamAssassin, Proofpoint and ML classifiers — [arXiv 2411.13874](https://arxiv.org/abs/2411.13874)
- A WSU poster (2026, not peer-reviewed) reports a rewrite attack cut a transformer classifier's detection from ~99.7% to ~88.0% — [WSU poster](https://wpcdn.web.wsu.edu/wp-vcea/uploads/sites/3267/2026/06/poster-2026-Liu.pdf)
- LLMs as detectors: Claude 3.5 Sonnet detected the AI spear-phishing intent at 97.25%–100% with no false positives (Heiding et al.) — [arXiv 2412.00586](https://arxiv.org/html/2412.00586v1)
- AI vs AI: Microsoft used Security Copilot to flag LLM-style code traits (verbosity, over-modularity, generic comments) as a signal. The campaign was blocked by Defender's AI-based protection, which analyses infrastructure, behaviour and message context, not only content — [Microsoft](https://microsoft.com/en-us/security/blog/2025/09/24/ai-vs-ai-detecting-an-ai-obfuscated-phishing-campaign)
- Okta: AI-built sites mimic login pages, so defenses should rely on phishing-resistant, domain-bound authentication (passkeys/FIDO2), because visual inspection fails — [Okta](https://www.okta.com/blog/threat-intelligence/okta-observes-v0-ai-tool-used-to-build-phishing-sites/)
- Guardio: AI agents need URL reputation and phishing detection in their decision loop, and adversaries can iterate pages against a specific agent until it passes — [The Hacker News](https://thehackernews.com/2026/03/researchers-trick-perplexitys-comet-ai.html)
- Prompt-injection risk for LLM email assistants: hidden HTML/CSS text (zero-size, white) manipulates summaries — [BleepingComputer](https://www.bleepingcomputer.com/news/security/google-gemini-flaw-hijacks-email-summaries-for-phishing/)
- Stellar Cyber recommends behaviour-based analytics and cross-channel correlation **[VENDOR]** — [Stellar Cyber](https://stellarcyber.ai/learn/what-is-ai-powered-phishing/)
- Proofpoint and PowerDMARC recommend combining AI detection with identity context and DMARC/email authentication **[VENDOR]** — [Proofpoint DE](https://www.proofpoint.com/de/threat-reference/ai-email-security); [WP Mail SMTP DE](https://wpmailsmtp.com/de/ai-phishing-email-authentication/)
- Verizon DBIR 2026: AI mostly accelerates and scales known techniques rather than inventing new ones. Phishing's share as an access vector has barely moved — [Push Security](https://pushsecurity.com/blog/verizon-dbir-2026-review); [Verizon DBIR 2026](https://www.verizon.com/business/resources/T343/reports/2026-dbir-data-breach-investigations-report.pdf)

### Inferences
Inferences for Mailharpoon features (not sourced facts):
- **Robust signals to emphasise:** domain age and WHOIS/RDAP recency; brand-to-domain mismatch (brand named in text or logo versus actual domain, including homoglyphs and typosquats of DE brands like Sparkasse, DHL, Telekom and ELSTER, and of AI brands); hosting on AI builders or free hosts (`*.vercel.app`, `*.lovable.app` and similar); certificate transparency first-seen dates; redirect chains and CAPTCHA/Turnstile gates before login forms; credential-form detection; obfuscated scripts and SVG attachments; SPF/DKIM/DMARC results; QR-code extraction (quishing); and the mismatch between the channel and the request.
- **Content signals:** move from "Rechtschreibfehler" to intent and pressure analysis (urgency, payment-change requests, a request to switch channel such as "ruf diese Nummer an", secrecy). LLM-based intent classification is strong here, per the Heiding result. Add hidden-text and prompt-injection detection (zero-font or white text, invisible Unicode) as an explicit "KI-Manipulation" flag.
- **Agent-ready API/MCP endpoint:** "URL-Check für KI-Agenten" directly addresses the agentic-browser phishing gap.
- **Explainability in German:** show users *why* a message is risky. This covers the education side, since the old "achte auf Tippfehler" advice is now outdated.
- **Content angles:** "Warum Rechtschreibfehler kein Phishing-Merkmal mehr sind"; "KI-Phishing in Zahlen 2026 (BSI, Bitkom, ENISA, Verizon)"; "Deepfake-Anruf vom Chef: Rückruf-Regel"; "Wenn der KI-Agent auf Phishing hereinfällt"; "Phishing-Seiten aus dem KI-Baukasten (v0/Lovable)"; a mythbuster on vendor "+4,151%" claims.
- **Limits to state honestly:** no single detector (LLM or classical) is evasion-proof. Rephrasing degrades classifiers, and adversaries can iterate against public scanners. A layered approach is needed (infrastructure + content + behaviour + user verification).

### Gaps
- No independent benchmark of commercial AI email-security products against LLM-generated phishing was found.
- No quantitative data was found on how much domain-age and infrastructure signals retain precision against AI-built phishing on reputable hosting.

---

## 6. Regulatory and societal context in Germany/EU

### Takeaway
The EU AI Act's deepfake disclosure duty (Art. 50(4)) applies from 2 Aug 2026 and was not delayed by the Digital AI Omnibus (Reg. (EU) 2026/1744, in force 27 Jul 2026). The machine-readable marking duty for generative AI (Art. 50(2)) got a grace period to 2 Dec 2026 for systems already on the market, and that period has now expired. Criminals will ignore labelling, so detection and verification remain necessary. German awareness levels remain uneven: 20% of companies offer no phishing training.

### Cited Findings
- Digital Omnibus on AI: published in the OJ on 24 Jul 2026 and in force 27 Jul 2026 (Reg. (EU) 2026/1744). High-risk obligations are postponed to 2 Dec 2027. Art. 50(1), (3) and (4) are untouched, so deepfake disclosure has applied since 2 Aug 2026. Art. 50(2) marking has a grace period to 2 Dec 2026 for generative systems placed on the market before 2 Aug 2026 — [Goodwin, Aug 2026](https://www.goodwinlaw.com/en/insights/publications/2026/08/alerts-technology-dpc-eu-ai-act-transparency-obligations-now-in-force); [Ropes & Gray](https://www.ropesgray.com/en/insights/viewpoints/2026/08/102nfqm/you-talkin-to-me-operationalising-the-eu-ai-acts-transparency-obligations); [Lewis Silkin](https://lewissilkin.com/insights/2026/07/09/council-of-the-eu-gives-ai-omnibus-final-green-light-102nbb1); [Gibson Dunn](https://www.gibsondunn.com/eu-ai-act-omnibus-agreement)
- Commission's AI Act Explorer notes that the Art. 50 text has been amended by the Omnibus and the displayed text is not yet updated. Check the OJ text — [Usercentrics](https://usercentrics.com/knowledge-hub/eu-ai-act-high-risk-delay-article-50-transparency-consent/)
- Germany: Bitkom says only 24% of companies train all employees on phishing and 20% do no training — [IHK Schwerin/Bitkom](https://www.ihk.de/schwerin/recht/schutz-fuer-die-wirtschaft-und-cyber-sicherheit/bitkom-bsi-lagebericht-6797218)
- BSI 2025: AI increases threat dynamics, and only about 10% of companies use AI for defence (secondary) — [GI Köln slides](https://rg-koeln.gi.de/fileadmin/RG/Koeln/Vortraege/251124GICyberSecurityBSIPasbrig.pdf)
- BKA/Bundesregierung: AI makes attacks more efficient and professional, and also helps defenders — [Bundesregierung](https://www.bundesregierung.de/breg-de/aktuelles/bundeslagebild-cybercrime-2025-2430048)

### Inferences
- Content angle: "Ab August 2026 müssen Deepfakes gekennzeichnet werden — Betrüger halten sich nicht daran. Was heißt das für Sie?" This is timely in DE and turns the regulation into a reason for user-side verification tools.
- NIS2 (German NIS2UmsuCG) requires risk management, including security awareness training, for in-scope entities. This makes B2B messaging such as "KI-Phishing-Schulung + Meldewerkzeug" relevant. The Bundestag adoption date and details were not verified in this research.

### Gaps
- NIS2 implementation status in Germany (NIS2UmsuCG adoption date, training obligations) was not researched or verified here.
- No German court cases or BaFin/BSI guidance specific to deepfake CEO fraud were found.
- The BSI's own statements on deepfakes and AI phishing in the 2025 Lagebericht were not retrieved from the primary source.
