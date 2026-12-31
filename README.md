<img src="public/brand/mailharpoon-card-sticker.png" width="180" alt="Mailharpoon" />

# Mailharpoon

**Erst prüfen. Dann klicken.**

**Explainable phishing checks for links and messages, for people and for AI agents.**

> Mailharpoon prüft Links und Nachrichten auf Phishing und begründet jedes Urteil. Es läuft als Website, als MCP-Server für KI-Agenten und als Link-Wächter für Claude Code, im Cloud-Dienst oder auf dem eigenen Server. Mailharpoon ist ein Projekt von iSecNewton.

> **Beta.** Mailharpoon is free during the beta, without an availability commitment. The detection models are retrained and tested continuously, so results can change.

## What it does

- **Checks a link** across several layers (threat lists, domain reputation, own models, brand impersonation, the live page in an isolated browser, the destination after redirects, network and TLS) and fuses the evidence into one risk score from 0 to 100 with the reasons.
- **Checks a message**: email (ideally the full source), SMS or chat, pasted as text or as a screenshot. Scam patterns in German and English by fixed rules, sender authentication, and up to three links through the full link check.
- **Answers AI agents** through an MCP server with `allow`, `ask` or `deny` and the reasons.
- **Guards Claude Code**: a hook asks Mailharpoon before the agent opens a link.
- **Shows current warnings**: a news page with consumer warnings and a list of phishing domains currently in circulation.

## What sets it apart

- **Every verdict comes with its evidence.** A link result lists all checks that ran, about 40, each as OK, flagged, positive, not applicable or not checked, with the finding in words.
- **"Not checked" is never "safe".** A check that could not run is shown as not checked. An agent gets `ask`, not `allow`, when the evidence is incomplete.
- **Own models, no outside service needed.** The domain, platform and page models run in TypeScript inside the app. The `fast` agent check reads only the address and sends no request at all.
- **AI is optional and capped.** An AI model can add a second opinion with limited weight. You choose it per task: Claude, your own model behind an OpenAI-compatible API (for example hosted in the EU), or your own classifier ([docs/ai-providers.md](docs/ai-providers.md)). Without it, every check still runs.
- **German messages.** Fixed rules for current German scam types. The message check looks at links, the sender and known patterns; it has no wording model in use.
- **Privacy.** Screenshots and QR codes are read in the browser; only the extracted text or link is sent for the check. Checked links and messages are not stored. Of a link rated dangerous, only its domain and the imitated brand are counted for the warnings list, without storing the address of the person who checked it. Details and what leaves the server: [Privacy](#privacy).
- **Open source code (MIT), self-hostable.** The models are free for non-commercial use (CC BY-NC 4.0); see [Models](#models) and [License and attribution](#license-and-attribution).

## Try it

- **Website:** [mailharpoon.vercel.app](https://mailharpoon.vercel.app) (German and English).
- **Hosted endpoint for agents (beta):** access keys and quotas are being introduced; quotas may change, and there is no commitment. Endpoint and setup: [MCP page](https://mailharpoon.vercel.app/en/mcp).
- **Self-hosted:**

  ```bash
  npm install
  cp .env.example .env.local   # every key is optional
  npm run dev                  # http://localhost:3000
  npx tsx scripts/scan-cli.mts https://example.com   # full check in the terminal
  ```

  Every layer that needs a key switches itself off cleanly without one. `.env.example` explains each variable. The browser check needs a local Chrome or Chromium.

## MCP server for AI agents

Agents that open links or read mail can ask Mailharpoon first. Two tools (`src/lib/mcp/`):

- **`check_url`** `{ url, depth: "fast" | "deep", intent?, language: "de" | "en" }`. `fast` reads only the address, in milliseconds and without any request. `deep` runs the full check of the website and takes seconds.
- **`check_message`** `{ text, language }` checks an email, SMS or chat message, including up to three links in it.

Both return `decision` (`allow`, `ask` or `deny`), a score from 0 to 100, a one-sentence `summary`, `reasons`, `checks_skipped` and `complete`. Four rules shape the answer:

- **"Not checked" is never "safe".** `fast` answers `allow` only for sites whose reputation clears them; otherwise `ask` with `needs_deep_check: true`.
- **A platform address is not a finding.** When a `fast` check of a page on a hosting platform rests on the platform alone, the answer stays `ask`, but says so (reason `platform_address_only`) and sets `needs_deep_check: true` and `complete: false`, so the agent checks with `deep` instead of giving up.
- **The agent may pass its task as `intent`** ("track a parcel"). If the page asks for a password, card details, a one-time code, a crypto wallet or personal data that the task does not need, the decision becomes `ask`. The intent can raise the risk, never lower it.
- **Fixed answer texts.** Answer texts are fixed templates. They are filled only with checked values: numbers, domain names, brands from a fixed list and, with the AI layer, a brand name named by the model.

Unknown arguments are refused with a readable error. An answer holds a readable text, the same data as JSON text and as `structuredContent`.

Connect:

- **HTTP:** `https://<host>/api/mcp` (Streamable HTTP, stateless) with `Authorization: Bearer <key>`.
- **stdio** on your own machine, after `npm install` in the checkout:

  ```bash
  claude mcp add mailharpoon -- npm --prefix /path/to/mailharpoon run -s mcp
  ```

Running your own HTTP endpoint:

- **Keys:** with Redis configured, `npm run mcp:keys -- create --name "My agent" --deep 2000 --fast 50000` creates a key with a monthly quota (message checks count as deep). Only a hash of the key is stored. `list`, `set`, `disable`, `enable` and `revoke` manage keys (`scripts/mcp-keys.mts`). `MCP_API_KEYS` adds static keys.
- **Who may call:** without keys the endpoint is open; `MCP_REQUIRE_KEY=1` or a non-empty `MCP_API_KEYS` requires a key. An unknown or disabled key gets 401.
- **Not from web pages:** a request with an `Origin` header gets 403. Agents and servers do not send one.
- **Limits:** `MCP_LIMIT_DEEP` (default 20) and `MCP_LIMIT_FAST` (default 300) per caller and 10 minutes; a managed key can have its own. With Redis, limits and quotas hold across all instances; without Redis a per-instance limiter takes over and quotas pause. `MCP_AI=1` lets deep checks use the AI layer.

`npm run mcp:smoke` starts the server over stdio and checks both tools, without network or keys. [`evals/mcp/`](evals/mcp/README.md) holds ten questions for testing how well a language model uses the tools.

### Link guard for Claude Code

The MCP server is a tool an agent *may* call. The link guard is a hook that Claude Code runs before WebFetch, browser and fetch tools of MCP servers, and `curl`/`wget` in Bash. A link the guard sees and Mailharpoon denies is not opened; a doubtful one goes to the person. Bash is covered on a best-effort basis. Scope and limits: [integrations/claude-code](integrations/claude-code/README.md).

```
/plugin install mailharpoon-guard --marketplace Andrej-Art/Mailharpoon
```

## How it works

A link check runs the layers in parallel where it can. The plain page fetch comes first; the browser render, the threat lists for the final address and the destination check start once it is in. Each layer reports signals with a weight and a reason. A fusion step adds them up with a cap per layer and turns the sum into a score from 0 to 100. A confirmed hit on a threat list decides on its own.

Data used by the models, by kind: third-party feeds and datasets, under their own terms, of phishing and legitimate addresses and pages; lists of frequently visited websites; an open knowledge base of organisations and their official domains; and German messages from public and synthetic sources. Training runs in isolated jobs outside this repository; the repository holds the trained models, not the training data.

Fetching a page is guarded against server-side request forgery: DNS is resolved once, private and reserved addresses are refused, the vetted IP is pinned for the connection, and every redirect is checked again. The headless browser cannot resolve names itself and reaches the internet only through an egress proxy with the same rules.

Full description of today's design, with file references: [docs/architektur.md](docs/architektur.md) (German).

## How well it works

We publish how we measure. Results cleared for publication go into the repository with their date and sample size. The weekly test is paused while it is reworked, so there are no new weekly results for now.

- **Weekly live test** (`scripts/eval-weekly.mts`; paused while it moves to another repository). The AI layer and all threat lists are off, so it measures what the detector itself can do. Sets: fresh phishing links from third-party feeds (one per registrable domain), random legitimate domains outside the bundled popularity list (not necessarily outside the training data), and legitimate pages on hosting platforms. The ordinary websites respect `robots.txt`: legitimate domains are drawn until 100 are allowed, and each result counts what was drawn, excluded and opened. Since then the false alarm rate is measured on websites whose `robots.txt` lets us in (`population: "robots-allowed-v1"`), which is not directly comparable with earlier runs. Figures from the runs so far are no longer published; a new measurement with freely usable sources will follow, with date, sample size and 95 % interval.
- **Model tests** on held-out data that the model never saw in training, split by registrable domain or by time. Results: the model cards under [`ml/`](ml/).
- **Message checks** against an English public corpus and German test sets (`scripts/eval-text.mts`, [ml/text-eval](ml/text-eval/README.md)).

Samples are small, often 100 to 200 links per set and measuring day. At that size one percentage point is one or two links, and weekly figures move by several points from chance alone.

## Limits

- **False alarms exist.** The address alone often cannot tell a legitimate page on a hosting platform from a phishing page; in the weekly test the page model settles most of these cases. False alarms on home pages of little-known domains are part of the weekly test (paused for now) and are not zero.
- **Not measured:** false alarms on harmless SMS, newsletters and shop mail.
- **Message text is checked by fixed rules.** A scam worded differently from the known patterns, without a suspicious link, can go undetected. The language model for the wording of German messages has been switched off since 22 December 2026. We expect that without it fewer German scam messages are noticed. We have not measured how many fewer on the current version.
- Text recognition is tested on rendered screenshots. Photos of a screen will do worse.
- The link guard does not see every way a shell can reach the network. It protects an agent that is being tricked into opening a link, not one that follows hostile instructions and has a shell.

## Models

| Model | Task | In the verdict | Model card |
|---|---|---|---|
| Domain model | Gradient-boosted trees on 19 features of the registrable domain | yes | [`ml/model-card.json`](ml/model-card.json) |
| Platform model | Site names on hosting platforms | yes | [`ml/platform-model-card.json`](ml/platform-model-card.json) |
| Page model | Gradient-boosted trees on 63 features of the loaded page; can raise a page to "suspicious" at most | yes | [`ml/page-model-card.json`](ml/page-model-card.json) |
| Page text model | Text of the loaded page | no, switched off | [`ml/page-text-model-card.json`](ml/page-text-model-card.json) |
| Wording model (German) | Word and character patterns of German messages; switched off since 22 December 2026 | no, switched off | [`ml/message-model-card.json`](ml/message-model-card.json) |

Training is in Python (`ml/`), inference in TypeScript (`src/lib/model/`). Parity tests check that the TypeScript code reproduces reference outputs generated by the Python side.

The code is open source (MIT). The models are free for non-commercial use ([CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)); [LICENSE.md](LICENSE.md) lists their files.

## Privacy

- Screenshots and QR codes are read in the browser; only the extracted text or link is sent for the check.
- To check a link, Mailharpoon contacts the page itself. Deep checks also send the domain or address to third-party services (reputation, threat lists, registration and certificate data, DNS). The `fast` check sends nothing.
- Before a message reaches an AI model, phone numbers, email addresses, IBANs and card numbers are removed. Names and street addresses are not removed. With the AI layer on, the redacted message goes to the chosen AI provider.
- Checked links and messages are not stored. Of a link rated dangerous, only its domain and the imitated brand are counted for the warnings list, without storing the address of the person who checked it.
- For rate limits, the website keeps the caller's IP address in the memory of the server instance for a short time (about ten minutes of counting; one hour for the contact form). The agent endpoint counts a shortened hash of it instead, salted when Redis is configured.

Full text: [privacy policy](https://mailharpoon.vercel.app/en/datenschutz).

## Development

```bash
npm test             # tests, incl. Python/TypeScript parity and the SSRF guards
npx tsc --noEmit     # type check
npm run lint
npm run build
```

CI runs all four on every pull request. Code, comments and commit messages are in English; every interface text exists in German and English (`src/i18n/`).

How to contribute: [CONTRIBUTING.md](CONTRIBUTING.md). All documents and the terms we use: [docs/README.md](docs/README.md).

Security problems: please do not open a public issue; see [SECURITY.md](SECURITY.md).

## For site operators

To test and train its detection, Mailharpoon opens public web addresses: links that third-party phishing feeds report and home pages of genuine websites. The genuine ones come from Google's Chrome UX Report and from [our list of pages on hosting platforms](scripts/data/legit-platform-pages.txt).

- **How to recognise the visits:** they name themselves in the user agent with `mailharpoon-collector/1.0`, a link to this repository and our contact page. No visit logs into a page, fills in a form or follows a link on it.
- **Genuine websites:** only the home page, at most once in 30 days. Before that we read `robots.txt` (for `mailharpoon`, `mailharpoon-collector`, all programs, `CCBot`, `GPTBot` and `Google-Extended`) and reservations against text and data mining (TDMRep, `ai.txt`, `noai`). A captcha, a paywall or a refusal ends the visit.
- **Reported links** are opened even if `robots.txt` disallows it, because fraudsters could otherwise lock us out. Well-known websites that have apparently been abused are treated like genuine ones.
- **Checks that people start** on the website, and the scripts in this repository when somebody runs them, look like an ordinary browser visit, because many phishing pages hide from visitors that identify as scanners.

What we store and how to object is described in sections 9 and 10 of the [privacy policy](https://mailharpoon.vercel.app/en/datenschutz). If a visit reached your site in error, or you have a question about it, please write to us through the [contact form](https://mailharpoon.vercel.app/en/kontakt) with the topic "Something else" and name the address and the time.

## License and attribution

- **Code:** open source under the [MIT license](LICENSE.md).
- **Models:** all shipped models, the small test model and their parity files are free for non-commercial use under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). [LICENSE.md](LICENSE.md) lists the files. **Commercial use of the models is not covered.**
- Several of the supported threat-list services are non-commercial or require a commercial licence. Check each service's terms before commercial use; `.env.example` lists them.
- Our licence covers only our own rights in the model files, not the training data. The domain, platform and page models were trained partly on third-party feeds under their own terms, which may restrict use; their licence status is not cleared. See the model cards.
- Attribution for third-party data and software: [NOTICE.md](NOTICE.md).

Older documents: [docs/archiv/](docs/archiv/).
