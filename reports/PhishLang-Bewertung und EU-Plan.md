# PhishLang: Bewertung und EU-Plan für die KI-Schicht

Stand: 13. Dezember 2026. Grundlage:

- das Repository [UTA-SPRLab/phishlang](https://github.com/UTA-SPRLab/phishlang) (Stand 28.12.2024) mit Modell und Trainingsdaten;
- eine eigene Messung auf frischen Seiten aus [PhreshPhish](https://huggingface.co/datasets/zhanfwei-0226/phreshphish) (CC BY 4.0).

Den Text des Papers (arXiv 2408.05667) konnte ich aus dieser Umgebung nicht abrufen. Die Angaben zu Methode und Daten stammen deshalb aus dem Repository selbst, also aus Code, Daten und README.

## Ergebnis in Kürze

- **Das veröffentlichte PhishLang-Modell taugt für frische Seiten nicht.** Auf 3.000 Seiten von September bis Dezember 2025 erreicht es eine ROC-AUC von 0,621 bzw. 0,617. Das ist kaum besser als Raten. Mailharpoons eigenes Seitenmodell (63 Merkmale) erreicht 0,895. Das erste Ergebnis gilt für die veröffentlichte Vorhersage, das zweite für die Variante wie im Training. Auf den eigenen Trainingsdaten erkennt PhishLang 91 % bei 3 % Fehlalarmen. Das Modell funktioniert also, ist aber auf Phishing von 2019/2020 festgelegt.
- **Die Idee dahinter funktioniert.** Die Seite wird als Folge von Bausteinen gelesen: Titel, Überschriften, Links, Eingabefelder, Buttons, Skripte. Ein einfaches Modell auf genau dieser Darstellung, trainiert auf 11.150 PhreshPhish-Seiten von Juli 2024 bis September 2025, erreicht auf denselben 3.000 Testseiten:
  - ROC-AUC 0,942;
  - bei 1 % Fehlalarmen eine Erkennung von 50 % (Seitenmodell: 16 %);
  - bei 5 % Fehlalarmen eine Erkennung von 66 % (Seitenmodell: 43 %).

  Zusammen mit dem Seitenmodell steigt die Erkennung bei 1 % Fehlalarmen auf 59 %.
- **Übernehmen lohnt sich die Methode, nicht das Modell und nicht die Daten.** Das Repository hat keine Lizenz. Die Trainingsdaten sind alt, stark dupliziert und fast nur englisch. Frische, frei nutzbare Daten mit HTML gibt es mit PhreshPhish (rund 500.000 Trainingsseiten, CC BY 4.0).
- **Nachtrag (Abschnitt 8):** Auf dem vollen Datensatz trainiert, erreicht das Modell auf PhreshPhish 0,968. Auf Live-Seiten erzeugt es aber zu viele Fehlalarme. Es bleibt deshalb eingebaut, wird vorerst aber nicht beigemischt. Erst eigene Gegenbeispiele (kleine Websites, Plattform- und Login-Seiten, deutsche Seiten) machen es brauchbar.
- **Damit lässt sich die Claude-Schicht für Seiten teilweise ersetzen**: durch einen eigenen, kleinen Klassifikator, der in der EU auf einer CPU läuft. Die neue Schnittstelle ist dafür gebaut (`docs/ai-providers.md`).

## 1. Was PhishLang ist

PhishLang erkennt Phishing-Seiten am Quelltext, ohne Bilder und ohne externe Abfragen:

1. Ein Parser macht aus dem HTML eine Textfolge aus Bausteinen, zum Beispiel `TITLE: {"text": "chase online - identification"}`, `INPUT: {"type": "password", …}` oder `LINK: {…}`.
2. Ein kleines Sprachmodell (MobileBERT, 25 Mio. Parameter, 98 MB) liest diese Folge und gibt eine Phishing-Wahrscheinlichkeit aus.
3. Bei der Vorhersage werden die ersten 512 Tokens in überlappenden Fenstern zu je 128 Tokens gelesen. Das höchste Ergebnis zählt.

Dazu kommt ein gehärteter Parser gegen Täuschungen: Er entfernt versteckte Elemente, entwertet seltsame Formularziele und dekodiert Base64-Skripte. Das Repository beschreibt 20 Arten solcher Manipulationen.

## 2. Prüfung des Repositorys

| Punkt | Befund | Folge für uns |
| --- | --- | --- |
| Lizenz | Keine LICENSE-Datei. Das README nennt das Projekt „open-source“, räumt aber keine Rechte ein. Rechtlich sind damit alle Rechte vorbehalten. | Code, Modell und Daten nicht übernehmen. Für eine Nutzung die Autoren (UT Arlington) um Erlaubnis bitten. |
| Alter der Daten | Phishing-Seiten von Juli 2019 bis Oktober 2020 (Phishpedia-Datensatz), 281 Marken; vorn Outlook, PayPal und Office 365 | Die Angriffe von heute sehen anders aus: Telegram-Exfiltration, Wallets, Paketdienste, QR-Codes, Kits mit Bot-Schutz. |
| Duplikate | Nur 18 % der 29.048 Phishing-Seiten haben einen eigenen Textanfang. Die größte Gruppe identischer Seiten umfasst 3.715 Seiten. Die Daten wurden trotzdem zufällig aufgeteilt. | Die im Paper genannten Werte sind wahrscheinlich zu hoch, weil gleiche Kits im Training und im Test liegen. |
| Harmlose Seiten | 23.611 Startseiten bekannter Domains, Median 3.469 Wörter; Phishing-Seiten haben im Median 383 Wörter | Das Modell kann teils „Startseite gegen Login-Seite“ statt „echt gegen Fälschung“ gelernt haben. Echte Login-Seiten sind die schwierigen Fälle. |
| Training | Gekürzt auf 128 Tokens; gespeichert ist das Modell aus der letzten Runde der Kreuzvalidierung | Was nach den ersten rund 100 Wörtern steht, hat das Modell nie gesehen. |
| Sprache | Englisches Vokabular ohne Groß- und Kleinschreibung; etwa 1 % deutsche Phishing-Seiten | Für deutsche Seiten ungeeignet. |

## 3. Messung auf frischen Daten

**Testdaten:**

- 3.000 Seiten aus dem PhreshPhish-Testsplit (gesammelt September bis Dezember 2025): 1.367 Phishing, 1.633 harmlos.
- Sprachen: überwiegend Englisch, dazu Japanisch, Französisch und andere; nur wenige deutsche Seiten.
- Keines der Modelle wurde auf diesen Seiten trainiert.

**Verfahren:**

- **PhishLang:** veröffentlichtes Modell, Parser nach dem Original nachgebaut (geprüft am Format der mitgelieferten Daten). Fremder Code wurde nicht ausgeführt. Gemessen wurde zweimal:
  - wie im Training: ungehärteter Parser, nur die ersten 128 Tokens;
  - wie bei der veröffentlichten Vorhersage: gehärteter Parser, Fenster über die ersten 512 Tokens.
- **Mailharpoon-Seitenmodell:** so wie in der App, auf demselben HTML. Es wurde nicht auf PhreshPhish trainiert.
- **Tag-Text frisch:** PhishLangs Textdarstellung (gehärteter Parser) mit einem einfachen Modell, TF-IDF über Wörter und Wortpaare plus logistische Regression. Trainiert auf 11.150 Seiten aus dem PhreshPhish-Trainingssplit (Juli 2024 bis September 2025). Seiten von Hosts, die auch im Test vorkommen, wurden vorher entfernt. Das Training dauert auf einer CPU 30 Sekunden.

**Alle 3.000 Seiten:**

| Modell | ROC-AUC | Erkennung bei 1 % Fehlalarmen | bei 5 % Fehlalarmen | Erkennung bei Schwelle 0,5 | Fehlalarme bei Schwelle 0,5 |
|---|---|---|---|---|---|
| Mailharpoon-Seitenmodell | 0,895 | 16 % | 43 % | 43 % | 5 % |
| PhishLang, wie im Training (128 Tokens) | 0,617 | 8 % | 21 % | 23 % | 7 % |
| PhishLang, veröffentlichte Vorhersage (Fenster, gehärtet) | 0,621 | 0 % | 24 % | 62 % | 46 % |
| Tag-Text frisch (TF-IDF + log. Regression) | 0,942 | 50 % | 66 % | 65 % | 4 % |
| Seitenmodell + Tag-Text frisch (Mittel der Log-Odds) | 0,947 | 59 % | 71 % | 60 % | 1 % |
| Seitenmodell + PhishLang (Mittel der Log-Odds) | 0,752 | 21 % | 34 % | 56 % | 23 % |

**Nur Seiten, deren Textanfang im Training nicht vorkommt** (2.622 Seiten). Damit wird geprüft, ob das frische Modell nur bekannte Kits wiedererkennt:

| Modell | ROC-AUC | Erkennung bei 1 % Fehlalarmen | bei 5 % Fehlalarmen |
|---|---|---|---|
| Mailharpoon-Seitenmodell | 0,891 | 16 % | 42 % |
| Tag-Text frisch | 0,945 | 51 % | 70 % |

**Lernkurve des frischen Modells** (gleiche Testseiten):

| Trainingsseiten | ROC-AUC |
|---|---|
| 1.000 | 0,907 |
| 3.000 | 0,929 |
| 6.000 | 0,937 |
| 11.150 | 0,942 |

Insgesamt stehen 500.000 Trainingsseiten zur Verfügung. Die Kurve steigt noch.

**Grenzen der Messung:**

- Training und Test des frischen Modells stammen aus derselben Sammlung. Ein Teil des Vorsprungs kann an Eigenheiten dieser Sammlung liegen (unter den stärksten Merkmalen sind `miarroba` und `zenid`, also einzelne Hoster und Shop-Systeme). Das Seitenmodell dagegen sieht hier fremde Daten.
- Die Gegenprobe auf Mailharpoons eigenen Live-Daten fehlt noch: frische OpenPhish-Seiten, echte Login-Seiten von Banken und Marken, Seiten auf Hosting-Plattformen. Diese Umgebung darf beliebige Websites nicht abrufen. Der Workflow in GitHub Actions kann das.
- Deutsche Seiten sind zu wenige für eine belastbare Aussage: 74 Seiten, davon nur 9 harmlose. Die Tendenz ist trotzdem deutlich. Das frische Modell kann Deutsch nicht besser (ROC-AUC 0,52, gegenüber 0,77 beim Seitenmodell), weil im Training kaum deutsche Seiten vorkommen. Für Mailharpoon sind deutsche Trainingsseiten aus den eigenen Feeds deshalb Pflicht.
- Bei 1 % Fehlalarmen entscheiden 16 harmlose Seiten über die Schwelle. Die Werte schwanken deshalb um einige Punkte.

## 4. Was wir daraus ableiten

**Übernehmen:**

1. **Die Seite als Bausteinfolge lesen.** Diese Darstellung trägt viel Information und ergänzt die 63 Merkmale des Seitenmodells, statt sie zu wiederholen.
2. **Die Härtung gegen Täuschung:** versteckte Elemente entfernen, Base64-Skripte dekodieren, unsinnige Formularziele erkennen. Das bauen wir selbst nach, ohne fremden Code.
3. **Seiten in Fenstern lesen statt kürzen**, damit Login-Formulare weiter unten nicht verloren gehen.

**Besser machen als PhishLang:**

1. **Nach Zeit und nach Kit aufteilen**, nicht zufällig. Training auf älteren, Test auf neueren Seiten. Nahezu gleiche Seiten (gleicher Textanfang oder SimHash) kommen nur auf eine Seite der Aufteilung.
2. **Echte Login-Seiten als Gegenbeispiele** statt nur Startseiten. Sonst lernt das Modell „Login-Seite = Phishing“.
3. **Mehrsprachig mit deutschem Schwerpunkt**: ein mehrsprachiges Grundmodell und deutsche Phishing-Seiten aus Mailharpoons eigenen Feeds.
4. **Regelmäßig nachtrainieren.** Das alte Modell zeigt, wie schnell Phishing-Wissen veraltet. Die vorhandene wöchentliche Evaluation muss den Zeitpunkt des Nachtrainings bestimmen.
5. **Bewertung bei realistischen Anteilen**: Erkennung bei 1 % Fehlalarmen statt Genauigkeit bei halb Phishing, halb harmlos.

**Nicht übernehmen:** das MobileBERT-Modell, die Gewichte und die Daten (keine Lizenz, veraltet).

## 5. Woher die Daten kommen

| Quelle | Inhalt | Lizenz | Eignung |
|---|---|---|---|
| PhreshPhish (Hugging Face) | 498.255 Trainings- und 168.060 Testseiten mit HTML, Juli 2024 bis Dezember 2025 | CC BY 4.0, kommerziell nutzbar mit Namensnennung | Hauptquelle für das Training |
| Zenodo Phishing Website Dataset (8041387) | Seiten mit HTML, 2023 | CC BY 4.0 | wird schon für das Seitenmodell genutzt |
| Mailharpoons eigene Sammlung | frische Feed-Seiten, Tranco-Seiten, Plattformseiten, im privaten Datenrepository | eigene | zum Nachtrainieren und als Gegenprobe; deutscher Anteil |
| PhishLang-Daten | 2019/2020, dupliziert | keine Lizenz | nur mit Erlaubnis der Autoren; inhaltlich kaum nötig |

## 6. EU-Plan: jede Aufgabe ihr eigenes Modell

Die neue Schnittstelle (`src/lib/ai/providers.ts`, beschrieben in `docs/ai-providers.md`) legt pro Aufgabe fest, wer die zweite Meinung liefert. Claude ist nur noch eine von drei Möglichkeiten. Ohne Konfiguration bleibt alles wie bisher.

| Aufgabe | Empfohlenes Modell | Wo es läuft | Kosten |
|---|---|---|---|
| Seite: Inhalt | **Seitentext-Modell** auf der Bausteindarstellung (TF-IDF mit logistischer Regression, wenige MB, unter einer Millisekunde). Es läuft im Mailharpoon-Prozess selbst (`src/lib/analyzers/page-text-model.ts`), ohne eigenen Dienst: Die Seite verlässt den Server nicht. Später ein feinjustiertes mehrsprachiges Encoder-Modell (z. B. XLM-RoBERTa oder mDeBERTa-v3, beide MIT-Lizenz), falls es in der Messung besser ist. | im Mailharpoon-Server | keine zusätzlichen |
| Nachricht | **Eigener Nachrichten-Klassifikator**: Es gibt ihn bereits als GBERT-Modell (deepset/gbert-base, MIT-Lizenz, ONNX, 8 Bit, 110 MB) auf den privaten Zweigen. In der Messung schlägt er das öffentliche Wortmodell. Er muss nur noch in die Hauptlinie übernommen werden. | im Mailharpoon-Server oder auf einem CPU-Server in der EU | – |
| Seite: zweite Meinung mit Bild, nur bei unklaren Fällen | **Selbst betriebenes offenes Sprachmodell** mit Bildverständnis über vLLM, z. B. aus der Mistral-Small- oder der Qwen-VL-Reihe (Apache 2.0) | GPU-Server in der EU, z. B. Hetzner, OVHcloud, Scaleway, IONOS, STACKIT | GPU-Server, grob ab 200 € im Monat |
| Marke erkennen (visuelle Prüfung) | aus der Antwort des Sprachmodells oder des Klassifikators (`brand`); ob die Domain zur Marke gehört, entscheidet wie bisher die kuratierte Liste mit Wikidata | – | – |

Reihenfolge nach Nutzen und Aufwand:

1. Seitentext-Modell auf dem PhreshPhish-Trainingssplit trainieren (erledigt, siehe Abschnitt 8). Mailharpoons eigene deutsche Seiten kommen dazu, sobald die Workflows im privaten Datenrepository wieder laufen.
2. Gegenprobe in GitHub Actions auf frischen OpenPhish-Seiten, echten Login-Seiten und Plattformseiten (`.github/workflows/page-text-eval.yml`). Übernommen wird es nur, wenn die Fehlalarme bei echten Login- und Plattformseiten nicht steigen.
3. Im Prozess mit dem Seitenmodell mischen (`PAGE_TEXT_MIX`), statt einen eigenen Dienst zu betreiben. Die erste Gegenprobe spricht dagegen (Abschnitt 8): Die Beimischung bleibt aus, bis ein mit eigenen Seiten trainiertes Modell sie besteht. Die Schnittstelle `AI_PAGE=classifier` bleibt für ein späteres, größeres Modell.
4. Den vorhandenen GBERT-Nachrichtenklassifikator aus den privaten Zweigen übernehmen (`AI_MESSAGE=classifier` oder im Prozess).
5. Ein offenes Sprachmodell nur dann, wenn die Messung zeigt, dass es bei den verbleibenden unklaren Fällen noch etwas bringt.

Zur Einordnung: Ein allgemeines offenes Sprachmodell ist bei dieser Aufgabe nicht automatisch so gut wie Claude. Die kleinen, spezialisierten Modelle sind dagegen schneller, billiger und nach dieser Messung bei Seiten konkurrenzfähig. Ob sie Claude in der Gesamtbewertung ersetzen können, zeigt erst die Messung im Agent-Benchmark (`scripts/bench-agent/`) mit dem neuen Anbieter.

## 7. Datenschutz: was sonst noch in die USA geht

Ohne Claude verlassen noch folgende Daten die EU. Für reinen EU-Betrieb sind diese Punkte zu klären:

| Dienst | Was | Lösung |
|---|---|---|
| Google Safe Browsing | geprüfte URLs bzw. Hash-Präfixe, USA. Die kostenlose API ist außerdem nur für nicht-kommerzielle Nutzung freigegeben. | abschalten (Schlüssel leer lassen) oder durch EU-/CH-Listen ersetzen |
| Hosting (Vercel) | alle Anfragen | EU-Region wählen oder in der EU selbst hosten |
| Upstash Redis | Zähler, Trends, Schlüssel-Hashes | EU-Region oder eigenes Redis |
| ipwho.is | IP-Adresse der geprüften Seite | eigene GeoIP-Datenbank (z. B. DB-IP Lite, CC BY 4.0) |
| abuse.ch (URLhaus), Quad9 | URL bzw. Domain, Schweiz | Angemessenheitsbeschluss für die Schweiz; unkritisch |

Bei einem Wechsel des KI-Anbieters muss Abschnitt 5 der Datenschutzerklärung (`src/content/legal.ts`, deutsch und englisch) angepasst werden. Er nennt derzeit Anthropic und die Übermittlung in die USA.

## 8. Training auf dem vollen Datensatz und Gegenprobe auf Live-Seiten

Nachtrag vom 13. Dezember 2026.

**Training.** Das Seitentext-Modell (`src/lib/analyzers/page-text-model.ts`, Trainer `ml/train_page_text.py`) wurde auf der Hälfte des PhreshPhish-Trainingssplits trainiert. Seiten, deren Domain auch im Test vorkommt, blieben draußen, damit das Modell keine Domains auswendig lernt. Es blieben 169.053 Seiten, davon 89.279 Phishing. Das Modell hat 40.000 Begriffe, ist 1,2 MB groß und läuft im Mailharpoon-Prozess. Die Seite verlässt den Server also nicht.

**Test auf PhreshPhish** (16.620 spätere Seiten ab September 2025, Werte in `ml/page-text-model-card.json`):

| Teilmenge | Seiten | ROC-AUC | Erkennung bei 1 % Fehlalarmen | bei 5 % |
|---|---|---|---|---|
| alle | 16.620 | 0,968 | 71 % | 85 % |
| Englisch | 13.149 | 0,981 | 79 % | 93 % |
| Japanisch | 974 | 0,962 | 90 % | 90 % |
| Französisch | 488 | 0,864 | 32 % | 36 % |
| Deutsch | 350 (36 harmlos) | 0,58 | 26 % | 29 % |

**Gegenprobe auf Live-Seiten** (GitHub Actions, `.github/workflows/page-text-eval.yml`, 519 Links ohne KI und ohne Bedrohungslisten). Es wurden vier Gruppen gescannt: 150 frische OpenPhish-Links, 150 zufällige Tranco-Domains ab Rang 300.000, 174 echte Plattformseiten und 45 echte Marken-Logins. Anteil „mindestens verdächtig“:

| Variante | Phishing | Tranco | Plattform | Marken-Login | ROC-AUC |
|---|---|---|---|---|---|
| ohne Seitenmodell | 94 % | 23 % | 96 % | 7 % | 0,937 |
| Seitenmodell wie heute | 94 % | 11 % | 7 % | 4 % | **0,980** |
| Beimischung 25 % | 94 % | 11 % | 12 % | 4 % | 0,978 |
| Beimischung 50 % | 95 % | 14 % | 18 % | 4 % | 0,974 |
| nur Seitentext-Modell | 95 % | 25 % | 38 % | 4 % | 0,958 |

Allein, auf den Seiten, die beide Modelle lesen: Seitenmodell ROC-AUC 0,968, Seitentext-Modell 0,910. Bei einer Schwelle von 0,5 markiert das Seitentext-Modell 33 % der Tranco-Seiten und 35 % der Plattformseiten. Beim Seitenmodell sind es 6 % und 3 %.

**Entscheidung:** Das Modell bleibt eingebaut, wird aber **nicht beigemischt** (`PAGE_TEXT_MIX=0`, Standard). Jede Beimischung kostet auf echten Seiten mehr Fehlalarme, als sie an Erkennung bringt. Mit `PAGE_TEXT_MIX` lässt es sich jederzeit zum Messen einschalten.

**Warum der Unterschied?** Auf PhreshPhish schlägt das Seitentext-Modell das Seitenmodell (0,968 gegenüber 0,895 auf 3.000 Testseiten). Auf Live-Seiten ist es umgekehrt. Die harmlosen Seiten in PhreshPhish sind überwiegend Startseiten bekannter Websites. Kleine Websites, Plattformseiten (Formulare, Shops, Baukästen) und Login-Seiten kennt das Modell kaum. Es hat also gelernt, „große, gepflegte Website“ von „alles andere“ zu trennen. Das Seitenmodell wurde dagegen auf Mailharpoons eigenen Crawls nachjustiert, mit genau solchen Gegenbeispielen.

**Nächster Schritt:** Mit den eigenen Crawls neu trainieren. Dazu gehören die Tranco- und Plattformseiten, Marken-Logins und deutsche Phishing-Seiten aus dem privaten Datenrepository. Der Trainer nimmt weitere Dateien als zusätzliches `--train` an. Mit `MH_KEEP_PAGE_TEXT=1` behält der Scanner die Bausteine jeder Seite; das Crawl-Skript im Datenrepository muss sie dann nur noch mitschreiben. Voraussetzung: Die Workflows im privaten Datenrepository laufen wieder (Abrechnung bei GitHub, `DATA_REPO_TOKEN`). Dann prüft dieselbe Gegenprobe, ob sich eine Beimischung lohnt.

## Anhang: Reproduktion

Die Messung lief außerhalb des Repositorys, denn die Testseiten enthalten echte Phishing-Seiten und gehören nicht ins öffentliche Repository.

Der Ablauf:

1. PhreshPhish-Shards von Hugging Face laden: `test-000/001` für den Test, `train-000…002` für das Training.
2. Seiten mit fester Zufallszahl ziehen.
3. Bausteindarstellung erzeugen.
4. PhishLang-Gewichte als safetensors laden und Seiten bewerten. Fremder Code wurde nicht ausgeführt.
5. Seitenmodell über `pageFeatures` und `predictPage` bewerten.

Für die Übernahme als Workflow gehören diese Skripte ins private Datenrepository.
