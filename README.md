# <img src="public/logo-160.png" width="64" align="top" /> Mailharpoon: Explainable Phishing URL Scanner (Beta)

> **Beta.** Mailharpoon is not officially released yet. Its detection models are in a beta phase: they are retrained and tested continuously, and the measured figures below can change.

Mailharpoon inspects a link live across **eight layers of checks**, plus an optional AI analyst and visual brand check, and fuses the evidence into one explainable 0–100 risk score. You see the verdict and the evidence behind it.

The layers produce their evidence separately, but some build on each other: the browser render, the threat lists for the final URL and the destination check start once the plain page fetch is in, and the visual brand check uses the AI analyst's reading of the screenshot.

**Stack:** Next.js 15 (App Router, TypeScript) · one Vercel deployment · Python only for offline model training.

| Layer | What it does |
|---|---|
| Threat intel | OpenPhish live feed (no key), Quad9 protective-DNS check (filtered vs. unfiltered resolver over DoH, no key), Google Web Risk (or Safe Browsing, which Google allows for non-commercial use only), URLhaus. A confirmed list hit overrides everything else |
| Reputation | Tranco popularity, domain age via RDAP (IANA bootstrap), first certificate in CT logs (crt.sh) |
| URL + ML | Gradient-boosted domain model (19 features, runs in pure TS) + URL-structure heuristics |
| Brand | Typosquatting, homoglyphs (Unicode TR39 skeletons), brands in subdomains/paths, mixed scripts |
| Live page | SSRF-safe fetch: login/card forms, external form targets, Telegram/Discord exfiltration, obfuscation, cloaking, brand-vs-domain mismatch, hosting-provider phishing warnings |
| Live page: page model | Gradient-boosted model (300 trees, 238 KB, pure TS) on 63 features of the loaded page's HTML; raises a page to "suspicious" at most, can clearly clear an ordinary one |
| Browser render | Headless Chromium behind a vetted egress proxy: forms built by JavaScript, fake "verifying your browser" gates (waited out once), script redirects, screenshot |
| Destination | Re-analyses the final URL after redirects (shorteners, open redirects) |
| Network/TLS | DNS, certificate validity and hostname match, SPF/DMARC, hosting ASN |
| AI analyst *(optional)* | A second opinion on the evidence, the rendered page and its screenshot (or a message), as a schema-constrained verdict. Chosen per task: Claude, a self-hosted open model behind an OpenAI-compatible API (e.g. in the EU), or a self-hosted task-specific classifier; see [docs/ai-providers.md](docs/ai-providers.md) |
| Visual brand check *(with AI)* | The AI model names the brand the page presents itself as and what it asks for; whether the domain is official is decided from the curated list and a Wikidata knowledge base, never by the model |

## Technical check report

Every link result lists all checks that ran, about 40 in total, grouped by layer: each threat list, every address, brand, page, browser and connection check, and the AI assessment. Each shows OK, flagged, positive, not applicable or not checked, with the finding in words (`src/lib/checks.ts`, `src/components/CheckReport.tsx`). Checks that could not run, for example the certificate of a domain that no longer resolves, are marked as not checked instead of passed.

## Rendered page and visual brand check

Many phishing kits only build their login form in JavaScript or show scanners a harmless page first. `src/lib/analyzers/render.ts` therefore opens the link in headless Chromium (`@sparticuz/chromium` on Vercel, an installed Chrome locally) and reports only what the plain fetch missed, so no evidence is counted twice.

The browser never resolves a host name itself (`--host-resolver-rules`). All traffic goes through a local forward proxy (`src/lib/net/egress-proxy.ts`) that resolves each host, refuses private, loopback, link-local and reserved addresses, allows only ports 80, 443, 8080 and 8443, and caps connections and bytes. Downloads, popups, dialogs and media are blocked.

The screenshot goes to Claude together with the page facts. Claude names the brand on screen and what the page asks for. Mailharpoon then checks the landing domain against the curated brand list and `src/lib/data/brand-kb.json`, built from Wikidata's official-website property (P856) by `scripts/build-brand-kb.mts`. A brand login on a foreign domain scores high only when the brand's real domains are on record; the model's own list of official domains can spare a domain but never condemn one, so a page cannot talk its way into "official". This follows the brand-to-domain consistency idea of Phishpedia, PhishIntention, PhishLLM and KnowPhish. The same knowledge base (48,381 organisations, 52,823 domains) also stops the address check from flagging regional brands on their own domains, such as individual Sparkassen.

Evaluation (`scripts/eval-visual.mts`, 1 Nov 2026, AI on, threat lists off, 20 URLs per set): fresh phishing detected at threshold 70 rose from 90 % to 95 %; genuine login pages of well-known brands flagged at 50 fell from 5 % to 0 %; random legitimate sites unchanged at 5 %. Most phishing URLs in the sample had already been replaced by Cloudflare's phishing warning, which is now recognised. The sample is small and the result is a direction, not a precise figure.

## Page model

`src/lib/analyzers/page-model.ts` rates the content of the loaded page, the rendered one when the browser check ran, otherwise the fetched HTML. 63 explainable features (`page-features.ts`: password, card and one-time-code fields, form targets, a brand in the title on a foreign domain, share of external resources, amount of text, redirect stubs and similar) are computed with regular expressions that behave identically in Python (`ml/page_features.py`) and TypeScript; the parity test checks both on synthetic pages, and on 10,309 of 10,315 real pages the vectors were identical. The layer `pagemodel` adds 0.8 × the model's logit, limited to −3 … +1.6, so on its own it raises a page to "suspicious" at most but can clear an ordinary page. When the model reads a platform page (github.io and similar) as ordinary and nothing else points to phishing, the platform signals count for a quarter (`readPlatformPage` in `fusion.ts`).

Training (`ml/train_page.py`, run in the private data repository in a container without network; only features are stored): the Zenodo Phishing Website Dataset (record 8041387, CC BY 4.0, 2023) and pages opened by Mailharpoon's own fetch and browser right before training (phishing from the collected feeds, Tranco domains, real pages on 38 hosting platforms from the Common Crawl index), split by registrable domain. Held out: Zenodo ROC-AUC 0.995, fresh pages 0.964 (`ml/page-model-card.json`).

Measured without AI and threat lists on 3 Dec 2026 (100 fresh OpenPhish links, 100 Tranco domains ranked 300k+, the 174 curated platform pages, none of them used in training or tuning):

| | Phishing ≥ suspicious | Phishing dangerous | Real domains ≥ suspicious | Real domains dangerous | Platform pages ≥ suspicious | Platform pages dangerous | ROC-AUC |
|---|---|---|---|---|---|---|---|
| Without page model | 98 % | 89 % | 10 % | 4 % | 96 % | 6 % | 0.971 |
| With page model | 98 % | 92 % | 6 % | 3 % | 7 % | 2 % | 0.991 |

One measuring day and 100 to 174 links per group: one point is one or two links.

## Link unwrapping and QR codes

Links rewritten by email security gateways and redirect services are unwrapped before the check, so the real destination is analysed. This covers Microsoft Safe Links, Proofpoint URL Defense v1/v2/v3, Barracuda, Trend Micro, and Google, Facebook, LinkedIn, YouTube, Steam and Slack redirects (`src/lib/analyzers/unwrap.ts`). QR codes are decoded in the browser with jsQR (Apache-2.0); an image that contains a QR code never leaves the device.

## Screenshots of messages

The same image input also takes screenshots of emails, SMS and chat messages. If no QR code is found, the browser reads the text itself with Tesseract.js (Apache-2.0, German and English LSTM models of about 1.3 and 3 MB, `src/lib/ocr-browser.ts`). Engine and models are served from Mailharpoon's own origin (`public/tesseract/`, copied from `node_modules` by `scripts/copy-tesseract.mjs` on install and build) and cached by the browser; the image never leaves the device, and only the recognised text is checked like a pasted message. Before recognition the image is turned grey so that coloured text stays dark (darkest channel on light images, brightest channel inverted on dark ones). `src/lib/text/ocr-clean.ts` then drops the status bar and the header of a messaging app, finds paragraphs from the line layout, rejoins wrapped lines (phone numbers, links broken at `-`, `.` or `/`) and repairs misread addresses (`hitps://`, `example .de`). No AI service is involved.

Evaluation (`scripts/eval-ocr.mts`, 4 Dec 2026): every message of `ml/text-eval/de_handcrafted.jsonl` rendered as a phone screenshot, dropped into the image tab of the built app in Chromium and compared with the original, verdict by the message check without AI and link fetching. SMS light: 99.5 % of the characters, 16 of 16 links, the same verdict for 50 of 50 messages; SMS dark mode: 99.5 %, 15 of 16 links (one `l` read as `i`), 50 of 50; email view with sender line: 15 of 16 links, 47 of 50 (two harmless mails become "suspicious" through the shown sender address). About 0.8 s per screenshot in headless Chromium on 4 CPU cores, after the models are cached. Rendered screenshots are cleaner than photos of a screen, so real-world figures will be lower.

## Weekly evaluation

`.github/workflows/weekly-eval.yml` runs `scripts/eval-weekly.mts` every Monday with the AI layer and all threat lists switched off, so it measures what the detector itself can do. Three sets are scanned:

- **Phishing:** 100 fresh OpenPhish URLs, one per registrable domain.
- **Legitimate:** 100 random domains from Tranco ranks 300,000 to 1,000,000 (outside the bundled top 100k), scanned as their home page (`https://<domain>`). The phishing set consists of full URLs, so the two sets differ in shape.
- **Hosting platforms:** the legitimate pages on github.io, netlify.app and similar in `scripts/data/legit-platform-pages.txt` (174 at present), reported as the share rated at least suspicious and dangerous.

The aggregate result goes to `ml/eval-history/`, the per-link rows only to the private data repository. Each run also scores the candidate fusion rule next to the live one. The job fails on a clear breakdown (recall at 50 below 30 % or false alarms at 70 above 15 %, both on the Tranco set); the platform set has no failure threshold yet.

## Message check (email, SMS, chat)

Besides links, Mailharpoon checks pasted messages. The **content** layer has German and English rules for current scam types: parcel fees, account suspension, "Hi Mum" messages, gift cards, CEO fraud, fake support, refunds, prizes and advance fee. It also flags HTML links whose visible text points to a different domain. The **sender** layer evaluates SPF, DKIM and DMARC results, Reply-To mismatches, display-name spoofing and lookalike sender domains. This works best when the full email source is pasted. In the **links** layer, every link in the message (up to 3) runs through the full URL pipeline. Before the AI layer sees a message, phone numbers, email addresses, IBANs and card numbers are redacted.

Evaluation: `npx tsx scripts/eval-text.mts` (details in `ml/text-eval/README.md`). On a held-out English public corpus (150 phishing or spam, 150 benign), the rules alone catch 5%. Rules plus the Haiku AI layer catch 81% at threshold 50 with 1% false positives. The weights were tuned on a separate dev set.

## Wording model for German messages

A third in-house model reads the wording of German messages (`src/lib/analyzers/message-model.ts`): TF-IDF word and character n-grams with logistic regression, about 1 MB of weights, inferred in TypeScript in about a millisecond. It is one more fusion layer (`wording`) with three limits: it judges German text only, it may only raise the score, and on its own it reaches "suspicious" at most (`fusion.ts`); "dangerous" always needs evidence from the rules, the sender check, the links or the AI layer. The report names the words that weighed most.

Training data (`ml/message-model-card.json`): German mails from Phishing Pot (CC BY-NC 4.0), the Phishing-Radar of Verbraucherzentrale NRW (public posts, used under the text and data mining exception (section 44b UrhG); no cooperation with or endorsement by the Verbraucherzentrale) and German SMS phishing from the IMC 2025 smishing dataset by Agarwal et al. (CC BY 4.0) as phishing; answers of German public authorities from FragDenStaat (requester texts CC0, authority answers official works), synthetic German customer-support tickets (CC BY-NC 4.0), Tatoeba sentences (CC BY 2.0 FR), Common Voice sentences (CC0) and synthetic private messages as benign; synthetic SMS and chat fraud. Phishing data is processed only on a throwaway CI runner without network, never in this repository. The model judges texts of at least 6 words.

Measured with the content and sender checks, AI and link fetching off, on data from after the training period: 389 real German phishing mails and 807 benign German texts, at least suspicious 81 % instead of 45 %, dangerous 45 % instead of 17 %, false alarms unchanged (2 % suspicious, 0 % dangerous); 116 real German scam SMS, at least suspicious 61 % instead of 21 %; 568 real answers of public authorities, false alarms unchanged at 5 % suspicious and 1 % dangerous. On `ml/text-eval/de_handcrafted.jsonl`: 100 % / 100 % at 35 / 70 (72 % without the model), no false positive; the English sets are unchanged. With the Haiku AI layer on (same test data): phishing mails at least suspicious 99 % instead of 97 %, dangerous 88 % instead of 65 %, no false alarms; scam SMS at least suspicious 65 % instead of 49 %; authority mail 3 % false alarms with and without the model. A first version without real formal mail doubled the false alarms on authority mail (13 % instead of 6 %) and was not published. False alarms on newsletters, shop mails and harmless SMS are not measured, which is why the cap exists.

**License:** the model files are CC BY-NC 4.0, not MIT (see `LICENSE.md`).

## News page (`/de/news`, `/en/news`)

Current phishing and scam warnings from official feeds only (RSS, Atom, Mastodon), no article pages are scraped: Phishing-Radar of Verbraucherzentrale NRW, Watchlist Internet, Mimikama, heise Security, BleepingComputer, The Hacker News and Krebs on Security (`src/lib/news/sources.ts`, add more there). A local open model, Gemma 4 12B via Ollama (chosen against four others with `.github/workflows/news-models.yml`: cleanest German at about 52 s per item on a 4-core CPU runner), filters general security news down to what matters to private users and writes a two-sentence summary in German and English in its own words with a link to the original; duplicate reports are removed on the page. No AI service is called: `.github/workflows/news.yml` runs the model on the CPU of a GitHub runner every three hours (`scripts/news-summarize.mts`: new items first, then summaries by an earlier model, at most 100 minutes per run) and stores the summaries in `news-summaries.json` on the branch `news-data`, which the page reads at render time (`NEWS_SUMMARIES_URL`), so a new summary needs no deployment. Items not summarised yet from the consumer warning services are shown under their own title. The same script runs against any Ollama server (`OLLAMA_HOST`, `NEWS_MODEL`), for example a larger model on a machine with a GPU. `npx tsx scripts/news-probe.mts` prints what the page would show.

## Currently circulating phishing (news page)

When a scan rates a link dangerous, only its registrable domain and the impersonated brand are counted in Upstash Redis (Vercel Marketplace, `KV_REST_API_URL` / `KV_REST_API_TOKEN`, also with a custom prefix, or `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`). Without these variables scans are not counted and the list shows only domains reported by the external services below. Requesters are counted with HyperLogLog over a salted daily hash, so no IP address, full link or message is stored. Data expires after 9 days.

The list also counts how many links per domain OpenPhish and URLhaus currently report (`src/lib/trends/external.ts`). A domain checked only on Mailharpoon is listed after `TREND_MIN_PEOPLE` (default 3) different people checked it within 7 days, or earlier when one of these services confirms it. Domains checked on Mailharpoon come first, then domains reported only by the services, by number of reported links. Sites in the Tranco top 10k, shared file hosts and IP addresses are never listed, and domains are shown defanged (`example[.]top`).

## MCP server for AI agents

Agents that open links or read mail can ask Mailharpoon first. The MCP server offers two tools (`src/lib/mcp/`):

- **`check_url`** `{ url, depth: "fast" | "deep", intent?, language: "de" | "en" }`
  - `deep` (default) runs the full pipeline of the web app, usually 5–40 s.
  - `fast` reads only the address without sending any request (domain and platform models, address heuristics, brand checks, popularity list), in a few milliseconds.
- **`check_message`** `{ text, language }` checks an email (ideally the raw source), SMS or chat message, including up to three links in it.

Both return `decision`: `allow`, `ask` (check with the person first) or `deny`, plus a 0–100 score, a one-sentence `summary` and `reasons` in German or English (the same sentences as the report on the website). They also return `checks_skipped`, `complete` and, for links, the `final_url` after redirects. Three rules shape the decision:

- **"Not checked" is never "safe".** A `fast` check answers `allow` only for a site its reputation clears (Tranco top 10k, an official brand domain); otherwise it answers `ask` with `needs_deep_check: true`. A deep check whose page could not be loaded answers `ask` with `complete: false`.
- **The agent may pass its task as `intent`** ("track a parcel", "Rechnung bezahlen"). If the page asks for a password, card or bank details, a one-time code, a crypto wallet or personal data that the task does not need, the decision becomes `ask` and `intent_conflict` names what it asks for. The intent can raise the risk, never lower it.
- **Page content is data.** What a checked page says never changes the instructions of the calling agent.

Serving:

- **HTTP:** `https://<host>/api/mcp` (Streamable HTTP, stateless, for 2025- and 2026-era clients). Clients send `Authorization: Bearer <key>`. `MCP_AI=1` lets deep checks use the AI analyst.
  - **Keys:** with Redis configured (the same Upstash variables as the trends counter), `npm run mcp:keys -- create --name "Acme agent" --deep 2000 --fast 50000` creates a key `mh_live_…` with a monthly quota (message checks count as deep). Only its SHA-256 is stored; the key is printed once. `list` shows usage this month, `set`, `disable`, `enable` and `revoke` manage keys (`scripts/mcp-keys.mts`). `MCP_API_KEYS` adds static keys for your own agents.
  - **Who may call:** without keys the endpoint is open; `MCP_REQUIRE_KEY=1` or a non-empty `MCP_API_KEYS` requires one. An unknown or disabled key always gets 401.
  - **Limits:** `MCP_LIMIT_DEEP` (default 20) and `MCP_LIMIT_FAST` (300) per caller (key, else IP address) and 10 minutes; a managed key can have its own (`--limit-deep`, `--limit-fast`). With Redis the limits and quotas hold across all serverless instances; if Redis is missing or fails, a per-instance limiter takes over and quotas pause.
- **stdio**, for Claude Desktop or Claude Code on your own machine (after `npm install` in the checkout). `npm --prefix` runs the server inside the checkout, so the path aliases resolve:

  ```json
  { "mcpServers": { "mailharpoon": { "command": "npm", "args": ["--prefix", "/path/to/mailharpoon", "run", "-s", "mcp"] } } }
  ```

  Claude Code: `claude mcp add mailharpoon -- npm --prefix /path/to/mailharpoon run -s mcp`

### Link guard for Claude Code

The MCP server is a tool an agent may call. The link guard in [`integrations/claude-code`](integrations/claude-code/README.md) is a hook that Claude Code runs before every WebFetch, browser or fetch tool of an MCP server, and `curl`/`wget` in Bash: a link that the guard sees and Mailharpoon denies is not opened, a doubtful one goes to the person. Bash is covered on a best-effort basis; the guard's README lists the limits. When the guard cannot tell where an address leads, or fails itself, the call does not go through unasked. It never approves a call itself, and it does not send addresses it recognises as internal. It protects an agent that is being tricked into opening a link, not one that follows hostile instructions and has a shell.

```
/plugin install mailharpoon-guard --marketplace Andrej-Art/Mailharpoon
```

Measured on 12 Dec 2026 against five open-source phishing-check MCP servers, on the same 2,219 links (`reports/Phishing MCPs im Vergleich.md`, scripts in `scripts/bench-mcps/`). On fresh OpenPhish links (first seen 2–12 Dec), the `fast` check rates 90 % at least suspicious; the other servers, also judging only the URL, rate 0–9 %. At most 1 % false alarms on 1,000 legitimate pages, it detects 84 % of these links, the best other server 39 %.

## Quick start

```bash
npm install
cp .env.example .env.local   # all keys optional
npm run dev                  # http://localhost:3000
npm test                     # vitest suite (691 tests on 2026-11-29) incl. Python/TS parity of all three models, SSRF guards and the browser egress proxy
npx tsx scripts/scan-cli.mts https://example.com   # full pipeline in the terminal
npm run -s mcp                                      # MCP server over stdio
```

## The model (`ml/`)

```bash
python -m venv .venv && .venv/bin/pip install scikit-learn pandas tldextract
.venv/bin/python ml/train.py --phiusiil PhiUSIIL_Phishing_URL_Dataset.csv --tranco top-1m.csv --openphish feed.txt
```

- **Data:** PhiUSIIL (UCI, 2024) and phishing domains collected daily from OpenPhish, PhishTank, PhishStats, the CERT Polska warning list and phishunt.io; Tranco top 200k plus long tail and the top origins visited from Germany (CrUX) as legitimate. Retrained daily in the private data repository, where all models are kept and tested; a new model is shipped when it beats the current one.
- **Key design decision:** every legitimate URL in PhiUSIIL is a bare `https://www.<domain>`, so a model trained on full URLs only learns "has a path → phishing". The model therefore sees only the registrable domain (with private PSL suffixes such as `*.pages.dev`). Path signals are handled by explainable heuristics instead.
- **Leakage control:** TLD risk and character-trigram likelihood ratios are fitted out-of-fold.
- **Export:** trees → `src/lib/model/domain-model.json`, inferred in TypeScript in under 1 ms. `parity.json` plus the vitest parity test guarantee identical features and probabilities in both languages.

| Metric (held-out) | Value |
|---|---|
| New phishing domains 2026-11-17..30 (1,935, worldwide feeds without the CERT Polska list) vs 20,000 unknown Tranco domains | ROC-AUC 0.868, recall 74 % (was 69 %), false alarms 16.4 % (was 16.1 %) |
| Same window, links with a German connection (272) vs 20,000 unknown domains visited from Germany | ROC-AUC 0.895 (was 0.857), recall 71 % (was 69 %), false alarms 6.4 % (was 10.6 %) |
| Full pipeline, blacklists and AI **off**, weekly live test @ threshold 70 (2026-11-23, 100 + 100) | 84 % recall, 4 % false alarms |
| Same run, legitimate pages on hosting platforms (174) | 96 % at least suspicious, 6.3 % dangerous |

The weekly test (`scripts/eval-weekly.mts`, every Monday via GitHub Actions) writes `ml/eval-history/<date>.json` and `latest.json`. The home and methodology pages read `latest.json`, so the published figures follow each run; the rows above are a snapshot and `latest.json` is the current source.

Full methodology and limitations: `/en/methodology`.

## What was fixed from v1

The v1 Random Forest got **inverted inputs and an inverted output**. Features were encoded as 1 = phishing while the UCI data uses 1 = legitimate, and the API read class 0 (legitimate) as "phishing". The two bugs partly cancelled out, and `google.com` scored 54 % malicious. Seven of 30 features were constants. The v1 code is kept in `legacy/` for reference.

## Security notes

- The fetcher resolves DNS once, rejects private, reserved and IPv4-mapped addresses, **pins the vetted IP** for the connection (no DNS rebinding), re-validates every redirect hop, and caps size and time.
- The headless browser cannot resolve names itself and reaches the internet only through the vetted egress proxy, which applies the same address rules (tested in `src/lib/__tests__/egress-proxy.test.ts`).
- Page content and screenshots passed to the LLM are treated as untrusted data, and the output is constrained by a JSON schema.
- Strict CSP and security headers live in `next.config.ts`.

MIT licensed · Andrej Artuschenko
