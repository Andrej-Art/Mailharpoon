# Phishing-MCPs im Vergleich mit Mailharpoon

Stand: 12. Dezember 2026. Messskripte: `scripts/bench-mcps/` und `scripts/eval-offline-url.mts`.

## Ergebnis in Kürze

- Von 19 untersuchten Open-Source-MCPs für Phishing-, Scam- und URL-Prüfung können nur **6** ohne fremden Dienst urteilen. Fünf davon prüfen URLs und wurden gemessen; das sechste bewertet nur E-Mail-Text. Die übrigen 13 leiten die URL an einen gehosteten Dienst oder an eine Sperrlisten-API weiter (Google Safe Browsing, PhishTank, urlDNA, preclick.ai, scamverify.ai und andere), oder sie laufen gar nicht.
- **Kein gemessenes MCP kommt an Mailharpoon heran, auch wenn Mailharpoon nur die URL sieht** und Seitenabruf, Browser, Registrierungsdaten, Threat-Listen und KI abgeschaltet sind. Bei frischen Phishing-Links erkennt Mailharpoon 90 % als mindestens verdächtig, die MCPs 0–9 %.
- Die MCPs sind Regelsammlungen mit wenigen Dutzend Regeln. Ihre Erkennung stützt sich vor allem auf „viele Bindestriche“ und „kein HTTPS“. Keines hat eine ernsthafte Evaluierung: eigene Beispielsätze mit 24 bis 56 Fällen, und in einem Fall wurde das Modell auf den Testdaten trainiert.
- Gewinnen lässt sich daraus wenig an Erkennung, aber einiges an **Produktideen für unser eigenes MCP**: Urteil als allow/ask/deny, die Aufgabe des Agenten als Eingabe, „nicht geprüft“ statt „sicher“, ein Hook, der die Prüfung erzwingt, sowie Prüfungen für Zahlungen und Wallets.

## Was gemessen wurde

Gleiche 2.219 URLs für alle Werkzeuge:

| Testsatz | Anzahl | Herkunft |
|---|---|---|
| Phishing, frisch | 500 | OpenPhish, zum ersten Mal gemeldet am 2.–12.12.2026, also nach dem Trainingsstand von Mailharpoons Domain-Modell (30.11.); eine URL pro Domain |
| Phishing, 2025 | 500 | PhreshPhish-Testsplit (Hugging Face, CC BY 4.0); die Labels wirken teils verrauscht (viele Blogspot-Seiten) |
| Legitim, Unterseiten | 500 | PhreshPhish benign, zu 91 % mit Pfad |
| Legitim, Startseiten kleiner Domains | 500 | Cisco Umbrella Rang 300.000+, nicht in Mailharpoons Top 100.000, nicht auf der Phishing.Database-Liste; enthält etwas Rauschen (Spam-Domains) |
| Legitim, Login-Seiten echter Marken | 45 | Google, Microsoft, PayPal, Amazon, DKB, ING, Sparkasse, Volksbank, DHL, ELSTER u. a. |
| Legitim, Seiten auf Hosting-Plattformen | 174 | `scripts/data/legit-platform-pages.txt` |

**Mailharpoon** lief nur mit den Prüfungen, die vor jedem Seitenabruf stattfinden: Domain-Modell, Plattform-Modell, URL-Heuristiken, Markenprüfung und Tranco-Rang. Die anderen Werkzeuge sehen ebenfalls nur die URL, der Vergleich ist also fair. Der vollständige Mailharpoon-Scan ist stärker, vor allem bei Plattformseiten.

**Die MCPs** liefen als unprivilegierter Nutzer ohne Netzwerk, jeweils mit ihren eigenen Schwellen für „verdächtig“ und „gefährlich“.

## Ergebnisse

Anteil „mindestens verdächtig / gefährlich“, nach den Schwellen des jeweiligen Werkzeugs:

| Werkzeug | Phishing frisch | Phishing 2025 | Legit Unterseiten | Legit Startseiten | Marken-Logins | Plattformseiten |
|---|---|---|---|---|---|---|
| **Mailharpoon (nur URL)** | **90 % / 67 %** | **58 % / 21 %** | 3 % / 0 % | 8 % / 1 % | 2 % / 0 % | 97 % / 2 % |
| ScamShield (Arjun7114) | 9 % / 1 % | 10 % / 0 % | 1 % / 0 % | 1 % / 0 % | 11 % / 0 % | 3 % / 0 % |
| scamgate | 8 % / 1 % | 6 % / 0 % | 3 % / 0 % | 0 % / 0 % | 36 % / 2 % | 2 % / 0 % |
| email-guard-mcp | 8 % / 0 % | 6 % / 0 % | 2 % / 0 % | 0 % / 0 % | 2 % / 0 % | 3 % / 0 % |
| scamcheck (Ctrlanmol) | 5 % / 0 % | 13 % / 0 % | 1 % / 0 % | 5 % / 0 % | 18 % / 0 % | 2 % / 0 % |
| hebrew-scam-shield | 0 % / 0 % | 1 % / 0 % | 0 % / 0 % | 0 % / 0 % | 0 % / 0 % | 0 % / 0 % |

Trennschärfe unabhängig von den Schwellen (frisches Phishing gegen alle 1.000 legitimen Unter- und Startseiten). „TPR bei 1 % FPR“ heißt: Anteil erkannter Phishing-Links, wenn höchstens 1 % der legitimen Seiten fälschlich anschlagen.

| Werkzeug | ROC-AUC | TPR bei 1 % FPR | TPR bei 5 % FPR | dasselbe ohne Kampagnen-Hosts¹ |
|---|---|---|---|---|
| **Mailharpoon (nur URL)** | **0,967** | **84 %** | **90 %** | AUC 0,945, 73 % / 83 % |
| hebrew-scam-shield | 0,895 | 35 % | 81 % | AUC 0,826, 24 % / 67 % |
| ScamShield | 0,892 | 39 % | 81 % | AUC 0,825, 31 % / 68 % |
| email-guard-mcp | 0,761 | 12 % | 55 % | AUC 0,750, 12 % / 52 % |
| scamcheck (Ctrlanmol) | 0,611 | 3 % | 6 % | AUC 0,539, 4 % / 9 % |
| scamgate | 0,546 | 6 % | 11 % | AUC 0,572, 8 % / 17 % |

¹ 206 der 500 frischen Phishing-Links stammen aus Massenkampagnen mit Hostnamen wie `mj0dn-y88-ugfc-a017d-06122026-aa.pages.dev`. Die Regel „viele Bindestriche“ trifft sie fast alle. Ohne diese Links sinkt die Trennschärfe der Regelsammlungen deutlich, die von Mailharpoon nur wenig.

Laufzeit: alle Werkzeuge unter 2 ms pro URL.

### Wie das zu lesen ist

- **Die Schwellen der MCPs sind viel zu vorsichtig.** ScamShield und hebrew-scam-shield haben durchaus Signal (AUC um 0,89), schlagen bei ihren eigenen Schwellen aber fast nie an. Ein Agent bekäme bei 90 % der Phishing-Links „sicher“ zu hören.
- **scamgate warnt bei echten Bank-Logins.** Die Regel „Seite fragt nach Zugangsdaten“ greift schon anhand der URL und stuft 36 % der echten Login-Seiten auf „ask“, darunter DKB, ING, comdirect, Bank of America und web.de. Erkennt aber nur 8 % des Phishings. Das ist das Gegenteil dessen, was ein Agent braucht.
- **Mailharpoons Schwäche ohne Seitenabruf sind Plattformseiten** (97 % mindestens verdächtig, 2 % gefährlich). Im vollständigen Scan gleicht das Seitenmodell das aus (gemessen am 3.12.: 7 % verdächtig, 2 % gefährlich).
- hebrew-scam-shield ist für hebräische Nachrichten gebaut, nicht für URLs. Es ist der Vollständigkeit halber dabei.

### Was Mailharpoon verpasst, und ob andere es fangen

45 der 500 frischen Phishing-Links bewertet Mailharpoon ohne Seitenabruf als „sicher“. Nur 5 davon erkennt irgendein MCP. Die verpassten Links zeigen eher, wo wir selbst nachlegen können:

- **Marke in der Subdomain, wenn die Marke nicht in unserer Liste steht:** `aramex.ey-track-au.com`, `pemulihanakun-gopay.cllcn.biz.id` (indonesisch „Kontowiederherstellung GoPay“), `usbank.news`. Bei `google.nextstepweb.org` steht die Marke zwar in der Liste, wird aber bewusst nur zusammen mit Phishing-Vokabular gewertet.
- **Verräterische Pfade:** `/wp-admin/.wp-languages/…php`, also versteckte Ordner in gekaperten WordPress-Seiten, sowie `/login-phone.php/login.php` und `/success-login/`.
- **Kurzlinks und Weiterleitungsdienste** (`tr.ee`, `to.lk`, `rbcode.net/v/…`): Hier entscheidet erst das Ziel, das der vollständige Scan aufruft.

## Die 13 gehosteten oder API-basierten MCPs

Sie wurden nicht gemessen. Ihre Hosts sind im Netzwerk dieser Sitzung gesperrt, und das Senden von 2.000 URLs an fremde Dienste sollte vorher abgestimmt werden. Am interessantesten für eine spätere Messung:

- **scamchecker.nl:** gehosteter Verbraucher-Prüfer für die Niederlande und Belgien mit offiziellem MCP-Eintrag unter eigener Domain. Er ist dem Mailharpoon-Konzept am nächsten.
- **PreClick / urlcheck.ai (cybrlab-ai):** gehosteter Scanner, der die Aufgabe des Agenten mit auswertet; 30–90 s pro Scan, 100 Prüfungen pro Tag ohne Schlüssel.
- **urlDNA, scamverify.ai, scamcheck.tech, phishclean:** gehostete Dienste mit Freikontingent.
- Der Rest sind dünne Hüllen um Google Safe Browsing, Web Risk, PhishTank oder VirusTotal. Sie sind nur so gut wie die jeweilige Sperrliste und bei frischem Phishing typischerweise zu spät.

**Sicherheitsauffälligkeiten**, wichtig falls Kunden fragen, warum nicht einfach eines davon:

- phishclean-mcp schickt Passwörter, JWTs und Quellcode im Klartext an den eigenen Server.
- Der lokale Proxy von scamverify lädt beliebige Bild-URLs, auch interne Adressen, und überträgt sie an scamverify.ai.
- phishtank-mcp sendet die geprüften URLs unverschlüsselt per HTTP.
- linkguard ist ein Klon, der URLs unter anderem Namen an preclick.ai weiterreicht.
- url-safety-validator nutzt Google Safe Browsing (nur nichtkommerziell erlaubt) in einem bezahlten Produkt und protokolliert Client-IPs.

## Was wir übernehmen sollten

Geprüft gegen den aktuellen Mailharpoon-Code, nach erwartetem Nutzen:

1. **Agenten-taugliches Urteil:** `allow` / `ask` / `deny` zusätzlich zum Score, mit kurzer Begründung auf Deutsch und Englisch, dem tatsächlichen Ziel nach Weiterleitungen und einem Feld `checks_skipped`. „Nicht geprüft“ darf nie als „sicher“ ankommen; dafür eigene Ausgänge wie `retry_later` (Idee von PreClick).
2. **Zwei Prüftiefen:** `fast` ohne Seitenabruf (unter 50 ms, die Werte oben) und `deep` mit Abruf und Browser (Sekunden). Ein Agent fragt erst schnell und nur bei „ask“ gründlich.
3. **Die Aufgabe des Agenten als Eingabe (`intent`):** „Ich soll ein Paket verfolgen“ und die Seite verlangt Kartendaten → höheres Risiko. Die Aufgabe darf das Risiko nur erhöhen, nie senken. Unsere Formularerkennung liefert die Grundlage schon.
4. **Erzwungene Prüfung per Hook:** scamgate liefert ein Claude-Code-Plugin mit einem Hook vor Werkzeugaufrufen, der jeden Browser- oder Fetch-Aufruf erst prüfen lässt. Für uns heißt das: ein Plugin, das Mailharpoon vor jedem Seitenaufruf des Agenten befragt. Da unsere URL-Prüfungen reines TypeScript sind, ginge eine schnelle Variante sogar lokal.
5. **Prompt-Injection in Nachrichten:** versteckter HTML-Text, unsichtbare Unicode-Tag-Zeichen und Richtungswechsel-Zeichen als eigenes Signal. Bisher prüft `INJECTION_RE` nur Seiten-HTML, und das Wortlautmodell entfernt Zero-Width-Zeichen, ohne sie zu werten.
6. **Neue Inhaltsregeln:** Seed-Phrase und Wallet-Connect (fehlen im Lexikon), „neue Bankverbindung / geänderte IBAN“ für Rechnungsbetrug, auf Deutsch und Englisch.
7. **Verteilung:** offizielle MCP Registry unter eigenem Domain-Namespace, Smithery, Glama, ein Ein-Klick-Paket für Claude Desktop. Beobachtete Preise: 0,005–0,02 $ pro Prüfung per x402 sowie Abos um 19 $ pro 1.000 Prüfungen.
8. **Testdaten:** dnstwist-Varianten (Bitsquatting, Vokaltausch u. a.) für unsere Markenprüfung. Später ggf. ein Bericht „Doppelgänger Ihrer Domain“ für Firmenkunden.

## Grenzen dieser Messung

- Nur URL-Prüfung. Mailharpoons vollständiger Scan und die gehosteten MCPs, die Seiten laden, sind nicht verglichen.
- Ein Messtag und je 500 Links pro Satz; ein Prozentpunkt entspricht 5 Links.
- Die legitimen Startseiten (Umbrella) und die PhreshPhish-Labels enthalten Rauschen. Das trifft alle Werkzeuge gleich.
- OpenPhish ist dieselbe Quellfamilie, mit der Mailharpoons Domain-Modell trainiert wurde, wenn auch aus einem späteren Zeitraum. Auf den unabhängigen PhreshPhish-Daten ist der Abstand kleiner, aber deutlich: AUC 0,825 gegen 0,59–0,70.
