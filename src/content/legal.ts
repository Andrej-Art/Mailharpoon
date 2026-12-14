// Legal notice (Impressum, § 5 DDG and § 18 Abs. 2 MStV) and privacy policy (Art. 13 GDPR).
// The operator's details are kept in one place below. The privacy policy describes the data flows
// of the code as of November 2026: when a new external service is added, add it here as well.

/** Operator details. Fill in before publishing; the pages refuse to build with placeholders left. */
export const OPERATOR = {
  name: "Andrej Artuschenko",
  street: "Erich-Kästner-Straße 110",
  city: "63329 Egelsbach",
  country: "Deutschland",
  email: "mailharpoon@gmail.com",
  /** A second fast way to reach the operator besides e-mail (phone number), or empty when e-mail only. */
  phone: "",
  /** Data protection authority of the operator's federal state. */
  authority: {
    name: "Der Hessische Beauftragte für Datenschutz und Informationsfreiheit, Gustav-Stresemann-Ring 1, 65189 Wiesbaden",
    url: "https://datenschutz.hessen.de",
  },
  updated: "2026-12-13",
};

export const hasPlaceholders = () => JSON.stringify(OPERATOR).includes("‹");

/** The legal pages go live only once the operator details are filled in; locally they always show. */
export const legalPagesLive = () => !hasPlaceholders() || process.env.VERCEL_ENV !== "production";

export interface LegalSection {
  h: string;
  p?: string[];
  list?: string[];
  /** Paragraphs after the list. */
  after?: string[];
}

const SITE = "https://mailharpoon.vercel.app";

const address = () => [OPERATOR.name, OPERATOR.street, OPERATOR.city].join("\n");

export function legalNotice(locale: "de" | "en"): { title: string; lead: string; sections: LegalSection[] } {
  const contact = [
    `E-Mail: ${OPERATOR.email}`,
    `${locale === "de" ? "Kontaktformular" : "Contact form"}: ${SITE}/${locale}/kontakt`,
    ...(OPERATOR.phone ? [`${locale === "de" ? "Telefon" : "Phone"}: ${OPERATOR.phone}`] : []),
  ];
  if (locale === "de")
    return {
      title: "Impressum",
      lead: "Mailharpoon ist ein privates, nicht kommerzielles Projekt. Es gibt keine Werbung, keine Bezahlangebote und keine Nutzerkonten.",
      sections: [
        { h: "Angaben gemäß § 5 DDG", p: [address()] },
        { h: "Kontakt", p: contact },
        { h: "Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV", p: [address()] },
        {
          h: "Hinweis zu den Bewertungen",
          p: [
            "Mailharpoon bewertet Links und Nachrichten automatisch. Das Ergebnis ist eine Einschätzung und keine Garantie. Für Entscheidungen, die auf Grundlage einer Bewertung getroffen werden, übernehmen wir keine Haftung.",
            "Die Liste der Domains, die gerade im Umlauf sind, entsteht ebenfalls automatisch: aus Prüfungen auf Mailharpoon und aus öffentlichen Warnlisten. Wenn Ihre Domain dort zu Unrecht erscheint, schreiben Sie uns bitte. Wir prüfen den Fall und entfernen den Eintrag, wenn er falsch ist.",
          ],
        },
        {
          h: "Haftung für Inhalte und Links",
          p: [
            "Die Inhalte dieser Seiten wurden mit Sorgfalt erstellt. Für Richtigkeit, Vollständigkeit und Aktualität können wir jedoch keine Gewähr übernehmen.",
            "Diese Website enthält Links zu externen Websites, auf deren Inhalte wir keinen Einfluss haben. Für diese Inhalte ist stets der jeweilige Anbieter verantwortlich. Bei Bekanntwerden von Rechtsverletzungen entfernen wir solche Links umgehend.",
            "Die Zusammenfassungen unter „Aktuelles“ fassen Meldungen der genannten Quellen in eigenen Worten zusammen und verlinken auf das Original.",
          ],
        },
        {
          h: "Quellcode",
          p: ["Der Quellcode von Mailharpoon steht unter der MIT-Lizenz und ist auf GitHub öffentlich einsehbar: https://github.com/Andrej-Art/Mailharpoon"],
        },
      ],
    };
  return {
    title: "Legal notice",
    lead: "Mailharpoon is a private, non-commercial project. There are no ads, no paid offers and no user accounts.",
    sections: [
      { h: "Information pursuant to § 5 DDG (German Digital Services Act)", p: [address() + `\n${OPERATOR.country === "Deutschland" ? "Germany" : OPERATOR.country}`] },
      { h: "Contact", p: contact },
      { h: "Responsible for content pursuant to § 18 (2) MStV", p: [address()] },
      {
        h: "About the ratings",
        p: [
          "Mailharpoon rates links and messages automatically. The result is an assessment, not a guarantee. We accept no liability for decisions made on the basis of a rating.",
          "The list of domains currently in circulation is also generated automatically, from checks on Mailharpoon and from public warning lists. If your domain appears there wrongly, please write to us. We will review the case and remove the entry if it is wrong.",
        ],
      },
      {
        h: "Liability for content and links",
        p: [
          "The content of these pages was created with care. We cannot, however, guarantee that it is correct, complete and up to date.",
          "This website links to external websites whose content we cannot influence. The respective provider is always responsible for that content. If we become aware of a legal violation, we remove such links immediately.",
          "The summaries under “News” summarise reports from the named sources in our own words and link to the original.",
        ],
      },
      { h: "Source code", p: ["Mailharpoon's source code is published under the MIT licence on GitHub: https://github.com/Andrej-Art/Mailharpoon"] },
    ],
  };
}

export function privacyPolicy(locale: "de" | "en"): { title: string; lead: string; updated: string; sections: LegalSection[] } {
  const a = OPERATOR.authority;
  if (locale === "de")
    return {
      title: "Datenschutzerklärung",
      lead: "Mailharpoon braucht keine Anmeldung, setzt kein Tracking und keine Werbung ein und speichert die geprüften Links und Nachrichten nicht. Hier steht genau, welche Daten bei der Nutzung trotzdem verarbeitet werden, von wem und warum.",
      updated: "Stand: 14. Dezember 2026",
      sections: [
        { h: "1. Verantwortlicher", p: [`${address()}\nE-Mail: ${OPERATOR.email}`, "Einen Datenschutzbeauftragten gibt es nicht, weil keine Pflicht dazu besteht. Fragen zum Datenschutz richten Sie bitte an die oben genannte Adresse."] },
        {
          h: "2. Hosting und Server-Protokolle",
          p: [
            "Die Website läuft bei Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA. Beim Aufruf jeder Seite verarbeitet Vercel technisch notwendige Daten: IP-Adresse, Zeitpunkt, aufgerufene Adresse, Browser-Kennung (User-Agent) und Referrer. Das ist nötig, um die Seite auszuliefern und gegen Angriffe zu schützen.",
            "Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einem sicheren, funktionierenden Angebot). Vercel ist unter dem EU-US Data Privacy Framework zertifiziert. Mit Vercel besteht ein Vertrag über die Auftragsverarbeitung. Die Protokolle werden von Vercel nach kurzer Zeit gelöscht.",
          ],
        },
        {
          h: "3. Prüfung von Links, Nachrichten und Screenshots",
          p: [
            "Wenn Sie einen Link, eine Nachricht oder einen Screenshot prüfen lassen, wird der Inhalt an unseren Server übertragen und dort ausgewertet. Für Links ruft unser Server die Zielseite selbst auf, auch in einem abgeschotteten Browser, damit Ihr Gerät nicht mit ihr in Kontakt kommt. QR-Codes und der Text von Screenshots werden direkt auf Ihrem Gerät gelesen (Texterkennung Tesseract im Browser); das Bild selbst wird nicht übertragen, nur der erkannte Text wie eine eingefügte Nachricht.",
            "Wir speichern die geprüften Inhalte nicht und verknüpfen sie nicht mit Ihrer IP-Adresse. Nach Abschluss der Prüfung werden sie verworfen. Bitte fügen Sie trotzdem keine Passwörter, PINs oder TANs ein.",
            "Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Erbringung der von Ihnen angeforderten Prüfung).",
          ],
        },
        {
          h: "4. Externe Prüfdienste",
          p: ["Für die Prüfung eines Links fragt unser Server öffentliche Sicherheitsdienste ab. Diese erhalten nur den geprüften Link, seine Domain oder die IP-Adresse des Zielservers, nicht Ihre IP-Adresse:"],
          list: [
            "Google Web Risk (Google Cloud EMEA Limited, 70 Sir John Rogerson’s Quay, Dublin 2, Irland) oder Google Safe Browsing (Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland), je nach Betriebsart: Abgleich mit Googles Liste gefährlicher Seiten",
            "URLhaus (abuse.ch, Berner Fachhochschule, Schweiz): Abgleich mit bekannten Schadlinks",
            "Quad9 (Quad9 Foundation, Zürich, Schweiz): DNS-Abfragen und Sperrlisten",
            "Registrierungsstellen der Domain-Endungen über RDAP: Alter und Status der Domain",
            "crt.sh (Sectigo Limited, Vereinigtes Königreich): öffentliche Protokolle ausgestellter Zertifikate",
            "ipwho.is: Land und Netzbetreiber des Zielservers",
          ],
        },
        {
          h: "5. KI-Analyse",
          p: [
            "Für die zweite Meinung nutzen wir das Sprachmodell Claude von Anthropic PBC, 548 Market Street, PMB 90375, San Francisco, CA 94104, USA. Übermittelt werden der Text und Aufbau der geprüften Seite, ein Bildschirmfoto der Zielseite und der Text geprüfter Nachrichten. Telefonnummern, E-Mail-Adressen, IBANs und Kartennummern in Nachrichten entfernen wir vorher automatisch.",
            "Anthropic verwendet über die Schnittstelle übermittelte Daten nach eigenen Angaben nicht zum Training seiner Modelle und löscht sie nach kurzer Zeit. Die Übermittlung in die USA erfolgt auf Grundlage der EU-Standardvertragsklauseln. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.",
          ],
        },
        {
          h: "6. Liste gefährlicher Domains",
          p: [
            "Stuft Mailharpoon einen Link als gefährlich ein, zählen wir nur seine Domain und die nachgeahmte Marke, um vor Seiten zu warnen, die gerade im Umlauf sind. Wie viele verschiedene Personen eine Domain geprüft haben, schätzen wir über einen täglich wechselnden, mit einem Geheimwert gebildeten Hashwert. Ihre IP-Adresse, der vollständige Link und Nachrichten werden dabei nicht gespeichert, und der Hashwert lässt sich nicht auf Ihre IP-Adresse zurückführen. Die Daten liegen bei Upstash Inc. und werden nach 9 Tagen automatisch gelöscht.",
            "Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse, andere vor aktuellen Betrugsseiten zu warnen).",
          ],
        },
        {
          h: "7. Schutz vor Missbrauch",
          p: ["Damit der Dienst nicht automatisiert überlastet wird, begrenzen wir die Zahl der Prüfungen pro IP-Adresse. Dafür wird Ihre IP-Adresse höchstens 10 Minuten im Arbeitsspeicher des Servers gehalten und nicht dauerhaft gespeichert. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO."],
        },
        {
          h: "8. Schnittstelle für KI-Agenten (MCP)",
          p: [
            "Programme und KI-Agenten können Links und Nachrichten über eine Schnittstelle prüfen lassen (Model Context Protocol, Adresse /api/mcp). Für die geprüften Inhalte gilt dasselbe wie auf der Website (Abschnitte 3 bis 5): Sie werden nur für die Prüfung verarbeitet und danach verworfen, nicht gespeichert. Bei der gründlichen Prüfung kann die KI-Analyse aus Abschnitt 5 hinzukommen.",
            "Nachrichten, die ein Agent prüfen lässt, enthalten oft personenbezogene Daten Dritter, etwa Absender und Empfänger einer E-Mail. Wer die Schnittstelle für Nachrichten anderer Personen nutzt, etwa ein Unternehmen für die E-Mails seiner Beschäftigten oder Kunden, braucht dafür in der Regel einen Vertrag über die Auftragsverarbeitung (Art. 28 DSGVO). Sprechen Sie uns dazu an.",
            "Für Zugangsschlüssel speichern wir einen Hashwert des Schlüssels (nicht den Schlüssel selbst), den Namen, für den er ausgegeben wurde, das Erstellungsdatum, die vereinbarten Kontingente und die Zahl der Prüfungen pro Monat. Die Monatszahlen werden nach etwa 13 Monaten automatisch gelöscht, die übrigen Angaben, wenn der Schlüssel gelöscht wird.",
            "Um die Zahl der Anfragen zu begrenzen, zählen wir die Prüfungen je Schlüssel oder, ohne Schlüssel, je gekürztem Hashwert der IP-Adresse für jeweils 10 Minuten. Der Zähler wird danach automatisch gelöscht. Diese Daten liegen bei Upstash Inc.",
            "Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Erbringung der angeforderten Prüfung und Bereitstellung des Schlüssels), für die Begrenzung der Anfragen Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse am Schutz vor Missbrauch).",
          ],
        },
        {
          h: "9. Cookies und lokaler Speicher",
          p: ["Mailharpoon setzt kein Tracking ein. Gespeichert wird nur, was Sie selbst einstellen:"],
          list: [
            "Cookie „mh-lang“: die Sprache, die Sie über den Sprachknopf gewählt haben. Es wird erst beim Umschalten gesetzt und ist ein Jahr gültig.",
            "Lokaler Speicher „mh-theme“: ob Sie den hellen oder dunklen Modus gewählt haben.",
            "Lokaler Speicher „mh-notice“: dass Sie den Datenschutz-Hinweis geschlossen haben.",
          ],
          after: ["Diese Einträge sind für die von Ihnen gewünschte Funktion unbedingt erforderlich und brauchen deshalb keine Einwilligung (§ 25 Abs. 2 Nr. 2 TDDDG). Sie verlassen Ihr Gerät nicht, nur das Sprach-Cookie wird beim Seitenaufruf mitgesendet, damit die Seite in Ihrer Sprache öffnet. Sie können alle Einträge jederzeit in Ihrem Browser löschen."],
        },
        {
          h: "10. Aktuelles und externe Links",
          p: [
            "Die Meldungen unter „Aktuelles“ lädt unser Server aus den öffentlichen Feeds der genannten Quellen. Zusammengefasst werden sie von einem offenen Sprachmodell (Gemma), das auf einem Server von GitHub läuft, ohne Anfrage an einen KI-Dienst. Daten von Besuchern sind daran nicht beteiligt.",
            "Links zu anderen Websites, zu GitHub oder zu Feed-Readern wie Feedly und Inoreader werden erst aufgerufen, wenn Sie sie anklicken. Dann gilt die Datenschutzerklärung des jeweiligen Anbieters.",
          ],
        },
        {
          h: "11. Kontaktformular und E-Mail",
          p: [
            "Wenn Sie uns schreiben, verwenden wir Ihre Angaben nur, um Ihre Anfrage zu beantworten, und löschen sie, wenn sie erledigt ist. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO.",
            "Wenn Sie sich für einen geplanten Bezahltarif vormerken lassen, bewahren wir Ihre Nachricht auf, bis der Tarif startet und wir Sie darüber informiert haben, oder bis Sie die Vormerkung widerrufen. Dafür genügt eine formlose E-Mail. Rechtsgrundlage ist Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).",
            "Nachrichten aus dem Kontaktformular (Thema, E-Mail-Adresse, Nachricht und freiwillig Name und betroffener Link) speichert Mailharpoon nicht. Sie werden über den Versanddienst Resend (Resend, Inc., USA) als E-Mail an uns weitergeleitet. Die Übermittlung in die USA erfolgt auf Grundlage der EU-Standardvertragsklauseln. Zum Schutz vor Spam wird Ihre IP-Adresse höchstens eine Stunde im Arbeitsspeicher des Servers gehalten.",
          ],
        },
        {
          h: "12. Ihre Rechte",
          p: [
            "Sie haben das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18) und Datenübertragbarkeit (Art. 20). Da wir geprüfte Inhalte nicht speichern und außer Zugangsschlüsseln für die Schnittstelle keine Konten führen, liegen zu Ihrer Person bei uns in der Regel keine Daten vor.",
            "Widerspruchsrecht: Soweit wir Daten auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO verarbeiten, können Sie aus Gründen, die sich aus Ihrer besonderen Situation ergeben, jederzeit widersprechen (Art. 21 DSGVO).",
            `Sie können sich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel bei der für uns zuständigen: ${a.name}, ${a.url}`,
          ],
        },
        {
          h: "13. Automatisierte Bewertungen",
          p: ["Mailharpoon bewertet Links und Nachrichten automatisch. Diese Bewertung betrifft den geprüften Inhalt, nicht Sie als Person, und hat für Sie keine rechtliche Wirkung. Eine automatisierte Entscheidung im Sinne von Art. 22 DSGVO findet nicht statt."],
        },
      ],
    };
  return {
    title: "Privacy policy",
    lead: "Mailharpoon needs no sign-up, uses no tracking and no ads, and does not store the links and messages you check. This page explains exactly which data is still processed when you use it, by whom and why.",
    updated: "Last updated: 14 December 2026",
    sections: [
      { h: "1. Controller", p: [`${address()}\nGermany\nE-mail: ${OPERATOR.email}`, "There is no data protection officer, as none is required. Please send any privacy questions to the address above."] },
      {
        h: "2. Hosting and server logs",
        p: [
          "The website runs on Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA. Whenever a page is requested, Vercel processes technically necessary data: IP address, time, requested address, browser identifier (user agent) and referrer. This is needed to deliver the page and to protect it against attacks.",
          "The legal basis is Art. 6(1)(f) GDPR (legitimate interest in a secure, working service). Vercel is certified under the EU-US Data Privacy Framework, and a data processing agreement is in place. Vercel deletes the logs after a short time.",
        ],
      },
      {
        h: "3. Checking links, messages and screenshots",
        p: [
          "When you check a link, a message or a screenshot, the content is sent to our server and analysed there. For links, our server opens the destination itself, including in an isolated browser, so your device never touches it. QR codes and the text of screenshots are read on your device (Tesseract text recognition in the browser); the image itself is not sent, only the recognised text, like a pasted message.",
          "We do not store the checked content and do not link it to your IP address. It is discarded once the check is complete. Please still do not paste passwords, PINs or one-time codes.",
          "The legal basis is Art. 6(1)(b) GDPR (providing the check you requested).",
        ],
      },
      {
        h: "4. External security services",
        p: ["To check a link, our server queries public security services. They receive only the checked link, its domain or the IP address of the destination server, never your IP address:"],
        list: [
          "Google Web Risk (Google Cloud EMEA Limited, 70 Sir John Rogerson’s Quay, Dublin 2, Ireland) or Google Safe Browsing (Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Ireland), depending on the setup: Google's list of dangerous sites",
          "URLhaus (abuse.ch, Bern University of Applied Sciences, Switzerland): known malicious links",
          "Quad9 (Quad9 Foundation, Zurich, Switzerland): DNS lookups and blocklists",
          "Domain registries via RDAP: age and status of the domain",
          "crt.sh (Sectigo Limited, United Kingdom): public logs of issued certificates",
          "ipwho.is: country and network of the destination server",
        ],
      },
      {
        h: "5. AI analysis",
        p: [
          "For the second opinion we use the language model Claude by Anthropic PBC, 548 Market Street, PMB 90375, San Francisco, CA 94104, USA. We send the text and structure of the checked page, a screenshot of the destination and the text of checked messages. Phone numbers, e-mail addresses, IBANs and card numbers in messages are removed automatically beforehand.",
          "According to Anthropic, data sent through its API is not used to train its models and is deleted after a short time. The transfer to the USA is based on the EU standard contractual clauses. The legal basis is Art. 6(1)(b) GDPR.",
        ],
      },
      {
        h: "6. List of dangerous domains",
        p: [
          "When Mailharpoon rates a link as dangerous, we count only its domain and the imitated brand, to warn about sites currently in circulation. How many different people checked a domain is estimated from a hash that changes daily and is formed with a secret value. Your IP address, the full link and messages are not stored, and the hash cannot be traced back to your IP address. The data is held by Upstash Inc. and deleted automatically after 9 days.",
          "The legal basis is Art. 6(1)(f) GDPR (legitimate interest in warning others about current scam sites).",
        ],
      },
      { h: "7. Abuse protection", p: ["To keep the service from being overloaded automatically, we limit the number of checks per IP address. For this, your IP address is kept in the server's memory for at most 10 minutes and never stored permanently. The legal basis is Art. 6(1)(f) GDPR."] },
      {
        h: "8. Interface for AI agents (MCP)",
        p: [
          "Programs and AI agents can have links and messages checked through an interface (Model Context Protocol, address /api/mcp). The checked content is treated as on the website (sections 3 to 5): it is processed only for the check and then discarded, not stored. The thorough check may add the AI analysis described in section 5.",
          "Messages an agent has checked often contain personal data of third parties, such as the sender and recipients of an e-mail. Anyone who uses the interface for other people's messages, for example a company for the e-mails of its staff or customers, will usually need a data processing agreement (Art. 28 GDPR). Please contact us about this.",
          "For access keys we store a hash of the key (not the key itself), the name it was issued to, the date it was created, the agreed quotas and the number of checks per month. The monthly figures are deleted automatically after about 13 months, the other details when the key is deleted.",
          "To limit the number of requests, we count checks per key or, without a key, per shortened hash of the IP address, for 10 minutes at a time. The counter is then deleted automatically. This data is held by Upstash Inc.",
          "The legal basis is Art. 6(1)(b) GDPR (providing the requested check and the key) and, for limiting requests, Art. 6(1)(f) GDPR (legitimate interest in preventing abuse).",
        ],
      },
      {
        h: "9. Cookies and local storage",
        p: ["Mailharpoon uses no tracking. Only what you set yourself is stored:"],
        list: [
          "Cookie “mh-lang”: the language you picked with the language switch. It is only set when you switch and is valid for one year.",
          "Local storage “mh-theme”: whether you picked the light or dark mode.",
          "Local storage “mh-notice”: that you closed the privacy note.",
        ],
        after: ["These entries are strictly necessary for the function you asked for and therefore need no consent (§ 25(2) no. 2 TDDDG). They stay on your device; only the language cookie is sent with page requests so the site opens in your language. You can delete all of them in your browser at any time."],
      },
      {
        h: "10. News and external links",
        p: [
          "Our server loads the items under “News” from the public feeds of the named sources. They are summarised by an open language model (Gemma) that runs on a GitHub server, without a request to an AI service. No visitor data is involved.",
          "Links to other websites, to GitHub or to feed readers such as Feedly and Inoreader are only opened when you click them. The privacy policy of that provider then applies.",
        ],
      },
      {
        h: "11. Contact form and e-mail",
        p: [
          "If you write to us, we use your details only to answer your request and delete them once it is settled. The legal basis is Art. 6(1)(f) GDPR.",
          "If you join the waitlist for a planned paid plan, we keep your message until the plan starts and we have told you about it, or until you withdraw from the waitlist. An informal e-mail is enough for that. The legal basis is your consent (Art. 6(1)(a) GDPR).",
          "Mailharpoon does not store messages from the contact form (topic, e-mail address, message and, optionally, name and the link concerned). They are forwarded to us as an e-mail through the delivery service Resend (Resend, Inc., USA). The transfer to the USA is based on the EU standard contractual clauses. To prevent spam, your IP address is kept in the server's memory for at most one hour.",
        ],
      },
      {
        h: "12. Your rights",
        p: [
          "You have the right of access (Art. 15 GDPR), rectification (Art. 16), erasure (Art. 17), restriction of processing (Art. 18) and data portability (Art. 20). As we do not store checked content and keep no accounts apart from access keys for the interface, we usually hold no data about you.",
          "Right to object: where we process data on the basis of Art. 6(1)(f) GDPR, you may object at any time on grounds relating to your particular situation (Art. 21 GDPR).",
          `You can also lodge a complaint with a data protection authority, for example the one responsible for us: ${a.name}, ${a.url}`,
        ],
      },
      { h: "13. Automated ratings", p: ["Mailharpoon rates links and messages automatically. The rating concerns the checked content, not you as a person, and has no legal effect on you. No automated decision within the meaning of Art. 22 GDPR takes place."] },
    ],
  };
}
