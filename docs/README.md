# Dokumentation

Wegweiser durch die Dokumente von Mailharpoon. Den Einstieg für Außenstehende gibt das
[README](../README.md) im Wurzelverzeichnis (Englisch). Die Dokumente unter `docs/` sind auf
Deutsch.

## Was gilt heute

| Dokument | Inhalt |
| --- | --- |
| [`architektur.md`](architektur.md) | Aufbau der Software heute: Teile, Ablauf einer Prüfung, Modelle, Workflows, fremde Dienste, Schwächen. Mit Dateiverweisen |
| [`ai-providers.md`](ai-providers.md) | KI-Schicht: Anbieter je Aufgabe, Konfiguration, Schnittstellen für eigene Modelle, Datenschutz |
| [`../DESIGN.md`](../DESIGN.md) | Gestaltung der Website: Farben, Schrift, Komponenten (Englisch) |
| [`../CONTRIBUTING.md`](../CONTRIBUTING.md) | Wie man beiträgt: Befehle, Regeln, Pull Requests (Englisch) |
| [`../NOTICE.md`](../NOTICE.md) | Namensnennungen für fremde Daten und Software (Englisch) |
| [`../SECURITY.md`](../SECURITY.md) | Sicherheitsprobleme melden, Umfang und Regeln für Tests (Englisch) |
| [`../.env.example`](../.env.example) | Alle Umgebungsvariablen mit Erklärung |

## Weitere Dokumente im Repository

| Ort | Inhalt |
| --- | --- |
| [`../integrations/claude-code/`](../integrations/claude-code/README.md) | Link-Wächter für Claude Code: Einrichtung, Abdeckung, Grenzen (Englisch) |
| [`../ml/`](../ml/) | Training der Modelle in Python und die Modellkarten (`*-card.json`) |
| [`../ml/eval-history/`](../ml/eval-history/) | Ergebnisse des Wochentests, eine Datei je Lauf |
| [`../ml/text-eval/`](../ml/text-eval/README.md) | Testsätze für die Nachrichtenprüfung (deutsche Beispiele; die englischen liegen im privaten Daten-Repository) |
| [`../evals/mcp/`](../evals/mcp/README.md) | Zehn Fragen, mit denen sich testen lässt, wie gut ein Sprachmodell die MCP-Werkzeuge nutzt (Englisch) |
| [`../scripts/bench-agent/`](../scripts/bench-agent/README.md), [`../scripts/bench-mcps/`](../scripts/bench-mcps/README.md) | Messaufbauten (Englisch) |
| [`../SECURITY_TESTPLAN.md`](../SECURITY_TESTPLAN.md) | Testplan für die Sicherheitsprüfung (Englisch) |
| [`../reports/`](../reports/) | Berichte und Messprotokolle mit Datum. Sie geben den Stand ihres Datums wieder |
| [`archiv/`](archiv/README.md) | Überholte Pläne, als Begründung erhalten |

## Begriffe

Eine Bezeichnung je Sache. In Klammern der Name im Code, wo es einen gibt.

| Deutsch | Englisch | Bedeutung |
| --- | --- | --- |
| Prüfschicht, kurz Schicht | layer | Ein Teil der Prüfung, der eigene Signale liefert, etwa `intel`, `reputation`, `page`, `render` |
| Ruf | reputation | Bekanntheit, Alter der Domain, erstes Zertifikat (`reputation`) |
| Adresse | address | Domain-Modell, Plattform-Modell und Regeln zur Adresse (`lexical`) |
| Marke | brand | Nachgeahmte Marken in der Adresse (`brand`) |
| Seite | page | Die per sicherem Abruf geladene Seite (`page`) |
| Browser | render | Die im isolierten Browser geöffnete Seite (`render`) |
| Ziel nach Weiterleitungen | destination | Prüfung der Adresse, auf der ein Link endet (`redirect`) |
| Netzwerk und TLS | network and TLS | DNS, Zertifikat, Mail-Einträge, Hosting (`network`) |
| Inhalt | content | Regeln zu Betrugsmustern in Nachrichten (`message`) |
| Absender | sender | SPF, DKIM, DMARC, Reply-To und Absendername (`sender`) |
| Links | links | Links in einer Nachricht, geprüft wie einzelne Links (`links`) |
| Signal | signal | Ein Befund einer Schicht mit Gewicht und Begründung |
| Zusammenführung | fusion | Zählt die Signale mit Obergrenze je Schicht zusammen und bildet die Bewertung 0–100 (`fusion.ts`) |
| Warnliste | threat list | Liste bekannter Phishing- oder Schadadressen eines fremden Dienstes (Schicht `intel`) |
| Domain-Modell | domain model | Modell auf der registrierbaren Domain (Schicht `lexical`) |
| Plattform-Modell | platform model | Modell für Seitennamen auf Hosting-Plattformen (Schicht `lexical`) |
| Seitenmodell | page model | Modell auf Merkmalen der geladenen Seite (Schicht `pagemodel`) |
| Seitentext-Modell | page text model | Modell auf dem Text der geladenen Seite, derzeit ausgeschaltet |
| Wortlautmodell | wording model | Modell für den Wortlaut deutscher Nachrichten (Schicht `wording`), seit 22.12.2026 abgeschaltet |
| KI-Schicht | AI layer | Optionale zweite Einschätzung durch ein KI-Modell (Schicht `ai`) |
| visuelle Markenprüfung | visual brand check | Abgleich der auf dem Bildschirm gezeigten Marke mit der Domain (Schicht `visual`) |
| Prüfung „fast“ / „deep“ | `fast` / `deep` check | Nur die Adresse, ohne Anfrage / die volle Prüfung mit Seitenabruf |
| Unbedenklich | No risk found | Urteil (`safe`): Bewertung im unteren Bereich, keine nennenswerten Hinweise auf Phishing |
| Verdächtig | Suspicious | Urteil (`suspicious`): Bewertung im mittleren Bereich |
| Gefährlich | Dangerous | Urteil (`dangerous`): Bewertung im oberen Bereich oder Treffer auf einer Warnliste. Eine Grenze: Eine Seite auf einer Hosting-Plattform, die nach einer Marke benannt ist, deren Besitz nicht bestätigt ist, bleibt „Verdächtig“, solange sie keine Daten abfragt und kein harter Beleg vorliegt (`fusion.ts`) |
| Keine Aussage möglich | No verdict possible | Urteil (`unknown`): zu wenig geprüft, um den Link unbedenklich zu nennen. Heißt nie „sicher“ |
| `allow` / `ask` / `deny` | `allow` / `ask` / `deny` | Entscheidung für KI-Agenten: öffnen, erst die Person fragen, nicht öffnen |
| Link-Wächter | link guard | Hook für Claude Code, der vor dem Öffnen eines Links fragt |
| Wochentest | weekly test | Wöchentliche Messung ohne KI und Warnlisten (`scripts/eval-weekly.mts`) |
| Modellkarte | model card | Beschreibung eines Modells mit Daten, Tests und Grenzen (`ml/*-card.json`) |
