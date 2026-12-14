# KI-Schicht: Anbieter pro Aufgabe

Die KI-Schicht ist optional. Ohne sie prüft Mailharpoon jeden Link und jede Nachricht nur mit den eigenen Modellen und Regeln, und dabei verlässt nichts den Server außer den Abfragen der Prüfschichten (siehe unten). Mit ihr gibt ein weiteres Modell eine zweite Einschätzung ab. Diese Einschätzung fließt mit begrenztem Gewicht in die Gesamtbewertung ein. Welches Modell das ist, wird **pro Aufgabe** festgelegt:

| Aufgabe | Variable | Was das Modell bekommt |
| --- | --- | --- |
| `page`: Link prüfen | `AI_PAGE` | URL, Ziel nach Weiterleitungen, Titel, Beschreibung, sichtbarer Text, Formulare, erkannte Tricks, optional Screenshot |
| `message`: E-Mail, SMS, Chat | `AI_MESSAGE` | der Nachrichtentext (E-Mail-Adressen und Telefonnummern vorher geschwärzt) |

## Die drei Arten von Anbietern

| Wert | Was es ist | Wohin die Daten gehen |
| --- | --- | --- |
| `anthropic` | Claude über die Anthropic-API (bisheriges Verhalten) | Anthropic, USA |
| `local` | ein Sprachmodell, das Sie selbst betreiben, hinter einer OpenAI-kompatiblen Chat-API (vLLM, llama.cpp-Server, Ollama, TGI) | Ihr Server, z. B. in einem EU-Rechenzentrum |
| `classifier` | ein kleines, auf eine Aufgabe trainiertes Modell, das Sie selbst betreiben und das nur eine Phishing-Wahrscheinlichkeit liefert | Ihr Server |
| `off` | keine KI für diese Aufgabe | nirgendwohin |

Ohne Angabe gilt `anthropic`, wenn `ANTHROPIC_API_KEY` gesetzt ist, sonst `off`. Bei unvollständiger Konfiguration (z. B. `local` ohne URL) bleibt die Aufgabe ohne KI. Es gibt keinen stillen Rückfall auf Claude.

## Konfiguration

```sh
# Links: eigenes Sprachmodell (z. B. vLLM in Frankfurt), mit Screenshot
AI_PAGE=local
AI_PAGE_URL=https://llm.example.eu/v1
AI_PAGE_MODEL=mistralai/Mistral-Small-3.2-24B-Instruct-2506
AI_PAGE_KEY=...              # optional, wird als Bearer-Token gesendet
AI_PAGE_VISION=1             # nur mit einem Modell, das Bilder liest
AI_PAGE_WEIGHT=0.8           # optional, Gewicht relativ zur Voreinstellung (1)

# Nachrichten: eigener Klassifikator
AI_MESSAGE=classifier
AI_MESSAGE_URL=https://clf.example.eu/message
AI_MESSAGE_MODEL=xlmr-msg-v1 # nur als Bezeichnung im Bericht
AI_MESSAGE_WEIGHT=0.6
```

`LOCAL_LLM_URL`, `LOCAL_LLM_MODEL` und `LOCAL_LLM_KEY` sind gemeinsame Voreinstellungen für alle Aufgaben mit `local`. Die aufgabenspezifischen Variablen haben Vorrang.

Der MCP-Server nutzt die KI-Schicht wie bisher nur mit `MCP_AI=1`.

## Gewicht in der Gesamtbewertung

Die Einschätzung wird zum Signal `ai_<verdict>` mit dem Gewicht `max(Untergrenze, Skala · (2·risk − 1))`:

- Links: Skala 2,4, Untergrenze −1,0. Die KI kann eine Seite also kaum entlasten.
- Nachrichten: Skala 3,0, Untergrenze −3,0.

`AI_<TASK>_WEIGHT` multipliziert Skala und Untergrenze. Ein neues Modell sollte erst mit 0,5 laufen und erst dann voll zählen, wenn es in der Evaluation (`scripts/eval-text.mts` für Nachrichten, `scripts/eval-live.mts` für Links) mindestens so gut abschneidet wie die bisherige Schicht.

## Vertrag für `local`

Mailharpoon sendet `POST <URL>/chat/completions` mit:

- `temperature: 0` und `max_tokens: 1500`;
- einer System- und einer User-Nachricht (bei `VISION=1` zusätzlich das Bild als Data-URL);
- `response_format: {type: "json_schema", json_schema: {name: "verdict", strict: true, schema}}`.

vLLM und llama.cpp setzen das Schema per Constrained Decoding durch. Server, die `response_format` ignorieren, funktionieren trotzdem: Mailharpoon sucht das JSON-Objekt auch in Codeblöcken oder Fließtext. Liefert das Modell kein gültiges Urteil, zählt die KI-Schicht für diese Prüfung nicht (`bad_output`). Das Zeitlimit beträgt 20 Sekunden.

## Vertrag für `classifier`

Anfrage `POST <URL>` (JSON). Gesetzt sind nur die Felder, die die Aufgabe hat:

```json
{
  "task": "page",
  "locale": "de",
  "url": "https://…",
  "final_url": "https://…",
  "title": "…",
  "description": "…",
  "text": "sichtbarer Text bzw. die Nachricht",
  "forms": [{ "action": "https://…/post.php", "actionDomain": "…", "method": "post", "hasPassword": true, "hasEmail": true, "hasCard": false, "external": true }],
  "techniques": ["password_form_offsite"]
}
```

Antwort:

```json
{
  "probability": 0.93,
  "model": "pagebert-v2",
  "brand": "Sparkasse",
  "requests": ["password", "one_time_code"],
  "reasons": ["Login-Formular einer Bank auf fremder Domain"]
}
```

Pflicht ist nur `probability` (0–1). Daraus wird das Urteil:

| Wahrscheinlichkeit | Urteil |
| --- | --- |
| ab 0,7 | phishing |
| ab 0,35 | suspicious |
| darunter | legitimate |

Zu den Feldern der Antwort:

- `brand` geht in die visuelle Markenprüfung ein. Ob die Domain zur Marke gehört, entscheidet weiterhin die kuratierte Liste mit Wikidata, nie das Modell.
- `requests` darf nur diese Werte enthalten: `password`, `payment_card`, `bank_details`, `one_time_code`, `crypto_wallet`, `personal_data`, `file_download`, `phone_call`, `none`.
- `reasons` hat höchstens vier Einträge.

Das Zeitlimit beträgt 10 Sekunden.

## Empfehlung: jede Aufgabe ihr eigenes Modell

Die empfohlene Aufteilung:

1. **Nachrichten → Klassifikator.** Ein feinjustiertes Encoder-Modell läuft auf CPU in wenigen Millisekunden und schlägt bei dieser einen Aufgabe in der Regel ein allgemeines Sprachmodell gleicher Größenordnung. Ein solches Modell gibt es bereits: GBERT (deepset/gbert-base, MIT-Lizenz, ONNX, 8 Bit) auf den privaten Zweigen, trainiert auf den deutschen Nachrichtenkorpora.
2. **Seiten → Seitentext-Modell** auf einer Bausteindarstellung der Seite, angelehnt an PhishLang (siehe `reports/PhishLang-Bewertung und EU-Plan.md`). Es läuft im Mailharpoon-Prozess (`src/lib/analyzers/page-text-model.ts`) und wird mit dem bestehenden Seitenmodell (63 Merkmale) gemischt, Anteil über `PAGE_TEXT_MIX`. Ein eigener Dienst ist dafür nicht nötig; `AI_PAGE=classifier` bleibt für größere Modelle.
3. **Zweite Meinung zu unklaren Seiten → selbst betriebenes Sprachmodell** (`local`), z. B. ein Modell der Mistral-Small-Reihe (Apache 2.0) oder ein Qwen-Instruct-Modell (Apache 2.0), mit `VISION=1`, wenn es Bilder liest. Das braucht eine GPU, z. B. bei Hetzner, OVHcloud, Scaleway, IONOS oder STACKIT. Lizenz und Modellkarte vor dem Einsatz prüfen: nicht jedes „offene“ Modell ist Open Source (Llama und Gemma haben eigene Nutzungsbedingungen).

## Datenschutz: was sonst noch den Server verlässt

Die KI-Schicht ist nur ein Datenfluss unter mehreren. Für reinen EU-Betrieb sind auch diese zu prüfen:

| Dienst | Was gesendet wird | Sitz | Abschalten |
| --- | --- | --- | --- |
| Google Web Risk oder Google Safe Browsing | der geprüfte Link | USA | `GOOGLE_WEB_RISK_KEY` und `GOOGLE_SAFE_BROWSING_KEY` leer lassen |
| Upstash Redis | Zähler, Trends, Schlüssel-Hashes | USA (Region wählbar) | EU-Region wählen oder eigenes Redis |
| Hosting (z. B. Vercel) | alles | USA (Region wählbar) | EU-Region oder eigenes Hosting |
| ipwho.is | IP-Adresse des Ziels | – | – |
| URLhaus (abuse.ch) | URL bzw. Host | Schweiz | `URLHAUS_AUTH_KEY` leer lassen |
| Quad9 DoH | Domainnamen | Schweiz | – |
| RDAP, crt.sh | Domainnamen | verschieden | – |

Bei jedem Wechsel des KI-Anbieters muss Abschnitt 5 der Datenschutzerklärung (`src/content/legal.ts`, deutsch und englisch) angepasst werden. Er nennt derzeit Anthropic.
