# Architektur von Mailharpoon: der heutige Stand

Stand: Code auf `main` bei Commit `54d71ce` (16.12.2026). Verfasst vom Software-Architekten des Teams.

Diese Datei beschreibt, wie Mailharpoon heute gebaut ist: welche Teile es gibt, wie sie
zusammenhängen, was wo läuft und was eine Prüfung an Zeit und Abfragen braucht. Sie enthält
noch keine Vorschläge für Umbauten. Jede Aussage nennt die Stelle im Repository. Zahlen stammen
aus dem Repository oder aus lokalen Messungen vom 15. und 16.12.2026, jeweils mit dem Stand,
auf dem gemessen wurde; was nicht gemessen wurde, steht als „nicht gemessen“ da.

Lokale Messumgebung: Linux-Container mit 4 CPU-Kernen, Node 22.23.5, ohne eigene
DNS-Auflösung nach außen. Deshalb sind gründliche Prüfungen (mit Netzwerk) dort nicht gemessen,
sondern auf einer Vorschau-Bereitstellung (Abschnitt 3).

## 1. Überblick in einem Bild

```
                 Browser (Seiten, OCR und QR lokal im Browser)
                         │  POST /api/scan (NDJSON-Stream)
                         ▼
 KI-Agenten ──► /api/mcp ──► MCP-Server ──┐       eine Next.js-15-App,
 Link-Wächter ─┘ (HTTP)    stdio-Server ──┤       ausgeliefert als Funktionen
                                          ▼
                              runScan / runMessageScan            src/lib/scan.ts
                     ┌───────────────┼────────────────────┐      src/lib/scan-message.ts
             ohne Netz          mit Netz               optional
        Adresse, Marke,     Seite, Browser, Intel,    KI-Schicht,
        Domain-Modell,      Ruf, Netzwerk/TLS         visuelle Markenprüfung
        Plattform-Modell         │
                                 ▼
               sicherer Abruf src/lib/net  ─►  fremde Seiten und Dienste
                         │
                         ▼
                 Fusion src/lib/analyzers/fusion.ts  ─►  Wert 0–100, Urteil, Gründe

 Offline: ml/ (Python) ─► Export nach src/lib/model/*.json ─► Inferenz in TypeScript
 GitHub Actions: CI, Wochentest, News, Feed-Archiv, Jobs des privaten Daten-Repositorys
```

## 2. Die Teile

### 2.1 App und Seiten

- Next.js 15.5.28 mit App Router, React 19.1, Tailwind 4 (`package.json`).
- Seiten unter `src/app/[locale]/` in Deutsch und Englisch: Startseite mit Scanner, Ratgeber
  (`[slug]`), Methodik, News mit Feed, MCP-Seite, Kontakt, Impressum, Datenschutz. Texte in
  `src/i18n/de.ts` und `src/i18n/en.ts`.
- Startseite und News werden alle 10 Minuten neu erzeugt (Build-Ausgabe, Spalte
  „Revalidate“), der News-Feed alle 15 Minuten.
- QR-Codes (jsQR) und Texterkennung (Tesseract.js, `src/lib/ocr-browser.ts`) laufen im Browser.
  Das Bild verlässt das Gerät nicht. Die Tesseract-Dateien liegen unter `public/tesseract/`
  (16 MB) und werden von `scripts/copy-tesseract.mjs` bei Installation und Build kopiert.
- Sicherheits-Header und CSP in `next.config.ts`.

### 2.2 API-Routen

| Route | Zweck | Laufzeitgrenze | Fundstelle |
| --- | --- | --- | --- |
| `POST /api/scan` | Link- oder Nachrichtenprüfung für die Website, Antwort als NDJSON-Stream (vorläufiges Urteil nach jeder Schicht) | 60 s | `src/app/api/scan/route.ts` |
| `GET /api/scan` | Version und ob die KI-Schicht aktiv ist | 60 s | dieselbe Datei |
| `/api/mcp` | MCP-Server über Streamable HTTP, zustandslos | 60 s | `src/app/api/mcp/route.ts` |
| `POST /api/contact` | Kontaktformular, Versand per E-Mail-Dienst | Standard | `src/app/api/contact/route.ts`, `src/lib/contact.ts` |

### 2.3 Ablauf einer Link-Prüfung

`runScan` in `src/lib/scan.ts` steuert die Schichten. Zuerst wird ein umgeschriebener Link
eines Mail-Gateways entpackt (`src/lib/analyzers/unwrap.ts`). Dann:

| Schicht | Datei | Netz | Zeitgrenze in `scan.ts` | Startet |
| --- | --- | --- | --- | --- |
| Adresse und Domain-Modell (`lexical`) | `analyzers/lexical.ts`, `domain-model.ts`, `platform.ts` | nein | keine | sofort |
| Marke (`brand`) | `analyzers/brand.ts`, `brand-kb.ts` | nein | keine | sofort |
| Ruf (`reputation`): Tranco, RDAP, crt.sh | `analyzers/reputation.ts` | ja | 9 s | sofort |
| Netzwerk und TLS (`network`) | `analyzers/network.ts` | ja | 9 s | sofort |
| Seite (`page`) | `analyzers/page.ts` über `net/safe-fetch.ts` | ja | 14 s | sofort |
| Warnlisten (`intel`): OpenPhish, Quad9, Web Risk oder Safe Browsing, URLhaus | `analyzers/intel.ts`, `net/doh.ts` | ja | 6 s | nach `page` (prüft auch die Zieladresse) |
| Browser (`render`) | `analyzers/render.ts`, `render/browser.ts`, `net/egress-proxy.ts` | ja | 24 s | nach `page` |
| Seitenmodell (`pagemodel`) | `analyzers/page-model.ts` | nein | keine | nach `page` und `render` |
| Ziel nach Weiterleitungen (`redirect`) | in `scan.ts` | nein | keine | nach `page` |
| KI-Schicht (`ai`), optional | `analyzers/ai.ts`, `ai/providers.ts` | ja | 22 s | nach allen anderen |
| Visuelle Markenprüfung (`visual`) | `analyzers/visual.ts` | nein | keine | nach `ai` |

Eine Schicht, die ihre Zeitgrenze überschreitet, meldet `error` mit `timeout` und zählt nicht
als „geprüft“ (`timedOut` in `scan.ts`). Fehlt ein Schlüssel, meldet die Quelle `skipped`
(`intel.ts`).

Die Fusion (`fuse` in `analyzers/fusion.ts`) addiert die gewichteten Signale zu einem Wert von
0 bis 100 und leitet daraus „sicher“, „verdächtig“ oder „gefährlich“ ab. Ein bestätigter Treffer
auf einer Warnliste setzt das Urteil auf „gefährlich“ (`override` in `intel.ts`).

Danach prüft `withEvidence` in derselben Datei, ob genug geprüft wurde, um „sicher“ zu sagen.
„Sicher“ bleibt nur stehen, wenn

- der Inhalt der Seite gelesen wurde (`pageRead`: Antwort mit Status 2xx und ein Dokument, das
  etwas zeigt, im Abruf oder im Browser), oder
- der Ruf die Seite ohne ihren Inhalt entlastet (`clearedByReputation`: sehr bekannte Domain oder
  offizielle Domain einer bekannten Marke). Das gilt nicht für einen Link, der die Adresse einer
  anderen Seite mitträgt und dessen Seite nicht gelesen wurde (`analyzers/forwarding.ts`).

Sonst lautet das Urteil „Keine Aussage möglich“ (`unknown`), ohne Wert. „Verdächtig“ und
„gefährlich“ bleiben, wie gefunden. Das gilt für Website, Bericht und MCP-Server gleichermaßen
(`scan.ts`, `mcp/check.ts`). `fuse` selbst ist unverändert; der Wochentest misst weiter dessen
Wert an den Schwellen. Die Gründe im Bericht kommen aus `src/lib/checks.ts` und `src/lib/signal-text.ts`.

### 2.4 Nachrichtenprüfung

`runMessageScan` in `src/lib/scan-message.ts`: Inhaltsregeln, Absenderprüfung,
Wortlautmodell, dann höchstens 3 Links (`MAX_SCANNED_LINKS`) parallel durch `runScan`, jeweils
ohne Browser und ohne KI. Danach optional die KI-Schicht auf dem geschwärzten Text.

### 2.5 Sicherer Abruf und Egress

- `src/lib/net/safe-fetch.ts`: löst jeden Host einmal auf, lehnt private und reservierte
  Adressen ab, bindet die Verbindung an die geprüfte IP, prüft jede Weiterleitung neu. Grenzen:
  6 Weiterleitungen, 1,5 MB Inhalt, 9 s je Abruf, Verbindungsaufbau 4 s.
- `src/lib/net/egress-proxy.ts`: lokaler Weiterleitungs-Proxy für den Browser. Je Prüfung ein
  eigener Proxy, höchstens 160 Verbindungen und 25 MB. Der Browser löst keine Namen selbst auf
  (`--host-resolver-rules` in `render/browser.ts`).
- `src/lib/net/doh.ts`: DNS über HTTPS zu Quad9 (gefilterter und ungefilterter Resolver im
  Vergleich).
- Anfragen an feste, im Code stehende Dienste (OpenPhish-Feed, Redis, KI-Anbieter, E-Mail-Dienst,
  News-Feeds) laufen über das normale `fetch`. Adressen, die ein Nutzer oder eine geprüfte
  Seite liefert, laufen über `safe-fetch.ts` oder den Egress-Proxy.

### 2.6 MCP-Server

- Zwei Werkzeuge, `check_url` (`fast` oder `deep`) und `check_message`
  (`src/lib/mcp/server.ts`, `src/lib/mcp/check.ts`).
- `fast` nutzt nur `lexical`, `brand` und die gebündelte Tranco-Liste, ohne eine Anfrage nach
  außen (`fastLayers` in `check.ts`). `deep` ruft `runScan` auf, also dieselbe Pipeline wie die
  Website.
- Die Entscheidung `allow`, `ask` oder `deny` und die Liste übersprungener Prüfungen entstehen in
  `src/lib/mcp/agent-verdict.ts`. Das Urteil „Keine Aussage möglich“ wird nie zu `allow`, sondern
  immer zu `ask`; bei Nachrichten ebenso (`messageDecision` in `mcp/check.ts`).
- Zwei Wege: HTTP unter `/api/mcp` (je Anfrage eine neue Server-Instanz) und stdio über
  `scripts/mcp-stdio.mts` für den eigenen Rechner.
- Schlüssel und Kontingente: `src/lib/mcp/keys.ts`, `src/lib/mcp/limits.ts`, Verwaltung mit
  `scripts/mcp-keys.mts`. Mit Redis gelten Grenzen über alle Instanzen, ohne Redis je Instanz
  (README, Abschnitt „MCP server for AI agents“).

### 2.7 Link-Wächter für Claude Code

- `integrations/claude-code/`: ein Hook (`hooks/hooks.json`) vor `WebFetch`, `Bash` und allen
  MCP-Werkzeugen. Das Skript `scripts/guard.mjs` (753 Zeilen, ohne Abhängigkeiten) liest die
  Adressen aus dem Aufruf und fragt den MCP-Server über HTTP.
- Je Link zuerst `fast`; nur wenn das Ergebnis `ask` lautet, folgt `deep` (`verdictFor` in
  `guard.mjs`). Zeitgrenzen 8 s und 70 s, Hook-Grenze 120 s. Saubere Urteile werden 15 Minuten
  in einer Datei des Nutzers gemerkt.
- Standardadresse ist der gehostete Dienst; `MAILHARPOON_URL` zeigt auf einen eigenen Betrieb.
- Der Bash-Teil ist eine Komfortschicht, keine Sicherheitsgrenze
  (`integrations/claude-code/README.md`).
- Ausgeliefert als Plugin über `.claude-plugin/marketplace.json` und
  `integrations/claude-code/.claude-plugin/plugin.json`.

### 2.8 Modelle

Training in Python unter `ml/`, Export als JSON nach `src/lib/model/`, Inferenz in reinem
TypeScript. Die Paritätstests vergleichen die TypeScript-Merkmale und -Wahrscheinlichkeiten mit
Referenzdateien, die die Python-Seite erzeugt (`src/lib/__tests__/parity.test.ts`,
`page-parity.test.ts`, `page-text.test.ts`, `message-model.test.ts`).

| Modell | Datei | Größe | Training | Wirkt im Urteil | Kennzahl laut Modellkarte (Klassifikator allein) |
| --- | --- | --- | --- | --- | --- |
| Domain-Modell | `domain-model.json` | 853 KB | `ml/train.py`, 495.027 Zeilen | ja (`lexical`) | ROC-AUC 0,868 auf 1.935 neuen Phishing-Domains gegen 20.000 Tranco-Domains, Prüfung 30.11.2026 (`ml/model-card.json`) |
| Plattform-Modell | `platform-model.json` | 519 KB | `ml/train_platform.py`, 22.624 Zeilen | ja (`lexical`) | ROC-AUC 0,935 auf 934 Phishing- und 1.897 echten Seiten (`ml/platform-model-card.json`) |
| Seitenmodell | `page-model.json` | 238 KB | `ml/train_page.py`, 15.001 Zeilen | ja (`pagemodel`) | ROC-AUC 0,995 auf Zenodo (836 Phishing, 1.081 echt), 0,964 auf frischen Seiten (352 Phishing, 487 echt) (`ml/page-model-card.json`) |
| Seitentext-Modell | `page-text-model.json` | 1,22 MB | `ml/train_page_text.py`, 169.053 Zeilen | nein: Anteil 0 (`PAGE_TEXT_MIX = 0` in `analyzers/page-text-model.ts`) | ROC-AUC 0,9675 auf 7.636 Phishing- und 8.984 echten Seiten (`ml/page-text-model-card.json`) |
| Wortlautmodell (Deutsch) | `message-model.json` | 1,06 MB | im Daten-Repository, 14.115 Zeilen | ja (`wording`), Lizenz CC BY-NC 4.0 | ROC-AUC 0,997 im zeitlich getrennten Test, 1.880 Zeilen (`ml/message-model-card.json`) |

Die Kennzahlen stammen aus verschiedenen Tests und gelten für den Klassifikator allein. Sie sind
untereinander nicht vergleichbar und sagen nichts über das Urteil der App. Beispiel: Laut
derselben Modellkarte stuft die App mit dem Wortlautmodell 81 % von 389 deutschen Phishing-Mails
mindestens als verdächtig ein, ohne das Modell 45 % (Messung vom 30.11.2026, mit Inhalts- und
Absenderprüfung, ohne KI und Linkabruf; `ml/message-model-card.json`, Feld
`evaluation_in_mailharpoon`: `with_wording_layer` 0,81, `today` 0,45). Gefährlich stuft sie
45 % ein. Die ROC-AUC von 0,997 ist also nicht die Leistung der App.

Dazu gebündelte Daten in `src/lib/data/`: Markenwissensbasis aus Wikidata `brand-kb.json`
(3,77 MB), Tranco-Liste der ersten 100.000 Domains `tranco-top100k.json` (1,46 MB), Marken,
Plattform-Betreiber und Wortlisten (je unter 6 KB).

### 2.9 Grenze zum Daten-Repository

- Das private Daten-Repository enthält Rohdaten mit echten Phishing-Links und -Nachrichten, die
  täglich trainierten Kandidaten und die Zeilen je Link aus den Messläufen. Dieses Repository
  enthält nur Merkmale, exportierte Modelle, Modellkarten und zusammengefasste Messwerte
  (`ml/eval-history/`).
- Die Läufe dafür sind Workflows dieses Repositorys, die das Daten-Repository auschecken
  (`.github/workflows/private-jobs.yml`, `weekly-eval.yml`, `archive-feeds.yml`,
  `agent-eval.yml`). Ihre Ausgabe wird in das Daten-Repository geschrieben, nicht ins Log.
- Für den Betrieb wird das Daten-Repository nicht gebraucht. Ein neues Modell kommt nur über
  einen Commit nach `src/lib/model/` in den Dienst.

### 2.10 Workflows

| Workflow | Auslöser | Was er tut | Grenze |
| --- | --- | --- | --- |
| `ci.yml` | Push auf `main`, jeder Pull Request | Tests, Typprüfung, Lint, Build; kein Python | 20 min |
| `weekly-eval.yml` | montags 05:00 UTC | Wochentest ohne KI und Warnlisten, schreibt Zeilen und Zusammenfassung ins private Daten-Repository; nach `ml/eval-history/` per geprüftem Pull Request | 45 min |
| `private-jobs.yml` | täglich 07:15 UTC (Domain-Modell), sonntags 03:00 UTC (Nachrichtendaten) | führt Skripte des Daten-Repositorys aus | 180 min |
| `archive-feeds.yml` | täglich 06:30 UTC | archiviert den Phishing-Feed im Daten-Repository | 10 min |
| `news.yml` | alle 3 Stunden | Zwei Jobs: `summarise` schreibt die Zusammenfassungen mit einem lokalen offenen Modell auf der CPU (mit Caches, nur Leserecht) und gibt das Ergebnis als Artefakt weiter; `store` (Schreibrecht, kein Cache, keine Installation) prüft die Datei mit `scripts/check-news-summaries.mjs` und pusht sie auf den Zweig `news-data`, nur von `main` | 150 min (`store` 10 min) |
| `news-models.yml` | von Hand, Push auf `claude/**` | vergleicht Modelle für die News | 120 min |
| `page-text-eval.yml` | von Hand, Push auf `claude/**` | Livetest des Seitentext-Modells | 120 min |
| `agent-eval.yml` | von Hand | Vergleich eines Agenten mit und ohne Mailharpoon | 120 min |

### 2.11 Hosting und fremde Dienste

Die App läuft als eine Vercel-Bereitstellung (README, „Stack“). Der Browser für `render` ist
dort `@sparticuz/chromium` (67 MB im Paket), lokal ein installiertes Chrome
(`render/browser.ts`). Auf Vercel startet jede Prüfung einen eigenen Browser, lokal teilen sich
die Prüfungen einen.

| Dienst | Wofür | Schlüssel oder Schalter | Wenn er ausfällt |
| --- | --- | --- | --- |
| Geprüfte Seite selbst | `page`, `render`, `network` | nein | Schicht meldet Fehler oder „nicht aufgelöst“; die Prüfung läuft weiter |
| OpenPhish-Feed (GitHub) | `intel`, Startseite, Trendliste | nein; abschaltbar mit `OPENPHISH_ENABLED=0` (`src/lib/feeds.ts`), dann an allen drei Stellen weder abgefragt noch genannt | Quelle `error`; der Feed wird 30 min im Speicher gehalten |
| Quad9 (DoH) | `intel` | nein | Quelle `error`, kein Signal |
| Google Web Risk oder Safe Browsing | `intel` | ja | ohne Schlüssel `skipped`, bei Fehler `error` |
| URLhaus | `intel`, Trendliste | ja | ohne Schlüssel `skipped` |
| IANA-RDAP-Liste, Registries, rdap.org | `reputation` (Domain-Alter) | nein | `rdapNote: failed`, kein Alterssignal |
| crt.sh | `reputation` (erstes Zertifikat), nur außerhalb der Tranco-Liste | nein | `ctNote: failed` |
| ipwho.is | `network` (Hoster, Land) | nein | kein ASN im Bericht |
| KI-Anbieter (Claude, eigenes Modell oder Klassifikator) | `ai`, `visual` | je nach Anbieter | Schicht `error`, Urteil ohne KI |
| Upstash Redis | Trendliste, MCP-Schlüssel und -Grenzen | ja | Trends werden nicht gezählt; MCP nutzt Grenzen je Instanz |
| Zweig `news-data` (GitHub) | News-Zusammenfassungen | nein | Meldungen ohne Zusammenfassung |
| E-Mail-Dienst (Resend) | Kontaktformular | ja | Kontaktformular schlägt fehl |
| GitHub Actions | Wochentest, News, Datenjobs | – | Messwerte und News veralten; der Dienst läuft weiter |
| Vercel | die ganze App | – | Website und MCP-Server sind nicht erreichbar |

## 3. Zahlen

| Was | Wert | Quelle, Datum |
| --- | --- | --- |
| Tests | 1.119 in 33 Dateien, alle bestanden, 39 s, darunter Fälle mit echtem Chromium (`render-browser.test.ts`; ohne Chrome werden sie übersprungen). Am 15.12. auf `c184287`: 850 in 26 Dateien, 8,7 s | lokal, 16.12.2026, `54d71ce` |
| Typprüfung, Lint | fehlerfrei; Lint 4,5 s | lokal, 15.12.2026, `c184287` |
| Produktions-Build | 47 s, fehlerfrei | lokal, 15.12.2026, `c184287` |
| JavaScript der Startseite beim ersten Laden | 138 KB | Build-Ausgabe, 15.12.2026, `c184287` |
| Code unter `src/` | 18.976 Zeilen ohne JSON-Dateien (22.152 mit); Prüfschichten in `src/lib/analyzers` 3.517 Zeilen; Python unter `ml/` 1.372 Zeilen | `wc -l`, 16.12.2026, `54d71ce` |
| Schnelle Prüfung (`fast`), je Aufruf | Median 0,8 ms, 95 % unter 2,8 ms; Ausreißer bis 339 ms. 8 verschiedene Adressen, je 50 Mal, drei Läufe: Die Werte gelten für wiederholte, schon geladene Eingaben, nicht für viele verschiedene Adressen | lokal, 15.12.2026, `c184287`, `checkUrl` direkt aufgerufen, ohne HTTP |
| Schnelle Prüfung, Kaltstart | 0,74 bis 1,48 s zum Laden der Module, erster Aufruf 30 bis 44 ms, Speicher 247 bis 270 MB | dieselbe Messung |
| Gründliche Prüfung, Laufzeit | 6 Prüfungen, einzeln in der Tabelle unten. Die KI-Schicht hatte in keiner davon ein Ergebnis (abgeschaltet oder ohne Ergebnis). Nur harmlose Seiten; Phishing-Seiten und langsame Seiten nicht gemessen. Mit der Angabe „usually 5–40 s“ im README (mit KI) nicht vergleichbar | Vorschau-Bereitstellung, 15.12.2026, Code-Stand `c184287` |
| Zeitbudget einer gründlichen Prüfung im ungünstigsten Fall | 14 s (`page`) + 24 s (`render`) + 22 s (`ai`) = 60 s, gleich `maxDuration` | `scan.ts`, `api/scan/route.ts` |
| Anfragen nach außen je gründlicher Link-Prüfung, ohne Browser | 6 bis 23 HTTP- und TLS-Anfragen plus 5 DNS-Abfragen; aus dem Code gezählt, nicht gemessen | siehe unten |
| Anfragen des Browsers je Prüfung | nicht gemessen; begrenzt auf 160 gleichzeitige Verbindungen und 25 MB | `egress-proxy.ts` |
| Wochentest, letzter Lauf | Schwelle 70: 87 % erkannt, 2 % Fehlalarme, je 100 Links; Plattform-Seiten 6,3 % mindestens verdächtig, 1,1 % gefährlich (174 Seiten) | `ml/eval-history/2026-12-14.json` |
| Wochentest, alle Läufe mit 100 + 100 Links (6 Läufe, 04.11. bis 14.12.2026) | Schwelle 70: erkannt 83 bis 91 %, Fehlalarme 2 bis 8 % | `ml/eval-history/` |

Die 6 gründlichen Prüfungen auf der Vorschau, nacheinander, 15.12.2026:

| Weg | Ziel | Prüfzeit (`durationMs` bzw. `duration_ms`) | davon Browser |
| --- | --- | --- | --- |
| `/api/mcp`, `deep` | example.com | 4,3 s (erster Aufruf, vermutlich mit Kaltstart) | lief, Dauer nicht ausgegeben |
| `/api/mcp`, `deep` | github.com/login | 2,4 s | lief, Dauer nicht ausgegeben |
| `/api/scan`, KI aus | github.com/login | 2,7 s | 2,3 s |
| `/api/scan`, KI aus | example.com | 1,2 s | 1,0 s |
| `/api/scan`, KI-Schicht ohne Ergebnis | github.com/login | 2,3 s | 2,0 s |
| `/api/scan`, KI-Schicht ohne Ergebnis | httpbin.org/delay/30 (sollte langsam antworten, tat es nicht) | 1,1 s | 0,9 s |

Zählung der Anfragen je gründlicher Link-Prüfung einer gewöhnlichen, auflösbaren Domain (aus dem Code, ohne Browser; bei IP-Adressen und Plattform-Subdomains entfallen RDAP und Teile von `intel`):

| Schicht | Wenigstens | Höchstens | Wovon es abhängt |
| --- | --- | --- | --- |
| `page` | 1 | 7 | Weiterleitungen, höchstens 6 |
| `reputation` | 1 | 3 | RDAP-Liste im Speicher, crt.sh nur außerhalb der Tranco-Liste |
| `network` | 2 (TLS, ipwho.is) | 2 | dazu 5 DNS-Abfragen (Adresse, MX, NS, TXT, DMARC) |
| `intel` | 2 (Quad9) | 9 | OpenPhish-Feed im Speicher, Schlüssel für Web Risk und URLhaus, Zieladresse weicht ab |
| `ai` | 0 | 2 | KI an, zweiter Versuch bei Ablehnung |
| Summe | 6 | 23 | |

Eine Nachrichtenprüfung ruft für bis zu 3 Links dieselben Schichten ohne Browser und ohne KI
auf, dazu höchstens einen KI-Aufruf. Der Link-Wächter stellt je neuem Link 1 oder 2 Anfragen an
den MCP-Server.

## 4. Was das für Selbstbetreiber heißt

- **Ohne jeden Schlüssel lauffähig.** Ohne Schlüssel laufen alle Schichten außer Web Risk
  oder Safe Browsing, URLhaus, KI und visueller Markenprüfung; diese melden `skipped`.
  Die gebündelten Modelle und Daten reichen für `fast` ganz ohne Netz.
- **OpenPhish ist abschaltbar.** Wer den Feed nicht nutzen darf oder will, setzt
  `OPENPHISH_ENABLED=0` (`src/lib/feeds.ts`).
- **Chrome wird gebraucht**, sonst setzt `render` aus (`renderEnabled` in
  `render/browser.ts`). Mit `RENDER_DISABLED=1` lässt es sich abschalten.
- **Redis ist optional.** Ohne Redis zählen Grenzen je Prozess, Kontingente je Schlüssel
  gelten nicht, die Trendliste bleibt leer.
- **KI nach Wahl:** Claude, ein eigenes Sprachmodell hinter einer OpenAI-kompatiblen
  Schnittstelle oder ein eigener Klassifikator (`src/lib/ai/providers.ts`,
  `docs/ai-providers.md`).
- **Modelle trainieren** geht mit den Skripten unter `ml/` und öffentlichen Datensätzen. Die
  täglich gesammelten Daten und die Kandidaten des Teams liegen nicht offen.
- **Lizenz:** Das Wortlautmodell steht unter CC BY-NC 4.0, nicht unter MIT (`LICENSE.md`).
- **Ein vollständiger Klon ist groß** wegen der Git-Geschichte; `git clone --depth 1` reicht für den Betrieb. Siehe Schwäche 5.

## 5. Schwächen des Aufbaus

Hier stehen Schwächen, die den Aufbau betreffen. Jede hat eine Zahl oder ist als Vermutung
gekennzeichnet.

1. **Kein Zeitpuffer in der gründlichen Prüfung.** Die Zeitgrenzen der Schichten, die
   nacheinander laufen, ergeben im ungünstigsten Fall 60 s und damit genau die Laufzeitgrenze
   der Funktion (14 + 24 + 22 s). Der Browserstart ist in den 24 s enthalten.
2. **Ein Modell wird ausgeliefert, wirkt aber nicht.** Das Seitentext-Modell (1,22 MB) hat den
   Anteil 0 im Urteil. Das README spricht von drei Modellen, in `src/lib/model/` liegen fünf.
3. **Parität nur in eine Richtung abgesichert.** Die CI führt kein Python aus (`ci.yml`). Die
   Tests prüfen TypeScript gegen Referenzdateien, die die Python-Seite einmal erzeugt hat.
   Vermutung: Eine Änderung an `ml/*.py` ohne neue Referenzdatei bleibt in der CI grün.
4. **Der Wochentest ist zu klein, um Umbauten zu beurteilen.** 100 + 100 Links je Lauf; bei
   Schwelle 70 schwanken sechs Läufe um 8 Punkte bei der Erkennung und 6 Punkte bei den
   Fehlalarmen. Für den 07.12.2026 gibt es keinen Lauf in `ml/eval-history/`; die Ursache ist
   nicht geklärt. Die Zahlen vom 03.12.2026, die bis zum 16.12.2026 im README standen, stehen
   nicht in `ml/eval-history/`; das README nennt seither keine Messwerte mehr.
5. **Altlasten in der Git-Geschichte.** Bis zum 16.12.2026 lag unter `legacy/` der Altbestand
   der ersten Version, 183 MB in versionierten Dateien, darunter das v1-Modell zweimal (je
   31,9 MB) und ein Demo-GIF (87 MB). Der Ordner ist aus dem Arbeitsbaum entfernt (#41), bleibt
   aber in der Git-Geschichte. Ein vollständiger Klon lädt ihn deshalb weiter mit; ein flacher
   Klon (`git clone --depth 1`) enthält ihn nicht mehr. Die Größe eines Klons nach dem Entfernen
   ist nicht gemessen.
6. **Zustand liegt im Speicher der Instanz.** OpenPhish-Feed (30 min), RDAP-Liste, Browser und
   ohne Redis auch die Grenzen leben je Instanz. Vermutung: Auf Funktionen mit Kaltstart lädt
   jede neue Instanz den Feed neu und kostet die erste Prüfung Zeit. Nicht gemessen.
7. **Derselbe Feed an drei Stellen.** Der OpenPhish-Feed wird in `analyzers/intel.ts`,
   `threat-stats.ts` und `trends/external.ts` getrennt geladen, mit drei verschiedenen
   Zwischenspeichern (30 min, 1 h, 30 min). Der Schalter `OPENPHISH_ENABLED` in
   `src/lib/feeds.ts` gilt für alle drei Stellen; die drei Abrufe gibt es weiter.
8. **Die Version steht an fünf Stellen.** `0.1.0-beta` ist in `scan.ts`, `scan-message.ts`,
   `api/scan/route.ts`, `mcp/check.ts` und `analyzers/intel.ts` (`clientVersion`) fest
   eingetragen, getrennt von `package.json` (`0.1.0`).

## 6. Nicht geprüft und offen

- Laufzeit einer gründlichen Prüfung: nur 6 Prüfungen harmloser Seiten auf einer
  Vorschau-Bereitstellung gemessen (Abschnitt 3). Langsame Seiten, Phishing-Seiten, die KI-Schicht
  und Nachrichtenprüfungen sind nicht gemessen; ebenso die Zahl der Anfragen je Prüfung.
- Kaltstart der Funktionen auf Vercel: nicht getrennt gemessen. Chromium brauchte auf der
  Vorschau 0,9 bis 2,3 s je Prüfung, einschließlich Laden der Seite.
- Speicherbedarf und Größe der ausgelieferten Funktionen auf Vercel: nicht gemessen (lokal
  belegt `.next/server` 18 MB).
- Welche Umgebungsvariablen im gehosteten Dienst gesetzt sind, ist aus dem Repository nicht
  ersichtlich. Diese Beschreibung gibt den Code wieder, nicht die Konfiguration.
- Der Ablauf im Daten-Repository (Training, Auswahl der Kandidaten) ist hier nur an der
  Schnittstelle beschrieben.
