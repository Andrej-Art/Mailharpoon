# State of the Art in Phishing URL / Webpage Detection (2024–2026), Mapped Against Mailharpoon

Method note: arxiv.org and usenix.org could not be fetched from this session (blocked by the network allowlist). Most figures below come from search-result extracts of primary papers (abstracts, tables quoted in snippets) and from GitHub READMEs, not from full-text reading. Where a number came only from a secondary summary, it is flagged. Numbers from different papers use different datasets and are **not** directly comparable.

---

## 1. Reference-based / brand-intention detectors (Phishpedia → PhishLLM/KnowPhish → agents)

### Takeaway
The academic frontier is "reference-based phishing detection" (RBPD): identify the brand the page claims to be (logo / text / screenshot), check whether the domain legitimately belongs to that brand, and confirm credential-taking intent (CRP = credential-requiring page). 2024–2026 work replaced fixed reference lists (~180–300 brands) with LLM/knowledge-graph brand knowledge (20k+ brands) and multimodal LLM agents. These reach roughly 87–92% recall at ~92–100% precision on curated sets, at 2–5 s per page. Logo-only detectors break down badly on real-world data. Mailharpoon already has most of the building blocks (screenshot LLM, Wikidata brand-domain KB, brand-in-host heuristic). What it lacks is the strict pipeline: brand → legitimate-domain check → CRP / intent check → verdict, plus interaction to reach login pages hidden behind buttons or CAPTCHAs.

### Cited Findings
**Background (pre-2024)**
- Phishpedia (USENIX Sec 2021) detects logos and matches them against a reference list of protected brands. A secondary source cites 99.2% accuracy at ~0.19 s/page on >30k pages. — [search summary citing Phishpedia; see Ji et al. USENIX'25 comparison](https://www.usenix.org/conference/usenixsecurity25/presentation/ji)
- PhishIntention (USENIX Sec 2022) adds credential-requiring-page (CRP) classification and dynamic CRP transition, i.e. clicking to reach the login form. It produces far fewer false alerts than Phishpedia. Runtime is ~0.58 s/page, against ~0.39 s for Phishpedia and ~0.26 s for VisualPhishNet. — [PhishIntention paper, USENIX Sec 2022](https://www.usenix.org/system/files/sec22fall_liu-ruofan.pdf)
- DynaPhish (USENIX Sec 2023) expands the brand reference list at deployment time using web search. On the DynaPD dataset, Phishpedia alone reached ~99.86% precision but only 44.80% recall. Phishpedia+DynaPhish reached 74.04% recall at 98.97% precision, but runtime rose from ~0.3 s to ~5.3 s/page (figures as quoted in a later comparison paper). — [Efficient Phishing Website Detection with Typed Decision Models, arXiv 2612.16558](https://arxiv.org/html/2612.16558); [DynaPhish slides USENIX'23](https://www.usenix.org/system/files/sec23_slides_liu-ruofan.pdf)
- VisualPhishNet (CCS 2020) compares whole screenshots by triplet-network similarity to protected pages. — [Ji et al. USENIX'25](https://www.usenix.org/conference/usenixsecurity25/presentation/ji)

**2024 (USENIX Security 2024)**
- **PhishLLM** ("Less Defined Knowledge and More True Alarms") removes the predefined reference list. An LLM infers the brand→domain relationship and judges credential-taking intent, and a search-engine check validates the brand to limit hallucination. It improves recall by 21–66% over Phishpedia/PhishIntention at negligible precision cost. On public phishing feeds its recall is 0.84, versus 0.66 and 0.47 for the baselines. On a 6k/6k benchmark the GPT-3.5 variant reached precision 1.0000, recall 0.7501, ~3.2 s/page. In the field it found ~6× more zero-day phishing than PhishIntention and ~2× more than PhishIntention+DynaPhish. — [USENIX page](https://www.usenix.org/conference/usenixsecurity24/presentation/liu-ruofan); [paper PDF](https://www.usenix.org/system/files/usenixsecurity24-liu-ruofan.pdf)
- PhishLLM 30-day field study (secondary summary, unverified): 90k CertStream-sourced pages, 1,340 verified phishing pages found, ~95% precision. — [themoonlight review / search summary](https://www.usenix.org/system/files/usenixsecurity24-liu-ruofan.pdf)
- PhishLLM's successor repo is now **PhishVLM** (code-philia/PhishVLM). Its default model is `gpt-4o-mini`. It needs an OpenAI key and the Google Programmable Search API, which runs logo → Google Image validation. A sample log shows ~0.97 s for brand recognition and ~2.92 s for CRP classification. It treats hosting-provider domains as benign by design, so it can miss phishing on cloud/free hosting. CRP click exploration is bounded by `depth_limit`. — [GitHub code-philia/PhishVLM](https://github.com/code-philia/PhishVLM)
- **KnowPhish** (USENIX Sec 2024) is a multimodal brand knowledge base of >20k brands (logos plus legitimate domains, built with LLM help from Wikidata-like sources) that plugs into any RBPD. Its KnowPhish Detector (KPD) also handles logo-less pages via text. On the TR-OP set (5k phishing / 5k benign, manually validated), KPD+KnowPhish reached precision 97.84%, recall 86.90%, F1 92.05% at ~2.02 s/sample. KnowPhish boosts Phishpedia F1 by 25% and PhishIntention by 20% (recall +32% / +22%). It is 30×+ faster than DynaPhish. The paper also includes a Singapore field study. — [arXiv 2403.02253](https://arxiv.org/abs/2403.02253); [USENIX paper](https://usenix.org/system/files/usenixsecurity24-li-yuexin.pdf)
- PhishIntel (arXiv 2412.09057) addresses practical deployment of RBPD with a fast-path / slow-path design. No numbers could be retrieved. — [arXiv 2412.09057](https://arxiv.org/pdf/2412.09057)
- A macOS position paper proposes bringing real-time reference-based detection on-device. — [arXiv 2405.18236](https://arxiv.org/pdf/2405.18236)

**2025–2026 successors (LLM agents)**
- **PhishAgent** (AAAI 2025, oral) is a multimodal agent combining an MLLM with online and offline brand knowledge bases. Retrieval of the top-k candidate brands uses logo plus HTML. It needs only one agent–KB interaction, against repeated interactions in GEPAgent. The authors claim strong robustness to adversarial attacks. Exact numbers were not retrievable. — [AAAI proceedings](https://ojs.aaai.org/index.php/AAAI/article/view/35003); [arXiv 2408.10738](https://arxiv.org/abs/2408.10738)
- **MemoPhishAgent** (ACL 2026 Industry track) is a memory-augmented multimodal LLM agent. It reports Acc 96.57%, F1 90.34%, precision 92.57%, recall 91.44%, at 4.46 s/URL, the fastest of the methods it compares. It is deployed in production, processing ~60k targeted high-risk URLs per week. — [arXiv 2602.21394](https://arxiv.org/html/2602.21394v2); [ACL Anthology](https://aclanthology.org/2026.acl-industry.84.pdf); [OpenReview version](https://openreview.net/pdf/13844823c9476ad2fd64f93027a8df3e03ea65bd.pdf)
- **PhishDebate** (2025) is a multi-agent LLM debate. It reports precision 90.57%, accuracy 93.90%, recall 98.00%, F1 94.14% against single-agent and chain-of-thought baselines, at ~37.5 s/URL, which is too slow for inline use. — [arXiv 2506.15656](https://arxiv.org/pdf/2506.15656)
- Other 2024–2025 LLM-agent work focuses on cost and token reduction: "Large Multimodal Agents … Token Optimization and Cost Reduction" ([arXiv 2412.02301](https://arxiv.org/pdf/2412.02301)), CLASP, a cost-optimized agentic system ([arXiv 2510.18585](https://arxiv.org/pdf/2510.18585)), and PhishIntentionLLM, a multi-agent RAG for intent ([arXiv 2507.15419](https://arxiv.org/pdf/2507.15419)). Numbers were not retrieved.
- A later paper that re-ran PhishLLM reports weaker results than the original authors, which may reflect a different evaluation setup. — [search summary referencing MemoPhishAgent / follow-ups](https://arxiv.org/pdf/2602.21394)

**Robustness / real-world reality check**
- **Ji et al., USENIX Sec 2025**, "Evaluating the Effectiveness and Robustness of Visual Similarity-based Phishing Detection Models", tested the models on **451k real-world phishing sites**. Models with high accuracy on curated datasets performed notably worse on real data (the authors' slides cite ~20.7% degradation). Logo-based models (Phishpedia, etc.) are disrupted by simple manipulations such as case conversion and logo integration. Screenshot-based models (VisualPhishNet, EMD) had detection rates of only 40.58% and 31.34% on one dataset. The authors recommend multimodal defenses that do not rely on a single feature. — [USENIX'25 page](https://www.usenix.org/conference/usenixsecurity25/presentation/ji); [paper PDF](https://www.usenix.org/system/files/usenixsecurity25-ji.pdf); [slides](https://kevinkoo001.github.io/assets/pdf/usenix25-phishing-slides.pdf); [Zenodo artifacts](https://zenodo.org/records/14804193)

### Inferences
- Mailharpoon's Claude screenshot layer plus Wikidata brand→domain KB is architecturally close to KnowPhish / PhishLLM / PhishAgent. The likely gaps are three:
  - (a) Mailharpoon has no explicit **CRP/intent classifier**. The key to PhishIntention's and PhishLLM's precision is "brand mismatch AND credential-requiring page".
  - (b) It has no **CRP transition** (clicking "Sign in" / "Next" to reach the login form).
  - (c) It has no **search-engine/image-search validation** of the LLM's brand guess against the domain, which is PhishLLM's anti-hallucination step.
- KnowPhish's 20k-brand KB is a direct comparator for the Wikidata KB. Coverage of German regional brands (Sparkassen, Volksbanken, DHL, DPD, Hermes, ELSTER, etc.) is the likely differentiator for the weak .de performance.
- A runtime of 2–5 s/page with a GPT-4o-mini-class model is the current norm for production LLM-RBPD (MemoPhishAgent 4.46 s). Multi-agent debate (37 s) is not deployable inline.
- Ji et al. imply that any accuracy numbers Mailharpoon quotes from curated sets will overstate real-world performance, so the evaluation set should be real-feed data.

### Gaps
- Exact PhishAgent table numbers, and PhishIntel runtime and throughput, could not be retrieved because arXiv is blocked.
- No dollar cost-per-URL was found for any LLM-RBPD system.
- No reference-based study evaluates German or regional brands specifically.

---

## 2. Feature/ML-based URL and HTML models (transformers, char-CNN, DOM, multimodal)

### Takeaway
URL-only transformers lead on lexical detection at very low FPR (URLTran: 86.8% TPR at 0.01% FPR on Microsoft telemetry, 2021 background). HTML-text transformers such as PhishLang (MobileBERT, NDSS 2026) reach ~0.96 accuracy/F1 and run client-side. However, the 2025–2026 literature repeatedly shows that >99% figures on random splits (especially PhiUSIIL) are artefacts. Cross-dataset and temporal accuracy falls to ~76–78% for lexical tree models, and precision collapses at realistic base rates. Multimodal fusion gains are inconsistent.

### Cited Findings
- **URLTran** (Microsoft/OSU, MILCOM 2021; background) is a BERT fine-tuned on URLs. It reaches **86.80% TPR at 0.01% FPR** versus 71.20% for URLNet, a >21.9% relative improvement. It matches or beats URLNet across FPR 0.001%–0.75%, and fine-tuning on homoglyph / compound-word adversarial URLs kept FPR low. The work was granted as US patent 12,438,912 (Oct 2025). — [arXiv 2106.05256](https://arxiv.org/abs/2106.05256); [Microsoft PDF](https://www.microsoft.com/en-us/research/wp-content/uploads/2021/12/URLTran_Milcom2021.pdf); [Justia patent](https://patents.justia.com/patent/12438912)
- URLTran argues that production phishing URL models must operate at FPRs around 0.01%. — [arXiv 2106.05256](https://arxiv.org/abs/2106.05256)
- Benchmarks on PhiUSIIL compare char-level and transformer models (CharBiGRU, CharCNNBiLSTM, CySecBERT, SecureBERT, URLBERT, DomURLs_BERT). Per-model numbers were not retrieved. — [CMC 2026](https://www.techscience.com/cmc/v87n2/66606/html)
- **PhishLang** (NDSS 2026) runs MobileBERT on the page's HTML/text view entirely client-side. It reports ~0.96 accuracy/F1 and uses up to 7× less memory than comparable architectures. A live deployment found ~26k phishing URLs, many not on popular blocklists. It resisted 16 categories of problem-space evasion through parser-level defenses plus adversarial retraining. — [NDSS paper](https://www.ndss-symposium.org/ndss-paper/phishlang-a-real-time-fully-client-side-phishing-detection-framework-using-mobilebert/); [PDF](https://www.ndss-symposium.org/wp-content/uploads/2026-s1037-paper.pdf)
  - Caveat: an independent (non-peer-reviewed) audit found leakage in PhishLang's split. 55% of test phishing pages share their input with a training page. Removing empty pages and exact duplicates removes 74% of phishing pages, leaving 7,503. — [GitHub Masroor0007/phishlang-web](https://github.com/Masroor0007/phishlang-web)
- WebGuard++ (2025) fuses HTML subgraphs with a multi-scale convolutional BERT for interpretable malicious URL detection. Numbers were not retrieved. — [arXiv 2506.19356](https://arxiv.org/pdf/2506.19356)
- PhishSSL (2025) uses self-supervised contrastive learning for phishing website detection. Numbers were not retrieved. — [arXiv 2510.05900](https://arxiv.org/pdf/2510.05900)
- **Cross-dataset reality** (Frontiers 2026): lexical classifiers often report >99% accuracy, mostly from random splits of a single dataset. Under cross-dataset testing with dataset-agnostic features, RF and XGBoost reached only ~76–78% accuracy. — [Frontiers in Computer Science 2026](https://www.frontiersin.org/journals/computer-science/articles/10.3389/fcomp.2026.1834407/full)
- A 2026 MDPI paper studies URL detection under cross-dataset and temporal shift, with PhiUSIIL as source and PhreshPhish as target. It had to drop chronological splitting because per-URL timestamps were unreliable. — [MDPI Technologies 2026](https://www.mdpi.com/2227-7080/14/11/766)
- **Multimodal fusion**: a 2025–2026 preprint on 10,391 sites with domain-aware, leakage-controlled splits compares concatenation, gated, and cross-modal-attention fusion of URL, page text, and screenshot. Post-hoc temperature, Platt, and isotonic calibration cut ECE from 0.0472 to 0.0333 without hurting accuracy. — [Research Square rs-10839641](https://www.researchsquare.com/article/rs-10839641/v1)
- NetPhish-Mix (ETASR) combines a URL-graph model with a screenshot ViT using gated late fusion after temperature calibration. — [ETASR](https://etasr.com/index.php/ETASR/article/download/15759/6121/77296)
- Several open-source multimodal projects report that adding HTML and screenshots did **not** improve on URL-only or text-only results; in one, fusion was slightly worse (non-peer-reviewed). — [GitHub Sekhar01807](https://github.com/Sekhar01807/AI-Driven-Multimodal-Phishing-Detection-and-Response-System); [GitHub vyomshah2327](https://github.com/vyomshah2327/multimodal-phishing-detection)
- Measurement of Google Safe Browsing's client-side classifier (ASIA CCS 2024): in one experiment only 66% of phishing pages were even classified, and only 14% of those were correctly identified. — [ACM ASIA CCS'24](https://dl.acm.org/doi/pdf/10.1145/3634737.3657027)

### Inferences
- Mailharpoon's domain-lexical GBDT (ROC-AUC 0.87 on fresh feed domains) is in line with honest cross-dataset numbers (~76–78% accuracy). It is probably not "behind" so much as evaluated honestly. The realistic upside is a char-level or BERT URL model on the **full URL** (path, query, subdomain), not only the registrable domain. URLTran-class models are judged at TPR@0.01% FPR, and Mailharpoon should report that metric too.
- The page-content GBDT (ROC-AUC 0.96–0.995) is comparable to PhishLang's ~0.96. Leakage (duplicate kit pages across train and test) is a known inflation source. Kit-level / near-duplicate-aware splits are needed before trusting 0.995.
- A small HTML-text transformer (MobileBERT/DistilBERT-class), trained on visible text plus forms and kept alongside the 63 hand features, is a plausible addition. It may also help with German-language lures if trained multilingually, which is an inference, not tested in the sources.

### Gaps
- No public 2024–2026 URL-transformer study reporting TPR at ≤0.1% FPR on a temporally split, real-feed dataset was found. URLTran remains the main low-FPR reference.
- No study specifically on German or .de phishing URL features was found.
- URLBERT per-model numbers were not retrieved.

---

## 3. Pre-registration / early detection (CT logs, NRD scoring, passive DNS, infrastructure graphs)

### Takeaway
Industry (Unit 42) and academia score domains at registration time and at certificate-issuance time using WHOIS/RDAP, DNS, lexical, and certificate features. Infrastructure graph methods add 5–10 points on top, using IP, ASN, and certificate co-hosting from passive DNS. Reported early-detection recall is modest (e.g., 44% at 0.47% FPR for an NRD+CT classifier). The value lies in lead time and in providing a prior, not as a standalone verdict. Mailharpoon uses RDAP age and CT as heuristics but has no infrastructure-graph / co-hosting reputation component.

### Cited Findings
- Palo Alto Unit 42 has run a proactive detector since May 2021 that flags malicious domains at registration using WHOIS, DNS traffic, and lexical features. Because it only sees new domains, it cannot use indicators that appear later. — [Unit 42: Toward Ending the Domain Wars (stockpiled domains)](https://unit42.paloaltonetworks.com/detecting-malicious-stockpiled-domains/)
- Unit 42's stockpiled-domain detector combines **certificate (CT) logs plus passive DNS** features (certificate reputation, DNS behaviour) in a Random Forest. It targets domains registered long before use. — [Unit 42](https://unit42.paloaltonetworks.com/detecting-malicious-stockpiled-domains/)
- Unit 42 also detects threats from Newly Observed Domains (NODs), i.e. first seen in DNS traffic. — [Unit 42: Detecting Emerging Network Threats From Newly Observed Domains](https://unit42.paloaltonetworks.com/malicious-newly-observed-domains/)
- "Phantom squatting" (2026): attackers register domains that AI models hallucinate. One postal-service domain was flagged 51 days before an attacker registered it. This comes from secondary coverage and was not verified against Unit 42's original report. — [The Hacker News](https://thehackernews.com/2026/07/phantom-squatting-uses-ai-hallucinated.html)
- A University of Twente thesis built an NRD+CT early-warning classifier that detects **44% of newly registered malicious domains at 0.47% FPR**. — [UTwente thesis](http://essay.utwente.nl/102379/)
- MDPI 2026 proposes proactive ML triage on CT data that flags suspicious domains shortly after certificate issuance. — [MDPI Network 6/4/115](https://www.mdpi.com/2673-8732/6/4/115)
- TLS certificate and domain feature analysis of phishing in the Danish .dk namespace (2026) is a ccTLD-specific study, possibly a template for .de. — [arXiv 2603.21652](https://arxiv.org/pdf/2603.21652)
- **Blocklist-Forecast** (RAID 2024, ACM) builds a heterogeneous Domain–IP–ASN graph from passive DNS, seeded with known-bad domains. Including ASN nodes improves classifier performance, enabling proactive blocklisting of malicious hosting infrastructure. — [ACM](https://dl.acm.org/doi/fullHtml/10.1145/3678890.3678925)
- **MANTIS** (2025) detects zero-day malicious domains on low-reputation hosting by expanding seed domains → hosting IPs → co-hosted domains, using daily passive-DNS graphs. — [arXiv 2502.09788](https://arxiv.org/pdf/2502.09788)
- A certificate–DNS heterogeneous graph (R-GCN, Dec 2025 preprint) models domains, IPs, TLS certificates, and registrars. It trained on 3.1M domains, of which 210k are phishing-related, and captures shared hosting, certificate reuse, and registrar clustering. — [Preprints.org 202512.2708](https://www.preprints.org/manuscript/202512.2708)
- A ZHAW study found that adding a GNN preprocessing stage over passive DNS raised phishing classification accuracy from 85% to 90%. — [ZHAW digital collection](https://digitalcollection.zhaw.ch/items/50155156-d4b7-40bf-afd0-39c4df4eecef)

### Inferences
- The infrastructure layer is a missing component in Mailharpoon: co-hosting reputation (IP/ASN/nameserver/registrar/certificate-issuer clustering, "how many known-phish domains share this IP or ASN in the last N days"). The graph papers suggest it is the most promising lever for brand-free, early, explainable signals, and it may also help .de, where lexical features are weak.
- CT monitoring could be used proactively (CertStream → pre-scan brand-lookalike certificates → warm cache) rather than only as a per-URL lookup. PhishLLM's field study used exactly this CertStream feed.
- Passive DNS requires a data source, for example a commercial pDNS feed or DNSDB. That is a business and cost decision.

### Gaps
- Unit 42's current detector precision and recall are not public in the retrieved pages.
- No Cisco Talos or Microsoft academic-style NRD numbers were retrieved.
- No .de-specific NRD or CT study was found (only .dk).

---

## 4. Evasion-aware detection (cloaking, AiTM kits, CAPTCHA/Turnstile, QR, BitB)

### Takeaway
Evasion is now the main reason detectors miss phishing in production. CAPTCHA/Turnstile gates drive state-of-the-art detectors to ~0% detection on cloaked pages, until something solves the gate (PhishDecloaker restores them to ~74%). AiTM kits (Tycoon2FA, EvilProxy, etc.) use weekly-rotated obfuscation, geofencing, and custom CAPTCHAs. The strongest research counters are three: network-level fingerprinting of reverse-proxy kits (PHOCA, 99.9% accuracy), CAPTCHA solving or interaction during crawling, and kit-specific signatures. QR and BitB detection research is immature.

### Cited Findings
- **PhishDecloaker** (USENIX Sec 2024, same group as PhishLLM) found that CAPTCHA-cloaked phishing "compromises all known state-of-the-art industrial and academic detectors with almost zero cost." Its hybrid vision system detects, recognizes, and solves diverse CAPTCHAs so crawlers see the real content. It restored Phishpedia/PhishIntention detection on CAPTCHA-cloaked phishing from ~0% to 74.25% on average (secondary figure). In a 30-day field study it uncovered 7.6% more phishing sites. Code and data are public. — [USENIX paper](https://www.usenix.org/system/files/usenixsecurity24-teoh.pdf); [GitHub](https://github.com/zedong-peng/PhishDecloaker); [Zenodo dataset](https://zenodo.org/records/11228974); [classcentral summary for 74.25%](https://www.classcentral.com/course/youtube-usenix-security-24-phishdecloaker-detecting-captcha-cloaked-phishing-websites-via-hybrid-378861)
- **Catching Transparent Phish / PHOCA** (CCS 2021, background) uses network-level features (timing and TLS behaviour of reverse proxies) to classify MITM phishing-toolkit servers (Evilginx, Modlishka, Muraena) with **99.9% accuracy**; a later poster states 98.9%. It is resilient to the kits' cloaking. Only 43.7% of MITM-kit domains and 18.9% of their IPs were on blocklists. 1,200+ MITM kits were found in the wild. — [project site](https://catching-transparent-phish.github.io); [paper (NSF PAR)](https://par.nsf.gov/servlets/purl/10337716); [Malwarebytes coverage](https://www.malwarebytes.com/es/blog/news/2022/01/intercepting-2fa-over-1200-man-in-the-middle-phishing-toolkits-detected)
- A 2025 IEEE paper detects reverse-proxy phishing on developer platforms from client-side timing anomalies, reporting >98.4% accuracy with logistic regression. This is self-reported and unverified. — [ResearchGate](https://www.researchgate.net/publication/397633716_Automated_Detection_of_Reverse_Proxy-Based_Phishing_Campaigns_on_Developer_Platforms)
- The Canadian Centre for Cyber Security reports that actors have shifted almost entirely to proxy-based AiTM, so IP-based correlation is insufficient. — [ITSM.30.031](https://www.cyber.gc.ca/en/guidance/defending-against-adversary-middle-threats-phishing-resistant-multi-factor-authentication-itsm30031)
- **Tycoon2FA** uses heavily obfuscated, randomized JS and HTML to evade signatures, serves benign decoy redirects to off-target requests (e.g., wrong region), and moved from Cloudflare Turnstile to rotating custom CAPTCHAs. — [Microsoft Security Blog, Mar 2026](https://www.microsoft.com/en-us/security/blog/2026/03/04/inside-tycoon2fa-how-a-leading-aitm-phishing-kit-operated-at-scale/); [ANY.RUN](https://any.run/cybersecurity-blog/tycoon2fa-evasion-analysis/)
- Sekoia reports that the Tycoon 2FA source and anti-bot pages are updated weekly. Kit-specific Turnstile page text allows quick recognition. Hunting methods look for QR codes in documents that redirect to Turnstile, hCaptcha, or reCAPTCHA gates. Sekoia rates EvilProxy detection telemetry 2/5 against 5/5 for Tycoon 2FA. — [Sekoia Tycoon 2FA](https://www.sekoia.com/blog/tycoon-2fa-an-in-depth-analysis-of-the-latest-version-of-the-aitm-phishing-kit); [Sekoia AiTM global analysis](https://www.sekoia.com/blog/global-analysis-of-adversary-in-the-middle-phishing-threats)
- Group-IB lists Tycoon 2FA evasion layers as Turnstile, fingerprinting, geofencing, and CDN hosting for trusted-domain reputation. — [Group-IB](https://www.group-ib.com/masked-actors/tycoon2fa/)
- Obsidian's detection rule keys on a jQuery+Turnstile script combination and inspects the whole browsing session's network traffic. — [Obsidian Security](https://www.obsidiansecurity.com/blog/detecting-blocking-tycoons-latest-aitm-phishing-kit)
- A 2026 phishkit study analyses the architecture and operational dynamics of kits in the wild. Numbers were not retrieved. — [arXiv 2608.07451](https://arxiv.org/pdf/2608.07451)
- Background on cloaking: CrawlPhish (IEEE S&P 2021) covers client-side cloaking in phishing. — referenced in [ASIA CCS'24 longitudinal study](https://dl.acm.org/doi/pdf/10.1145/3634737.3657027)
- **QR / quishing**: QRïS (Oct 2025) classifies QR codes by structural features before decoding. ALFA proposes a safe-by-design approach for "fancy" QR codes. 22% of QR-related attacks in 2024 were quishing, a 248% increase over 2023. — [arXiv 2510.17175](https://arxiv.org/html/2510.17175); [arXiv 2601.06768](https://arxiv.org/pdf/2601.06768)
- **BitB**: a 2025 paper demonstrates a QR-delivered browser-in-the-browser attack built with LLM help. It is offensive, and no dedicated BitB detector was found. — [arXiv 2505.18944](https://arxiv.org/pdf/2505.18944)

### Inferences
- Missing in Mailharpoon: (1) **CAPTCHA/Turnstile gate detection as a signal in itself**, since a Turnstile gate in front of a login page on a young domain is highly suspicious. (2) **Gate traversal or solving** in the headless browser, PhishDecloaker-style. (3) **Kit fingerprinting**: Tycoon2FA, EvilProxy, Rockstar, and Sneaky2FA have recognizable JS, loader, and network patterns, so a signature/YARA-like layer on rendered DOM and network requests is cheap and explainable. (4) **Reverse-proxy detection**, PHOCA-style TLS/timing probing, or simpler checks: the page proxies real Microsoft or Google login assets from a non-Microsoft domain, or there is a mismatch between the claimed brand and the backend origin of login API calls.
- Cloaking implies that a "benign-looking" render does not mean benign. The fusion layer should treat "decoy / redirect to legit site / empty page from a young domain" as suspicious rather than clean.
- QR and BitB matter mostly for an email scanner, with QR decoding upstream of URL scanning. Research gives little detection guidance, so heuristics are the practical option: decode the QR and scan the URL, and in the DOM look for fake window chrome inside iframes.

### Gaps
- No peer-reviewed 2024–2026 detection evaluations were found for Rockstar 2FA, Sneaky 2FA, or Mamba 2FA specifically.
- No BitB DOM-detection research was found.

---

## 5. Ensemble / fusion and calibration

### Takeaway
Little academic work directly compares hand-set log-odds weights with learned stacking for phishing. The applicable evidence comes from three places: fusion papers that apply post-hoc calibration (temperature, Platt, isotonic) and report ECE improvements; the base-rate literature, which shows uncalibrated scores mislead at realistic prevalence; and production systems, which treat the LLM as one gated stage rather than the sole judge. Learned, calibrated stacking on a held-out, temporally split set is the defensible upgrade over hand-set weights.

### Cited Findings
- Post-hoc temperature, Platt, and isotonic calibration of a URL+text+screenshot fusion model reduced ECE from 0.0472 to 0.0333 without accuracy loss. The study compared concatenation, gated, and cross-attention fusion under leakage-controlled, domain-aware splits. — [Research Square rs-10839641](https://www.researchsquare.com/article/rs-10839641/v1)
- NetPhish-Mix applies gated late fusion after temperature calibration "to generate trustworthy confidence estimations." — [ETASR](https://etasr.com/index.php/ETASR/article/download/15759/6121/77296)
- PhreshPhish: performance degrades sharply as the base rate drops to realistic values (0.05%–5%). The authors recommend reporting average precision across many benchmark instances at fixed base rates. Per a secondary summary, a fine-tuned GTE embedding model reached AP 0.605 at a 0.05% base rate versus 0.100 for a zero-shot LLM (unverified in the primary source). — [arXiv 2507.10854](https://arxiv.org/pdf/2507.10854); [Semantic Scholar](https://www.semanticscholar.org/paper/PhreshPhish:-A-Real-World,-High-Quality,-Phishing-Dalton-Gowda/2c86838d8612a99ebd8c5f22a3e90cee222ca3df)
- Reference-based pipelines (PhishIntention, PhishLLM) are logical cascades (brand mismatch AND CRP), not score averages, and achieve near-100% precision this way (PhishLLM: precision 1.0000 at recall 0.75 on a 6k/6k set). — [PhishLLM paper](https://www.usenix.org/system/files/usenixsecurity24-liu-ruofan.pdf)
- MemoPhishAgent, in production, routes only "targeted high-risk URLs" (~60k/week) to the LLM agent, implying a cheap pre-filter cascade. — [ACL 2026 Industry](https://aclanthology.org/2026.acl-industry.84.pdf)

### Inferences
- Replace hand-set log-odds weights with a learned stacker (logistic regression or a small GBDT over sub-model logits plus heuristic flags plus a missingness indicator for each layer). Fit it on a temporally later holdout, then calibrate (isotonic or Platt) at the expected production base rate. Logistic regression on log-odds keeps the explainability: each coefficient is a learned weight.
- Keep a hard-rule "reference-based" override path (brand detected + domain not in the brand's legitimate set + CRP present → phishing) on top of the stacker. That is where the near-100% precision in the literature comes from.
- Evaluate at TPR@FPR≤0.1% and AP at 0.1–1% base rate, not ROC-AUC alone.

### Gaps
- No paper was found that directly compares hand-tuned weights with learned stacking for phishing detectors.
- No calibration study of LLM verdict confidences in phishing was found.

---

## 6. Public datasets, benchmarks, and known biases

### Takeaway
PhreshPhish (2025, ~500k train samples with HTML, extended with ~200k 2025 samples, base-rate-aware benchmarks) is the current best public benchmark. PhiUSIIL is widely used but has known shortcut biases: legitimate URLs never have paths, and a single similarity-index feature dominates. Ji et al. (451k real phishing sites) and the PhishDecloaker and KnowPhish datasets are current for visual and RBPD work. Random splits, duplicate kit pages, and unrealistic base rates inflate most published numbers.

### Cited Findings
- **PhreshPhish** (Dalton et al., 2025) is a real-world, high-quality, large-scale phishing website dataset with HTML. The Hugging Face card lists 498,255 training samples (276,729 benign, 221,526 phish). v1.0.1 added ~200k samples collected in 2025. The main test set is at an 18.3% base rate (other sources say 24% or 33%, a conflict). There are hundreds of benchmark sets at 0.05%–5% base rates (404 or 975 depending on version, also a conflict). The authors argue most published work reports excellent results "primarily due to unrealistically high base rates." — [arXiv 2507.10854](https://arxiv.org/pdf/2507.10854); [HF dataset](https://huggingface.co/datasets/zhanfwei-0226/phreshphish); [GitHub phreshphish](https://github.com/phreshphish/phreshphish)
- **PhiUSIIL** (UCI ID 967, ~235k URLs). An independent project found that the legitimate URLs never have paths, so models learn "path ⇒ phishing" (shortcut learning). A review warns near-ceiling performance stems from one similarity-index feature. — [GitHub phishguard bias analysis](https://github.com/priyanshtiwariinfosec/phishguard); [ResearchGate review](https://www.researchgate.net/publication/395832658_Machine_learning_techniques_for_phishing_detection_A_review_of_methods_challenges_and_future_directions)
- High accuracy on phishing URL benchmarks may reflect dataset-construction artefacts rather than recognition of malicious sites. — [ResearchGate review](https://www.researchgate.net/publication/395832658_Machine_learning_techniques_for_phishing_detection_A_review_of_methods_challenges_and_future_directions)
- **Ji et al. USENIX'25**: a dataset of 451k real-world phishing sites, available at moa-lab.net, with reimplementations on Zenodo. — [Zenodo 14804193](https://zenodo.org/records/14804193); [USENIX'25](https://www.usenix.org/conference/usenixsecurity25/presentation/ji)
- **PhishDecloaker datasets** (CAPTCHA-cloaked phishing) are on Zenodo. — [Zenodo 11228974](https://zenodo.org/records/11228974)
- **KnowPhish TR-OP**: 5k phishing / 5k benign, manually validated. — [arXiv 2403.02253](https://arxiv.org/abs/2403.02253)
- **Zenodo "Phishing Website Dataset"** (record 8041387, ~2023) contains screenshots, text, CSS, HTML structure, WHOIS, IP, and SSL data. — [Zenodo 8041387](https://zenodo.org/records/8041387)
- A 2025 collector paper notes that no single repository consolidates URL, source, screenshot, and resources per phishing page. — [arXiv 2509.09592](https://arxiv.org/abs/2509.09592)
- PhishLang leakage audit: 55% of test phishing pages duplicate training inputs. — [GitHub phishlang-web](https://github.com/Masroor0007/phishlang-web)
- Lack of reliable per-URL timestamps blocks chronological splits in cross-dataset studies. — [MDPI Technologies 2026](https://www.mdpi.com/2227-7080/14/11/766)

### Inferences
- Mailharpoon should evaluate on PhreshPhish (HTML available), using its base-rate benchmarks and AP metric, and on its own temporally split feed data. That would give comparable, credible numbers for "market-leading" claims.
- The "bare-domain legitimate URL" bias (PhiUSIIL, Tranco-sourced benign lists) also applies to Mailharpoon's lexical model if benign training data are Tranco top domains. Benign samples should be deep URLs and pages from real mail traffic, including German sites.
- Kit-duplicate leakage is likely in the 63-feature HTML model's 0.995 score. Splitting by kit cluster or HTML-simhash would test this.

### Gaps
- Current access terms and size of PhishIntention's dataset, APWG eCrimeX, and PhishTank/OpenPhish academic feeds were not retrieved. eCrimeX access requires APWG membership; this is from general knowledge and not verified here.
- No German-language or DACH-specific phishing page dataset was found.
