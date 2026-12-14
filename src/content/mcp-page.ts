// Text of the developer page /[locale]/mcp: Mailharpoon as an MCP server for AI agents.
// Figures come from reports/Phishing MCPs im Vergleich.md (measured 12 Dec 2026).
import type { Locale } from "@/i18n";

export interface McpPage {
  meta: { title: string; description: string };
  label: string;
  title: string;
  lead: string;
  cta: string;
  ctaDocs: string;
  flowTitle: string;
  flow: [string, string][];
  toolsTitle: string;
  tools: { name: string; what: string; params: string }[];
  decisionsTitle: string;
  decisions: [string, string][];
  exampleTitle: string;
  exampleNote: string;
  setupTitle: string;
  setupLead: string;
  setupClaude: string;
  setupOther: string;
  setupLocal: string;
  measureTitle: string;
  measureLead: string;
  measure: [string, string, string][];
  measureNote: string;
  measureLink: string;
  optionsTitle: string;
  optionsLead: string;
  /** `link`: access = request a key, more = ask for a larger quota, docs = self-hosting guide on GitHub. */
  options: { name: string; tag: string; items: string[]; cta: string; link: "access" | "more" | "docs" }[];
  optionsNote: string;
  accessTitle: string;
  access: string[];
  privacyTitle: string;
  privacy: string[];
  privacyLink: string;
}

const de: McpPage = {
  meta: {
    title: "Phishing-Prüfung für KI-Agenten (MCP) | Mailharpoon",
    description:
      "Mailharpoon als MCP-Server: KI-Agenten prüfen Links und Nachrichten auf Phishing, bevor sie eine Seite öffnen oder Daten eingeben. Mit Entscheidung allow, ask oder deny und Begründung.",
  },
  label: "FÜR KI-AGENTEN",
  title: "Phishing-Prüfung für KI-Agenten",
  lead: "KI-Agenten öffnen Links, lesen E-Mails und füllen Formulare aus. Über das Model Context Protocol (MCP) fragen sie Mailharpoon vorher, ob ein Link oder eine Nachricht sicher ist, und bekommen eine klare Entscheidung mit Begründung.",
  cta: "Zugang anfragen",
  ctaDocs: "Technische Doku auf GitHub",
  flowTitle: "So arbeitet es",
  flow: [
    ["Der Agent will handeln", "Er soll einen Link aus einer E-Mail öffnen, sich irgendwo anmelden oder eine Nachricht beantworten."],
    ["Er fragt Mailharpoon", "Er ruft check_url oder check_message auf, optional mit seinem Ziel, etwa „Sendung verfolgen“."],
    ["Er bekommt eine Entscheidung", "allow, ask oder deny, dazu ein Risikowert von 0 bis 100 und die Gründe in Klartext, die er der Person zeigen kann."],
  ],
  toolsTitle: "Die zwei Werkzeuge",
  tools: [
    {
      name: "check_url",
      what: "Prüft einen Link, bevor der Agent ihn öffnet oder dort Daten eingibt. „fast“ liest nur die Adresse und antwortet in Millisekunden, ohne die Seite aufzurufen. „deep“ lädt die Seite in einem abgeschotteten Browser und prüft Bedrohungslisten, Domainalter, Zertifikate, Formulare und das Ziel nach Weiterleitungen (meist 5 bis 40 Sekunden).",
      params: "url, depth (fast | deep), intent, language (de | en)",
    },
    {
      name: "check_message",
      what: "Prüft eine E-Mail (am besten mit Kopfzeilen), SMS oder Chatnachricht: Betrugsmuster auf Deutsch und Englisch, Absenderprüfung und bis zu drei Links mit der vollen Linkprüfung. Telefonnummern, E-Mail-Adressen, IBANs und Kartennummern werden vor jeder KI-Analyse entfernt.",
      params: "text, language (de | en)",
    },
  ],
  decisionsTitle: "Was die Entscheidung bedeutet",
  decisions: [
    ["allow", "Keine Anzeichen für Phishing gefunden. Der Agent darf weitermachen."],
    ["ask", "Nicht allein weitermachen: der Person die Zusammenfassung zeigen und sie entscheiden lassen."],
    ["deny", "Link nicht öffnen, keine Daten eingeben und der Person sagen, warum."],
  ],
  exampleTitle: "Beispielantwort",
  exampleNote: "Gekürzt. Zusätzlich liefert die Antwort unter anderem die Zieladresse nach Weiterleitungen, übersprungene Prüfungen und die Dauer.",
  setupTitle: "Einbinden",
  setupLead: "Der Server spricht Streamable HTTP. Der Zugangsschlüssel kommt in den Header Authorization.",
  setupClaude: "Claude Code",
  setupOther: "Cursor und andere Clients mit HTTP-Unterstützung",
  setupLocal: "Lokal aus dem Quellcode, über stdio",
  measureTitle: "Gemessen, nicht versprochen",
  measureLead: "Vergleich mit fünf quelloffenen Phishing-MCP-Servern auf denselben 2.219 Links, gemessen am 12. Dezember 2026. Alle Server bewerten hier nur die Adresse.",
  measure: [
    ["Frische Phishing-Links (OpenPhish, 2. bis 12. Dezember) mindestens als verdächtig erkannt", "90 %", "0 bis 9 %"],
    ["Erkannt bei höchstens 1 % Fehlalarmen auf 1.000 echten Seiten", "84 %", "39 % (bester andere)"],
  ],
  measureNote: "Linke Zahl: Mailharpoon, Prüfung „fast“. Rechte Zahl: die anderen Server.",
  measureLink: "Bericht mit Methode und Skripten",
  optionsTitle: "Cloud-Dienst oder selbst hosten",
  optionsLead: "Mailharpoon gibt es auf zwei Wegen: als Dienst, den wir betreiben, mit einem freien Kontingent zum Ausprobieren, oder als Open-Source-Software auf Ihrem eigenen Server.",
  options: [
    {
      name: "Cloud-Dienst",
      tag: "kostenlos in der Beta",
      items: ["300 gründliche Prüfungen im Monat", "10.000 schnelle Prüfungen im Monat", "Persönlicher Schlüssel, kein eigener Server", "Ohne Zusage zur Verfügbarkeit"],
      cta: "Zugang anfragen",
      link: "access",
    },
    {
      name: "Mehr Kontingent",
      tag: "in Vorbereitung",
      items: ["Für Produkte und Teams mit höherem Bedarf", "Höhere Grenzen je Monat und je 10 Minuten", "Sagen Sie uns, wie viele Prüfungen Sie brauchen"],
      cta: "Bedarf melden",
      link: "more",
    },
    {
      name: "Selbst hosten",
      tag: "Open Source",
      items: ["Der gesamte Quellcode unter MIT-Lizenz", "Eigener Server, eigene Schlüssel für die Warnlisten", "Eigenes KI-Modell für die zweite Einschätzung, auch lokal", "Keine Grenze außer der eigenen Hardware"],
      cta: "Anleitung auf GitHub",
      link: "docs",
    },
  ],
  optionsNote: "Das Wortlautmodell für deutsche Nachrichten steht unter CC BY-NC 4.0 und darf nur nichtkommerziell genutzt werden. Alles andere im Repository steht unter der MIT-Lizenz.",
  accessTitle: "Zugang und Limits",
  access: [
    "Für den Dauerbetrieb vergeben wir persönliche Schlüssel mit einem Monatskontingent. Das freie Kontingent steht oben.",
    "Standardgrenze pro Schlüssel: 20 gründliche und 300 schnelle Prüfungen in 10 Minuten; ein Schlüssel kann eigene Grenzen bekommen. Nachrichtenprüfungen zählen als gründliche Prüfungen.",
    "Wer selbst hosten will: Der Quellcode ist offen. Die Anleitung steht in der Doku auf GitHub.",
  ],
  privacyTitle: "Datenschutz",
  privacy: [
    "Geprüfte Links und Nachrichten werden nur für die Prüfung verarbeitet und danach verworfen, nicht gespeichert.",
    "Wer Nachrichten anderer Personen prüft, etwa die E-Mails seiner Beschäftigten oder Kunden, braucht dafür in der Regel einen Vertrag über die Auftragsverarbeitung (Art. 28 DSGVO). Sprechen Sie uns dazu an.",
  ],
  privacyLink: "Datenschutzerklärung, Abschnitt 8",
};

const en: McpPage = {
  meta: {
    title: "Phishing checks for AI agents (MCP) | Mailharpoon",
    description:
      "Mailharpoon as an MCP server: AI agents check links and messages for phishing before they open a page or enter data, and get allow, ask or deny with the reasons.",
  },
  label: "FOR AI AGENTS",
  title: "Phishing checks for AI agents",
  lead: "AI agents open links, read e-mail and fill in forms. Through the Model Context Protocol (MCP) they ask Mailharpoon first whether a link or message is safe, and get a clear decision with the reasons.",
  cta: "Request access",
  ctaDocs: "Technical docs on GitHub",
  flowTitle: "How it works",
  flow: [
    ["The agent is about to act", "It is asked to open a link from an e-mail, sign in somewhere or answer a message."],
    ["It asks Mailharpoon", "It calls check_url or check_message, optionally with its goal, such as “track a parcel”."],
    ["It gets a decision", "allow, ask or deny, with a risk score from 0 to 100 and plain-language reasons it can show the person."],
  ],
  toolsTitle: "The two tools",
  tools: [
    {
      name: "check_url",
      what: "Checks a link before the agent opens it or enters data on it. “fast” reads only the address and answers in milliseconds without visiting the site. “deep” loads the page in an isolated browser and checks threat lists, domain age, certificates, forms and the destination after redirects (usually 5 to 40 seconds).",
      params: "url, depth (fast | deep), intent, language (de | en)",
    },
    {
      name: "check_message",
      what: "Checks an e-mail (ideally with headers), SMS or chat message: scam patterns in German and English, sender authentication and up to three links with the full link check. Phone numbers, e-mail addresses, IBANs and card numbers are removed before any AI analysis.",
      params: "text, language (de | en)",
    },
  ],
  decisionsTitle: "What the decision means",
  decisions: [
    ["allow", "No signs of phishing found. The agent may go on."],
    ["ask", "Do not go on alone: show the person the summary and let them decide."],
    ["deny", "Do not open the link, do not enter data, and tell the person why."],
  ],
  exampleTitle: "Example response",
  exampleNote: "Shortened. The response also gives, among other things, the destination after redirects, skipped checks and the duration.",
  setupTitle: "Connect",
  setupLead: "The server speaks Streamable HTTP. The access key goes into the Authorization header.",
  setupClaude: "Claude Code",
  setupOther: "Cursor and other clients with HTTP support",
  setupLocal: "Locally from the source code, over stdio",
  measureTitle: "Measured, not promised",
  measureLead: "Compared with five open-source phishing MCP servers on the same 2,219 links, measured on 12 December 2026. All servers judge only the address here.",
  measure: [
    ["Fresh phishing links (OpenPhish, 2 to 12 December) rated at least suspicious", "90 %", "0 to 9 %"],
    ["Detected at no more than 1 % false alarms on 1,000 genuine pages", "84 %", "39 % (best other)"],
  ],
  measureNote: "Left: Mailharpoon, “fast” check. Right: the other servers.",
  measureLink: "Report with method and scripts",
  optionsTitle: "Cloud service or self-hosted",
  optionsLead: "Mailharpoon comes in two ways: as a service we run, with a free quota to try it, or as open-source software on your own server.",
  options: [
    {
      name: "Cloud service",
      tag: "free during the beta",
      items: ["300 thorough checks a month", "10,000 fast checks a month", "Personal key, no server of your own", "No availability commitment"],
      cta: "Request access",
      link: "access",
    },
    {
      name: "Larger quota",
      tag: "in preparation",
      items: ["For products and teams that need more", "Higher limits per month and per 10 minutes", "Tell us how many checks you need"],
      cta: "Tell us what you need",
      link: "more",
    },
    {
      name: "Self-hosted",
      tag: "open source",
      items: ["The entire source code under the MIT license", "Your own server, your own keys for the threat lists", "Your own AI model for the second opinion, local if you like", "No limit but your own hardware"],
      cta: "Guide on GitHub",
      link: "docs",
    },
  ],
  optionsNote: "The wording model for German messages is licensed CC BY-NC 4.0 and may only be used non-commercially. Everything else in the repository is under the MIT license.",
  accessTitle: "Access and limits",
  access: [
    "For continuous use we issue personal keys with a monthly quota. The free quota is listed above.",
    "Default limit per key: 20 thorough and 300 fast checks per 10 minutes; a key can get its own limits. Message checks count as thorough checks.",
    "Prefer to host it yourself? The source code is open; the docs on GitHub explain how.",
  ],
  privacyTitle: "Privacy",
  privacy: [
    "Checked links and messages are processed only for the check and then discarded, not stored.",
    "Checking other people's messages, such as the e-mails of your staff or customers, usually requires a data processing agreement (Art. 28 GDPR). Please contact us about it.",
  ],
  privacyLink: "Privacy policy, section 8",
};

export const MCP_PAGE: Record<Locale, McpPage> = { de, en };

/** A shortened example of a check_url call and its result, shown on the page in the page's language. */
const example = (language: Locale, intent: string, summary: string, reasons: [string, string, number][]) => ({
  call: `check_url({ url: "https://paypal-konto-verifizierung.top/login", depth: "deep", intent: "${intent}", language: "${language}" })`,
  result: {
    decision: "deny",
    score: 92,
    verdict: "dangerous",
    confidence: "high",
    summary,
    reasons: reasons.map(([id, text, weight]) => ({ id, text, weight })),
    depth: "deep",
    page_requests: ["password"],
    intent_conflict: ["password"],
  },
});

export const MCP_EXAMPLE: Record<Locale, ReturnType<typeof example>> = {
  de: example("de", "Sendung verfolgen", "Sieht aus wie eine gefälschte PayPal-Anmeldung auf einer Domain, die vor 3 Tagen registriert wurde.", [
    ["brand_login_mismatch", "Die Anmeldeseite ist im Design von PayPal gestaltet, liegt aber auf paypal-konto-verifizierung.top. Diese Domain gehört nicht zu PayPal.", 2.4],
    ["domain_age", "Die Domain wurde erst vor 3 Tagen registriert.", 1.9],
    ["password_field", "Die Seite fragt ein Passwort ab.", 0.8],
  ]),
  en: example("en", "track a parcel", "Looks like a fake PayPal login on a domain registered 3 days ago.", [
    ["brand_login_mismatch", "The login page is designed to look like PayPal but is located on paypal-konto-verifizierung.top, a domain PayPal does not own.", 2.4],
    ["domain_age", "The domain was registered only 3 days ago.", 1.9],
    ["password_field", "The page requests a password.", 0.8],
  ]),
};
