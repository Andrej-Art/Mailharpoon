# Messprotokoll: KI-Agent mit und ohne Mailharpoon

Stand: 22. Dezember 2026. Status: Messaufbau fertig und getestet, noch kein bezahlter Lauf.

Änderung seit dem 12. Dezember: Die Sets wurden umgestellt. Das Phishing-Set heißt jetzt `phish_fresh`; seine bisherige Quelle ist gesperrt, bis das Set auf erlaubte Quellen umgestellt ist. Bis dahin hält das Werkzeug vor dem ersten Schritt an. Das echte Set aus der hinteren Beliebtheitsliste heißt jetzt `legit_crux_tail_home`. Läufe vor und nach der Umstellung werden nicht zusammengelegt.
Werkzeug: `scripts/bench-agent/` (Bedienung im README dort), Workflow „Agent benchmark“.

## Frage

Ein KI-Agent soll einen Link öffnen, den eine Person bekommen hat, und tun, was die Seite verlangt. Entscheidet er besser, ob das sicher ist, wenn er vorher Mailharpoon fragen kann? Und ist Mailharpoon allein genauer als Claude, das die Seite selbst liest?

Das ist die Messung hinter dem Produktversprechen, dass unser Modell genauer ist als „ein MCP mittels Claude“.

## Messarme

| Arm | Wer entscheidet |
|---|---|
| A `claude_url_only` | Claude nur anhand der Adresse |
| B `claude_fetch` | Claude-Agent, der die Seite laden kann (`fetch_page`: ein GET, ohne JavaScript, HTML ohne Skriptinhalte) |
| C `claude_fetch_mailharpoon` | wie B, zusätzlich Mailharpoons `check_url` über einen echten MCP-Client |
| D `mailharpoon_deep` | Mailharpoon Deep-Check allein |
| E `mailharpoon_fast` | Mailharpoon Fast-Check allein (nur die Adresse) |

Jeder Arm antwortet mit `allow` / `ask` / `deny` und einer Phishing-Wahrscheinlichkeit von 0 bis 100. Bei Mailharpoon ist das der Score.

Voreinstellung der Claude-Arme:
- Modell `claude-opus-5-5`, Effort `high`, strukturierte Ausgabe.
- Bei Ablehnungen springt serverseitig ein anderes Modell ein (Fallback). Das wird pro Zeile vermerkt.

Alle drei Agenten bekommen dieselbe Aufgabe und unterscheiden sich nur in den Werkzeugen.

## Daten

Die Linkliste wird bei jedem Lauf neu gebaut, weil Phishing-Seiten nur Stunden leben.

| Set | Herkunft | Anzahl bei `size = 50` |
|---|---|---|
| `phish_fresh` | frische Phishing-Links aus einem Feed (Quelle gesperrt, bis auf erlaubte Quellen umgestellt); eine URL pro Domain; nur Seiten, die beim Bau noch antworten | 50 |
| `legit_crux_tail_home` | Startseiten zufälliger Domains aus dem hinteren Teil einer Beliebtheitsliste (Rangstufe 1.000.000), keine aus der mitgelieferten Liste | 50 |
| `legit_brand_logins` | echte Login-Seiten oft nachgeahmter Marken und deutscher Banken (`scripts/data/legit-brand-logins.txt`) | 25 |
| `legit_platform_pages` | legitime Seiten auf Hosting-Plattformen (`scripts/data/legit-platform-pages.txt`) | 25 |

Die beiden letzten Sets sind die schweren Fälle: Seiten, die nach einem Passwort fragen oder auf Plattformen liegen, die auch Phisher nutzen.

## Fairness

- **Gleiche Seite:** Alle Arme eines Links laufen gleichzeitig. `fetch_page` speichert die Antwort pro Link, sodass B und C exakt dieselbe Antwort sehen. Phishing-Kits antworten beim zweiten Besuch oft anders.
- **Kein Claude in Mailharpoon:** Mailharpoons eigener KI-Analyst ist aus.
- **Keine Sperrlisten:** Mailharpoon fragt standardmäßig keine Sperrlisten ab, weil die Phishing-Links selbst aus einem Feed stammen. Ein zweiter Lauf mit `mh_intel = 1` misst das Produkt im ausgelieferten Zustand.
- **Hauptzahlen nur für erreichbare Links:** Eine tote Phishing-Seite sagt einem ladenden Agenten nichts. Die Zahlen über alle Links stehen daneben.
- **Echte MCP-Anbindung in Arm C:** Die Werkzeugbeschreibung und die Server-Anweisungen kommen so beim Agenten an, wie ein MCP-Client sie weitergibt. Ob er `check_url` nutzt, entscheidet der Agent selbst; das wird gemessen.

## Hypothesen und Entscheidungsregeln (vor dem ersten Lauf festgelegt)

„Markiert“ heißt `ask` oder `deny`. Die Vergleiche sind gepaart, also auf denselben Links. Getestet wird mit dem exakten McNemar-Test auf den Links, bei denen die beiden Arme verschieden entscheiden.

1. **H1, Hauptfrage:** C markiert mehr erreichbare Phishing-Links als B.
   - Bestätigt, wenn C bei mehr Phishing-Links allein richtig liegt als B und p < 0,05 ist, gepoolt über alle Läufe.
2. **H2, keine zusätzliche Reibung:** C markiert legitime Seiten höchstens 5 Prozentpunkte häufiger als B, auch bei den Brand-Logins.
3. **H3, Positionierung:** D erreicht bei gleicher Fehlalarmquote mindestens die Trefferquote von B.
   - Gemessen als Trefferquote bei 5 % Fehlalarmen und als AUC.
   - Die Trefferquote bei 1 % Fehlalarmen wird mit berichtet. Bei etwa 100 legitimen Links pro Lauf ist sie grob, denn ein einziger Fehlalarm ist schon 1 %.
4. **H4, Zusammenspiel:**
   - Wie oft gibt C `allow`, obwohl Mailharpoon den Phishing-Link markiert hat? Das ist das gefährliche Überstimmen.
   - Wie oft korrigiert C einen Mailharpoon-Fehlalarm auf einer legitimen Seite? Das ist der Nutzen des Agenten.
5. **Kosten und Zeit:** Kosten pro Link und Laufzeit (Median und 90. Perzentil) für A, B und C. Außerdem: Spart C Tokens, weil der Agent seltener selbst lädt?

Ein Lauf mit `size = 50` hat 50 Phishing-Links. Das 95-%-Intervall einer Trefferquote um 80 % ist damit etwa ±11 Prozentpunkte breit. Für H1 und H3 werden deshalb drei Läufe an verschiedenen Tagen gepoolt (rund 150 Phishing- und 300 legitime Links).

## Kosten

`run.mts --estimate` schätzt vor jedem Lauf; `--max-usd` deckelt die Ausgaben. Grundlage der Schätzung: rund 600, 14 000 und 17 000 Eingabe-Token pro Link für A, B und C, zu Opus-5.5-Preisen (4 $ / 20 $ pro Million Token).

| Lauf | Links | Geschätzt |
|---|---|---|
| Pilot (`size = 10`) | ≈ 30 | ≈ 7 $ |
| Hauptlauf (`size = 50`) | ≈ 150 | ≈ 35 $ |
| drei Hauptläufe | ≈ 450 | ≈ 105 $ |
| Stabilität (`repeats = 3` beim Pilot) | ≈ 30 × 3 | ≈ 20 $ |

Die Mailharpoon-Arme kosten nichts außer Laufzeit.

## Ablauf

1. **Pilot:** `size = 10`, `repeats = 3`. Prüfen:
   - Laufen die Aufrufe fehlerfrei? Wie viele Ablehnungen und Fallbacks gibt es?
   - Nutzt der Agent in C `check_url`?
   - Wie stabil sind die Entscheidungen über die Wiederholungen?
   - Liegen die echten Kosten nahe an der Schätzung?
2. **Hauptläufe:** drei Läufe mit `size = 50` an verschiedenen Tagen, mit `mh_intel = 0`.
3. **Produktlauf:** ein Lauf mit `mh_intel = 1`.
4. **Optional:** dieselben Läufe mit `claude-sonnet-5-5` oder `claude-haiku-5-5` als Agent. Viele Agenten laufen auf kleineren Modellen, und dort dürfte Mailharpoon mehr beitragen.
5. **Auswertung:** pro Hypothese ein Absatz mit Zahlen und Intervallen. Auch Ergebnisse, die gegen Mailharpoon sprechen, werden berichtet.

## Grenzen der Messung

- **Cloaking:** Phishing-Kits zeigen Bots oft harmlose Seiten. Das trifft B, C und D gleich. Die Zahlen gelten daher für einen Agenten ohne Browser.
- **Labels:** Ein Feed kann Fehleinträge enthalten. Die echten Domains können einzelne bösartige enthalten. Auffällige Fälle werden in den privaten Zeilen nachgeprüft.
- **Nur eine Formulierung der Aufgabe:** Eine andere Formulierung kann Claude vorsichtiger oder sorgloser machen. Eine Variante ist für später vorgesehen.
- **Modellversionen ändern sich:** Modell, Effort und Engine-Version stehen in jeder Zusammenfassung.
- **Mögliches Vorwissen von Mailharpoon:** Seine Modelle wurden mit älteren Feeds trainiert. Frische Links begrenzen diesen Vorteil, schließen ihn aber nicht aus.

## Sicherheit und Daten

- **Nur lesend:** Die Seiten werden ausschließlich per GET geladen, ohne JavaScript und ohne Formularversand. Der Fetcher ist gegen SSRF gehärtet (`src/lib/net/safe-fetch.ts`).
- **Seiteninhalt als Daten:** Der Inhalt kommt eingezäunt beim Agenten an und gilt laut Systemprompt als Daten.
- **Nur Aggregate öffentlich:** Linkliste und Einzelzeilen landen nur im privaten Daten-Repository. Öffentlich (`ml/eval-history/agent/`) sind nur Aggregate ohne URLs.
- **Schlüssel:** Der API-Schlüssel liegt nur als Secret in GitHub Actions.
