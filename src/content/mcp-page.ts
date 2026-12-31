// Text of the developer page /[locale]/mcp: Mailharpoon as an MCP server for AI agents.
import type { Locale } from "@/i18n";
import { aiEnabled } from "@/lib/ai/enabled";

export interface McpPage {
  meta: { title: string; description: string };
  label: string;
  title: string;
  lead: string;
  cta: string;
  ctaDocs: string;
  whyTitle: string;
  whyLead: string;
  /** Each claim names its sources as [label, address]; "repo:" addresses point into this repository. */
  why: { head: string; text: string; sources: [string, string][] }[];
  flowTitle: string;
  flow: [string, string][];
  toolsTitle: string;
  tools: { name: string; what: string; params: string }[];
  decisionsTitle: string;
  decisions: [string, string][];
  exampleTitle: string;
  exampleNote: string;
  guardTitle: string;
  guardLead: string;
  /** What the guard does for each answer of Mailharpoon: [decision, effect]. */
  guardRows: [string, string][];
  guardNote: string;
  guardCovers: string;
  guardInstall: string;
  guardDocs: string;
  setupTitle: string;
  setupLead: string;
  setupClaude: string;
  setupOther: string;
  setupLocal: string;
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
    title: "Phishing-Prüfung für KI-Agenten (MCP)",
    description:
      "Mailharpoon als MCP-Server: KI-Agenten prüfen Links und Nachrichten auf Phishing, bevor sie eine Seite öffnen oder Daten eingeben. Mit Entscheidung allow, ask oder deny und Begründung.",
  },
  label: "FÜR KI-AGENTEN",
  title: "Phishing-Prüfung für KI-Agenten",
  lead: "KI-Agenten öffnen Links, lesen E-Mails und füllen Formulare aus. Über das Model Context Protocol (MCP) fragen sie Mailharpoon vorher, ob ein Link oder eine Nachricht sicher ist, und bekommen eine klare Entscheidung mit Begründung.",
  cta: "Zugang anfragen",
  ctaDocs: "Technische Doku auf GitHub",
  whyTitle: "Warum ein Agent Schutz braucht",
  whyLead: "Ein Agent liest Seiten, Nachrichten und Pakete, die Fremde geschrieben haben, und handelt danach. Drei Dinge sind dazu belegt.",
  why: [
    {
      head: "93 % Ja",
      text: "Laut Anthropic bestätigen Nutzer von Claude Code 93 % der Rückfragen ihres Agenten. Eine Rückfrage ist deshalb kein verlässlicher Schutz. Wirksam ist, was einen gefährlichen Aufruf gar nicht erst zulässt.",
      sources: [["Anthropic: Claude Code auto mode", "https://www.anthropic.com/engineering/claude-code-auto-mode"]],
    },
    {
      head: "Schaden über die Lieferkette",
      text: "Belegt ist ein Weg über das, was installiert wird. Im August 2025 sammelte Schadcode in manipulierten Versionen des Build-Werkzeugs Nx bei der Installation Zugangsdaten ein; er enthielt eine Anweisung an einen KI-Agenten, das Dateisystem zu durchsuchen. Der Sicherheitshinweis von Nx nennt KI-Agenten außerdem als einen der Wege, auf denen ein solches Paket ungewollt installiert wird.",
      sources: [["Nx: Sicherheitshinweis auf GitHub", "https://github.com/nrwl/nx/security/advisories/GHSA-cxm3-wv7p-598c"]],
    },
    {
      head: "Keine verlässliche Zahl",
      text: "Wie oft Agenten im Alltag gefährliche Links öffnen, hat bisher niemand verlässlich gemessen. Veröffentlicht sind Laborwerte, und selbst die Hersteller sehen das Problem nicht als gelöst an: Anthropic nennt auch 1 % erfolgreiche Angriffe ein bedeutendes Risiko. Wir messen deshalb selbst, wie gut ein Agent mit und ohne Mailharpoon entscheidet. Das Protokoll steht vor dem ersten Lauf im Repository.",
      sources: [["Anthropic: Schutz vor Prompt Injection", "https://www.anthropic.com/research/prompt-injection-defenses"], ["Unser Messprotokoll", "repo:reports/Messprotokoll Agent mit und ohne Mailharpoon.md"]],
    },
  ],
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
      what: "Prüft eine E-Mail (am besten mit Kopfzeilen), SMS oder Chatnachricht: Betrugsmuster auf Deutsch und Englisch nach festen Regeln, Absenderprüfung und bis zu drei Links mit der vollen Linkprüfung. Telefonnummern, E-Mail-Adressen, IBANs und Kartennummern werden vor jeder KI-Analyse entfernt.",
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
  guardTitle: "Werkzeug oder Wächter",
  guardLead: "Der MCP-Server ist ein Werkzeug: Der Agent ruft es auf, wenn er daran denkt. Der Link-Wächter ist ein Hook für Claude Code: Er läuft vor jedem Aufruf von WebFetch, Bash und MCP-Werkzeugen, ohne dass der Agent daran denken muss.",
  guardRows: [
    ["allow", "Der Wächter schweigt, der normale Ablauf geht weiter. Er genehmigt nie selbst einen Aufruf."],
    ["ask", "Sie werden gefragt, mit der Begründung von Mailharpoon."],
    ["deny", "Der Aufruf wird blockiert, und der Agent erfährt den Grund."],
  ],
  guardNote: "Weil Rückfragen fast immer bestätigt werden, fragt der Wächter so selten wie möglich: Bei unauffälligen Seiten schweigt er, erkanntes Phishing blockiert er, gefragt wird nur im Zweifel. In den Modi ohne Rückfragen (bypassPermissions, dontAsk) und im strengen Modus wird aus der Rückfrage eine Sperre. Adressen, die er als intern erkennt (localhost, private IP-Bereiche, Namen wie .local oder .internal), schickt er nicht an Mailharpoon.",
  guardCovers: "Abgedeckt sind WebFetch, Browser- und Abruf-Werkzeuge von MCP-Servern sowie curl und wget in Bash. Bash ist nicht lückenlos; die Anleitung nennt die Grenzen.",
  guardInstall: "Installation in Claude Code",
  guardDocs: "Anleitung und Einstellungen auf GitHub",
  setupTitle: "Einbinden",
  setupLead: "Der Server spricht Streamable HTTP. Der Zugangsschlüssel kommt in den Header Authorization.",
  setupClaude: "Claude Code",
  setupOther: "Cursor und andere Clients mit HTTP-Unterstützung",
  setupLocal: "Lokal aus dem Quellcode, über stdio",
  optionsTitle: "Cloud-Dienst oder selbst hosten",
  optionsLead: "Mailharpoon gibt es auf zwei Wegen: als Dienst, den wir betreiben, mit einem freien Kontingent zum Ausprobieren, oder auf Ihrem eigenen Server. Der Code ist Open Source, die Modelle sind frei für nichtkommerzielle Nutzung.",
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
      tag: "in Vorbereitung, derzeit kostenlos",
      items: ["Für Produkte und Teams mit höherem Bedarf", "Höhere Grenzen je Monat und je 10 Minuten", "Sagen Sie uns, wie viele Prüfungen Sie brauchen"],
      cta: "Bedarf melden",
      link: "more",
    },
    {
      name: "Selbst hosten",
      tag: "Code Open Source",
      items: ["Der Code unter MIT-Lizenz, die Modelle unter CC BY-NC 4.0", "Eigener Server, eigene Schlüssel für die Warnlisten", "Eigenes KI-Modell für die zweite Einschätzung, auch lokal", "Keine Grenze außer der eigenen Hardware"],
      cta: "Anleitung auf GitHub",
      link: "docs",
    },
  ],
  optionsNote: "Der Code steht unter der MIT-Lizenz. Alle Modelle stehen unter CC BY-NC 4.0 und dürfen nur nichtkommerziell genutzt werden. Für mitgelieferte Daten Dritter gelten deren Bedingungen, siehe NOTICE.md im Repository.",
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
    title: "Phishing checks for AI agents (MCP)",
    description:
      "Mailharpoon as an MCP server: AI agents check links and messages for phishing before they open a page or enter data, and get allow, ask or deny with the reasons.",
  },
  label: "FOR AI AGENTS",
  title: "Phishing checks for AI agents",
  lead: "AI agents open links, read e-mail and fill in forms. Through the Model Context Protocol (MCP) they ask Mailharpoon first whether a link or message is safe, and get a clear decision with the reasons.",
  cta: "Request access",
  ctaDocs: "Technical docs on GitHub",
  whyTitle: "Why an agent needs protection",
  whyLead: "An agent reads pages, messages and packages that strangers wrote, and acts on them. Three things are documented.",
  why: [
    {
      head: "93% yes",
      text: "According to Anthropic, users of Claude Code approve 93% of their agent's permission prompts. A prompt is therefore no reliable protection. What works is whatever stops a dangerous call from happening at all.",
      sources: [["Anthropic: Claude Code auto mode", "https://www.anthropic.com/engineering/claude-code-auto-mode"]],
    },
    {
      head: "Harm through the supply chain",
      text: "One documented path leads through what gets installed. In August 2025 malicious code in tampered versions of the build tool Nx collected credentials on installation; it contained an instruction for an AI agent to search the file system. The Nx security advisory also names AI agents as one of the ways such a package gets installed without anyone intending it.",
      sources: [["Nx: security advisory on GitHub", "https://github.com/nrwl/nx/security/advisories/GHSA-cxm3-wv7p-598c"]],
    },
    {
      head: "No reliable figure",
      text: "Nobody has reliably measured how often agents open dangerous links in everyday use. What is published are lab results, and even the vendors do not consider the problem solved: Anthropic calls even 1% of successful attacks a meaningful risk. So we measure ourselves how well an agent decides with and without Mailharpoon. The protocol is in the repository before the first run.",
      sources: [["Anthropic: prompt injection defenses", "https://www.anthropic.com/research/prompt-injection-defenses"], ["Our measurement protocol", "repo:reports/Messprotokoll Agent mit und ohne Mailharpoon.md"]],
    },
  ],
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
      what: "Checks an e-mail (ideally with headers), SMS or chat message: scam patterns in German and English by fixed rules, sender authentication and up to three links with the full link check. Phone numbers, e-mail addresses, IBANs and card numbers are removed before any AI analysis.",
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
  guardTitle: "Tool or guard",
  guardLead: "The MCP server is a tool: the agent calls it when it thinks of it. The link guard is a hook for Claude Code: it runs before every call to WebFetch, Bash and MCP tools, without the agent having to think of it.",
  guardRows: [
    ["allow", "The guard stays silent and the normal flow continues. It never approves a call itself."],
    ["ask", "You are asked, with Mailharpoon's reasons."],
    ["deny", "The call is blocked, and the agent is told why."],
  ],
  guardNote: "Because prompts are almost always approved, the guard asks as rarely as it can: it stays silent for unremarkable sites, blocks detected phishing, and asks only when in doubt. In the modes without prompts (bypassPermissions, dontAsk) and in strict mode, the question becomes a block. Addresses it recognises as internal (localhost, private IP ranges, names such as .local or .internal) are not sent to Mailharpoon.",
  guardCovers: "Covered: WebFetch, browser and fetch tools of MCP servers, and curl and wget in Bash. Bash is not complete; the guide lists the limits.",
  guardInstall: "Install in Claude Code",
  guardDocs: "Guide and settings on GitHub",
  setupTitle: "Connect",
  setupLead: "The server speaks Streamable HTTP. The access key goes into the Authorization header.",
  setupClaude: "Claude Code",
  setupOther: "Cursor and other clients with HTTP support",
  setupLocal: "Locally from the source code, over stdio",
  optionsTitle: "Cloud service or self-hosted",
  optionsLead: "Mailharpoon comes in two ways: as a service we run, with a free quota to try it, or on your own server. The code is open source, the models are free for non-commercial use.",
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
      tag: "in preparation, currently free of charge",
      items: ["For products and teams that need more", "Higher limits per month and per 10 minutes", "Tell us how many checks you need"],
      cta: "Tell us what you need",
      link: "more",
    },
    {
      name: "Self-hosted",
      tag: "code open source",
      items: ["The code under the MIT license, the models under CC BY-NC 4.0", "Your own server, your own keys for the threat lists", "Your own AI model for the second opinion, local if you like", "No limit but your own hardware"],
      cta: "Guide on GitHub",
      link: "docs",
    },
  ],
  optionsNote: "The code is under the MIT license. All models are licensed CC BY-NC 4.0 and may only be used non-commercially. Third-party data shipped with the code keeps its own terms, see NOTICE.md in the repository.",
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

// What check_message says about AI analysis while the MCP server runs without it (MCP_AI unset,
// or no AI provider; see src/app/api/mcp/route.ts).
const MESSAGE_AI = {
  de: [
    "Telefonnummern, E-Mail-Adressen, IBANs und Kartennummern werden vor jeder KI-Analyse entfernt.",
    "Solange die KI-Schicht aus ist, geht nichts an einen KI-Dienst; ist sie an, werden vorher Telefonnummern, E-Mail-Adressen, IBANs und Kartennummern entfernt. Namen und Anschriften werden nicht entfernt.",
  ],
  en: [
    "Phone numbers, e-mail addresses, IBANs and card numbers are removed before any AI analysis.",
    "Nothing is sent to an AI service while the AI layer is off; when it is on, phone numbers, e-mail addresses, IBANs and card numbers are removed first. Names and street addresses are not removed.",
  ],
} as const;

const mcpAiOn = (env: Record<string, string | undefined>) => env.MCP_AI === "1" && (aiEnabled("page", env) || aiEnabled("message", env));

/** The page texts, following whether the MCP server uses an AI analysis. */
export function mcpPage(locale: Locale, env: Record<string, string | undefined> = process.env): McpPage {
  const p = MCP_PAGE[locale];
  if (mcpAiOn(env)) return p;
  const [from, to] = MESSAGE_AI[locale];
  const tools = p.tools.map((t) => (t.name === "check_message" ? { ...t, what: t.what.replace(from, to) } : t));
  if (tools.every((t, i) => t.what === p.tools[i].what)) throw new Error(`mcp-page: "${from}" not found`);
  return { ...p, tools };
}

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
