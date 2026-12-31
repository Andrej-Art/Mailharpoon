// Legal notice (Impressum, § 5 DDG and § 18 Abs. 2 MStV) and privacy policy (Art. 13 GDPR).
// The operator's details are kept in one place below. The privacy policy describes the data flows
// of the code as of November 2026: when a new external service is added, add it here as well.
import { SITE_URL } from "@/lib/seo";
import { analyticsProvider, analyticsHost } from "@/lib/analytics";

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

const SITE = SITE_URL;

const address = () => [OPERATOR.name, OPERATOR.street, OPERATOR.city].join("\n");

/** Visitor statistics are off unless NEXT_PUBLIC_ANALYTICS names a provider; the texts below follow that setting. */
const STATS = analyticsProvider();
function statsParagraphs(locale: "de" | "en"): string[] {
  if (!STATS) return [];
  const host = analyticsHost();
  const ownServer = STATS === "plausible" && host !== "https://plausible.io";
  if (locale === "de") {
    const who =
      STATS === "vercel"
        ? "mit Vercel Web Analytics, einem Dienst des oben genannten Hosters"
        : ownServer
          ? `mit der Open-Source-Software Plausible auf einem von uns betriebenen Server (${host.replace(/^https?:\/\//, "")})`
          : "mit Plausible Analytics (Plausible Insights OÜ, Västriku tn 2, 50403 Tartu, Estland), gehostet in der EU";
    return [
      `Besuchsstatistik: Um zu sehen, wie viele Menschen Mailharpoon nutzen und über welche Seiten sie kommen, zählen wir Seitenaufrufe ${who}. Dabei wird kein Cookie gesetzt und niemand wiedererkannt: Aus IP-Adresse und Browser-Kennung entsteht ein Hash mit täglich wechselndem Salz, der nach 24 Stunden keinem Gerät mehr zugeordnet werden kann; die IP-Adresse selbst wird nicht gespeichert. Wir sehen Seitenaufrufe, Herkunftsseite, Land, Browser und Gerätetyp, nie Personen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse, das Angebot zu verstehen und zu verbessern). Eine Einwilligung ist nicht nötig, weil nichts auf Ihrem Gerät gespeichert oder ausgelesen wird (§ 25 TDDDG).${STATS === "plausible" && !ownServer ? " Der Vertrag über die Auftragsverarbeitung ist Teil der Nutzungsbedingungen von Plausible." : ""}`,
    ];
  }
  const who =
    STATS === "vercel"
      ? "with Vercel Web Analytics, a service of the hosting provider named above"
      : ownServer
        ? `with the open-source software Plausible on a server we run ourselves (${host.replace(/^https?:\/\//, "")})`
        : "with Plausible Analytics (Plausible Insights OÜ, Västriku tn 2, 50403 Tartu, Estonia), hosted in the EU";
  return [
    `Visitor statistics: To see how many people use Mailharpoon and which pages they come from, we count page views ${who}. No cookie is set and nobody is recognised: IP address and browser identifier are turned into a hash with a salt that changes daily, so after 24 hours it can no longer be linked to any device, and the IP address itself is not stored. We see page views, referring page, country, browser and device type, never people. The legal basis is Art. 6(1)(f) GDPR (legitimate interest in understanding and improving the service). No consent is needed, because nothing is stored on or read from your device (§ 25 TDDDG).${STATS === "plausible" && !ownServer ? " The data processing agreement is part of Plausible's terms of service." : ""}`,
  ];
}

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
          p: ["Der Quellcode steht unter der MIT-Lizenz. Die trainierten Modelle stehen unter CC BY-NC 4.0 und dürfen nur nichtkommerziell genutzt werden. Der Quellcode ist auf GitHub öffentlich einsehbar: https://github.com/Andrej-Art/Mailharpoon"],
        },
        {
          h: "Bildnachweis",
          p: [
            "Die Collagen auf dieser Website sind KI-erzeugt nach Art alter Stiche (Higgsfield, Dezember 2026) und von uns gerastert; sie sind als KI-erzeugt gekennzeichnet. Die Figur auf der Mailharpoon-Karte, der Harpunier mit dem aufgespießten Brief, ist eine Comic-Linienzeichnung, KI-erzeugt nach dem früheren Maskottchen (Higgsfield, Dezember 2026) und als KI-erzeugt gekennzeichnet. Die Walfang-Szene: A. Burnham Shute, Illustration zu Moby-Dick, 1892, gemeinfrei.",
          ],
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
      { h: "Source code", p: ["The source code is under the MIT license. The trained models are licensed CC BY-NC 4.0 and may only be used non-commercially. The source code is published on GitHub: https://github.com/Andrej-Art/Mailharpoon"] },
      {
        h: "Image credits",
        p: [
          "The collages on this website are AI-generated in the manner of antique engravings (Higgsfield, December 2026) and halftoned by us; they are labelled as AI-generated. The figure on the Mailharpoon card, the harpooner with the pierced letter, is a comic line drawing, AI-generated after the former mascot (Higgsfield, December 2026) and labelled as AI-generated. The whaling scene: A. Burnham Shute, illustration for Moby-Dick, 1892, public domain.",
        ],
      },
    ],
  };
}

export function privacyPolicy(locale: "de" | "en"): { title: string; lead: string; updated: string; sections: LegalSection[] } {
  const a = OPERATOR.authority;
  if (locale === "de")
    return {
      title: "Datenschutzerklärung",
      lead: STATS
        ? "Mailharpoon braucht keine Anmeldung, setzt keine Werbung und keine Tracking-Cookies ein, zählt Besuche nur ohne Cookies und ohne Wiedererkennung (Abschnitt 2) und speichert die geprüften Links und Nachrichten nicht. Hier steht genau, welche Daten bei der Nutzung trotzdem verarbeitet werden, von wem und warum."
        : "Mailharpoon braucht keine Anmeldung, setzt kein Tracking und keine Werbung ein und speichert die geprüften Links und Nachrichten nicht. Hier steht genau, welche Daten bei der Nutzung trotzdem verarbeitet werden, von wem und warum.",
      updated: "Stand: 31. Dezember 2026",
      sections: [
        { h: "1. Verantwortlicher", p: [`${address()}\nE-Mail: ${OPERATOR.email}`, "Einen Datenschutzbeauftragten gibt es nicht, weil keine Pflicht dazu besteht. Fragen zum Datenschutz richten Sie bitte an die oben genannte Adresse."] },
        {
          h: "2. Hosting und Server-Protokolle",
          p: [
            "Die Website läuft bei Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA. Beim Aufruf jeder Seite verarbeitet Vercel technisch notwendige Daten: IP-Adresse, Zeitpunkt, aufgerufene Adresse, Browser-Kennung (User-Agent) und Referrer. Das ist nötig, um die Seite auszuliefern und gegen Angriffe zu schützen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einem sicheren, funktionierenden Angebot). Vercel hat seinen Sitz in den USA, die Daten können dort verarbeitet werden. Wir nutzen derzeit den kostenlosen Tarif von Vercel. Für diesen Tarif besteht nach unserem Kenntnisstand kein gesonderter Vertrag über die Auftragsverarbeitung mit Vercel; ein solcher Vertrag gilt nach Vercels Bedingungen nur für die Tarife Pro und Enterprise. Wir prüfen den Wechsel in einen Tarif mit Vertrag oder zu einem Anbieter in der EU und passen diese Erklärung dann an.",
            ...statsParagraphs("de"),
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
            "Google Web Risk (Google Cloud EMEA Limited, 70 Sir John Rogerson’s Quay, Dublin 2, Irland): Abgleich mit Googles Liste gefährlicher Seiten. Mit Google besteht für diesen Dienst nach den Google-Cloud-Bedingungen ein Vertrag über die Auftragsverarbeitung (Cloud Data Processing Addendum), der Teil dieser Bedingungen ist. Damit die Kosten begrenzt bleiben, gilt ein Tageslimit für Abfragen bei Google. Ist es erreicht oder schlägt die Abfrage fehl, kann das Ergebnis diese Prüfung als „nicht geprüft“ ausweisen und ein Urteil unter Vorbehalt geben.",
            "Quad9 (Quad9 Foundation, Zürich, Schweiz): DNS-Abfragen und Sperrlisten",
            "VeriSign, Inc. (USA), Registrierungsstelle für .com und .net, über RDAP: Alter und Status der Domain. Andere Domain-Endungen, auch .de, fragen wir nicht ab. Das Ergebnis je Domain (Registrierungsdatum, Ablauf, Status, Registrar) halten wir bis zu 30 Tage bei Upstash Inc. vor; es enthält keine Angaben über Sie. Ist unser Kontingent an Abfragen ausgeschöpft, fragen wir nicht ab; beim Alter steht dann „nicht geprüft“.",
            "crt.sh (Sectigo Limited, Vereinigtes Königreich): öffentliche Protokolle ausgestellter Zertifikate",
            "ipwho.is: Land und Netzbetreiber des Zielservers. Das Ergebnis je IP-Adresse des Zielservers (Land, Netzbetreiber, AS-Nummer) halten wir bis zu 7 Tage bei Upstash Inc. vor; es enthält keine Angaben über Sie.",
          ],
        },
        {
          h: "5. KI-Analyse",
          p: [
            "Mailharpoon kann einen Sprachmodell-Dienst für eine zweite Meinung nutzen. Das ist derzeit ausgeschaltet; es werden keine Inhalte an einen KI-Dienst übermittelt. Bevor wir die Analyse wieder einschalten, ändern wir diese Erklärung und nennen den Anbieter, die übermittelten Daten und die Rechtsgrundlage.",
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
          p: ["Damit der Dienst nicht automatisiert überlastet wird, begrenzen wir die Zahl der Prüfungen pro IP-Adresse. Dafür wird Ihre IP-Adresse bis zu 11 Minuten nach Ihrer letzten Anfrage im Arbeitsspeicher des Servers gehalten und nicht dauerhaft gespeichert. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO.", "Außerdem zählen wir je Tag, wie oft von Ihrer IP-Adresse aus eine Abfrage bei Google Web Risk oder beim Domain-Register VeriSign (RDAP) ausgelöst wurde, damit eine einzelne Quelle die Tageslimits nicht für alle aufbraucht. Dafür speichern wir einen gekürzten, mit einem geheimen Wert gesalzenen Hashwert Ihrer IP-Adresse mit einem eigenen Zähler für jeden der beiden Dienste bei Upstash Inc., nicht die IP-Adresse selbst und nicht die geprüfte Domain. Nutzen Sie die Schnittstelle für KI-Agenten mit einem Zugangsschlüssel, bilden wir den Hashwert aus der Kennung des Schlüssels statt aus der IP-Adresse. Die Zähler werden bis zu zwei Tage nach Ihrer letzten Anfrage automatisch gelöscht. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (Schutz vor Missbrauch und Begrenzung der Kosten und Schonung der Kontingente)."],
        },
        {
          h: "8. Schnittstelle für KI-Agenten (MCP)",
          p: [
            "Programme und KI-Agenten können Links und Nachrichten über eine Schnittstelle prüfen lassen (Model Context Protocol, Adresse /api/mcp). Für die geprüften Inhalte gilt dasselbe wie auf der Website (Abschnitte 3 bis 5): Sie werden nur für die Prüfung verarbeitet und danach verworfen, nicht gespeichert. Bei der gründlichen Prüfung kann die KI-Analyse aus Abschnitt 5 hinzukommen.",
            "Nachrichten, die ein Agent prüfen lässt, enthalten oft personenbezogene Daten Dritter, etwa Absender und Empfänger einer E-Mail. Wer die Schnittstelle für Nachrichten anderer Personen nutzt, etwa ein Unternehmen für die E-Mails seiner Beschäftigten oder Kunden, braucht dafür in der Regel einen Vertrag über die Auftragsverarbeitung (Art. 28 DSGVO). Sprechen Sie uns dazu an.",
            "Für Zugangsschlüssel speichern wir einen Hashwert des Schlüssels (nicht den Schlüssel selbst), den Namen, für den er ausgegeben wurde, das Erstellungsdatum, die vereinbarten Kontingente und die Zahl der Prüfungen pro Monat. Die Monatszahlen werden nach etwa 13 Monaten automatisch gelöscht, die übrigen Angaben, wenn der Schlüssel gelöscht wird.",
            "Um die Zahl der Anfragen zu begrenzen, zählen wir die Prüfungen je Schlüssel oder, ohne Schlüssel, je gekürztem, gesalzenem Hashwert der IP-Adresse in Zeitfenstern von 10 Minuten. Der Zähler wird bis zu 11 Minuten nach Ihrer letzten Anfrage, spätestens 21 Minuten nach Beginn des Fensters, automatisch gelöscht. Diese Daten liegen bei Upstash Inc. (USA) auf Servern in Frankfurt am Main (Deutschland). Nach den Nutzungsbedingungen von Upstash gilt dessen Vertrag über die Auftragsverarbeitung, der Standardvertragsklauseln für einen möglichen Zugriff aus den USA enthält. Wir haben diesen Vertrag nicht gesondert unterzeichnet. Dasselbe zählen wir je Zugangsschlüssel; der Zähler enthält dann die Kennung des Schlüssels in gesalzener, gekürzter Form.",
            "Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Erbringung der angeforderten Prüfung und Bereitstellung des Schlüssels), für die Begrenzung der Anfragen Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse am Schutz vor Missbrauch).",
          ],
        },
        {
          h: "9. Öffnen gemeldeter Adressen zum Training der Erkennung",
          p: [
            "Um Phishing besser zu erkennen, sammeln wir Adressen, die öffentliche Warnlisten als Phishing melden. Zu den Domains fragen wir technische Angaben ab. Dabei übermitteln wir die Domain oder ihre IP-Adresse an öffentliche Register (RDAP), Zertifikatsprotokolle (crt.sh), Namensdienste und einen Dienst zur Zuordnung von Netzbetreibern (ipwho.is) und bauen eine verschlüsselte Verbindung zum Server auf. Einen Teil der Adressen öffnen wir einmal automatisch in einem Browser: ohne Anmeldung, ohne Formulare auszufüllen und ohne Links auf der Seite zu folgen. Der Browser lädt dabei wie üblich eingebundene Dateien anderer Anbieter, etwa Schriften und Skripte; bekannte Tracker blockieren wir. Mit Ihrer Nutzung von Mailharpoon hat das nichts zu tun: Links und Nachrichten, die Sie prüfen, fließen nicht ein.",
            "Die Seite wird nur kurz im Arbeitsspeicher verarbeitet und dann verworfen. Gespeichert werden abgeleitete Angaben, nicht der Inhalt, der Titel oder ein Bild der Seite: die gemeldete Adresse in unklickbarer Form und ohne Suchparameter, die Domain und die Domains, auf die die Seite verweist (Ziel einer Weiterleitung oder eines Formulars), Datum, Sprache, Antwortstatus, erkannte Markennamen aus einer festen Liste und Zahlenwerte zum Aufbau der Seite. Solche Seiten können Daten von Opfern enthalten, etwa einen Namen; wir speichern sie nicht. Ältere Einträge aus der Zeit vor dem 22. Dezember 2026 können noch Seitentitel enthalten; wir nutzen sie nicht zum Training. Eine Adresse oder Domain kann aber selbst einen Namen enthalten. Außerdem speichern wir Angaben aus den Warnlisten, etwa Quelle und Datum der Meldung, das Land des Servers und die nachgeahmte Marke, sowie technische Angaben zum Server und zur Domain aus den Abfragen, etwa IP-Adressen, Nameserver, Zertifikat und Netzbetreiber, und Werte, die wir daraus ableiten, etwa zum Alter einer Domain.",
            "Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Unser berechtigtes Interesse ist, Menschen vor Phishing zu schützen und dafür eine Erkennung zu entwickeln, die später auch kostenpflichtig angeboten werden kann. Eine einzelne Benachrichtigung der Betroffenen wäre nur mit unverhältnismäßigem Aufwand möglich (Art. 14 Abs. 5 lit. b DSGVO); darum informieren wir hier. Der Abruf läuft auf Servern von GitHub; dabei können Daten in den USA verarbeitet werden. Die Angaben speichern wir so lange, wie wir sie für Training und Prüfung der Erkennung brauchen, höchstens 24 Monate; ob wir sie noch brauchen, prüfen wir mindestens einmal im Jahr. Das gilt für die gesammelten Adresslisten und für die daraus abgeleiteten Angaben.",
            "So erkennen Sie unseren Abruf: Er sendet die Kennung „mailharpoon-collector/1.0“ mit dem Hinweis auf https://github.com/Andrej-Art/Mailharpoon und unsere Kontaktseite https://mailharpoon.vercel.app/en/kontakt.",
            "Eine gemeldete Adresse öffnen wir auch dann, wenn die robots.txt das verbietet, weil Betrüger uns sonst aussperren könnten. Gehört sie zu einer bekannten Website aus dem öffentlichen Chrome UX Report von Google, die offenbar missbraucht wurde, oder leitet sie auf eine solche Website weiter, halten wir uns bei dieser Website an die robots.txt und an maschinenlesbare Vorbehalte gegen Text und Data Mining. Seiten, die Nutzer auf Plattformen wie sites.google.com oder github.io veröffentlichen, zählen dabei nicht als bekannte Website.",
            `Sie können der Verarbeitung nach Art. 21 DSGVO widersprechen. Wenn Sie uns an ${OPERATOR.email} schreiben, rufen wir Ihre Website für diese Sammlung und unsere Messungen nicht mehr auf, auch nicht über eine Weiterleitung, und speichern nichts von ihren Seiten. Die von einer Warnliste gemeldete Adresse kann in unserer gesammelten Liste stehen bleiben oder neu hinzukommen. Ab Ihrem Widerspruch schlagen wir zu Ihrer Website nichts mehr nach und nutzen sie nicht für neues Training. Lässt jemand selbst eine Adresse Ihrer Website von Mailharpoon prüfen, rufen wir sie auf diesen Wunsch weiterhin ab. Ihre weiteren Rechte stehen im Abschnitt „Ihre Rechte“.`,
          ],
        },
        {
          h: "10. Öffnen echter Websites zum Training und zur Prüfung der Erkennung",
          p: [
            "Um Phishing von echten Websites zu unterscheiden und Fehlalarme zu messen, öffnen wir auch echte Websites. Die Adressen stammen aus dem öffentlichen Chrome UX Report von Google, einer Liste viel besuchter Websites, und aus einer kleinen, von uns zusammengestellten Liste mit Seiten auf Hosting-Plattformen wie github.io. Mit Ihrer Nutzung von Mailharpoon hat das nichts zu tun: Links und Nachrichten, die Sie prüfen, fließen nicht ein.",
            "Außerdem trainieren wir mit Domainnamen aus öffentlichen Listen und Datensätzen (Majestic Million, PhiUSIIL, Chrome UX Report), ohne diese Seiten dafür zu öffnen. Steht Ihre Domain dort, kann sie auch nach einem Widerspruch in unserer Kopie der Liste stehen bleiben; für neues Training nutzen wir sie dann nicht.",
            "Wir öffnen nur die Startseite, automatisch in einem Browser: ohne Anmeldung, ohne Formulare auszufüllen und ohne Links auf der Seite zu folgen, höchstens einmal in 30 Tagen. Vorher lesen wir die Dateien, in denen eine Website automatische Zugriffe regelt. Der Browser lädt wie üblich eingebundene Dateien anderer Anbieter, etwa Schriften und Skripte; bekannte Tracker blockieren wir. Cookies verwerfen wir sofort. Gibt eine Website ihre Startseite nur nach Anmeldung oder Bezahlung frei, verlangt sie eine Prüfung wie ein Captcha oder lehnt sie den Zugriff ab, brechen wir ab und umgehen nichts. Zu einem Teil der Domains fragen wir außerdem technische Angaben ab. Dabei übermitteln wir die Domain oder ihre IP-Adresse an öffentliche Register (RDAP), Namensdienste und einen Dienst zur Zuordnung von Netzbetreibern (ipwho.is) und bauen eine verschlüsselte Verbindung zum Server auf.",
            "Die Seite wird nur kurz im Arbeitsspeicher verarbeitet und dann verworfen. Gespeichert werden abgeleitete Angaben, nicht der Inhalt, der Titel oder ein Bild der Seite: die Adresse der Startseite, die Domain und das Ziel einer Weiterleitung, Datum, Rangbereich im Chrome UX Report, Antwortstatus, Zahlenwerte zum Aufbau der Seite, technische Angaben zum Server und zur Domain sowie bei Messungen das Urteil unserer Erkennung. Auf einer Seite können personenbezogene Daten stehen; wir speichern sie nicht. Eine Domain kann aber selbst einen Namen enthalten. Welche Websites aus dem Chrome UX Report wir geöffnet haben und wie unsere Erkennung einzelne Seiten beurteilt hat, veröffentlichen wir nicht. Unsere Liste mit Plattform-Seiten steht öffentlich in unserem Projekt.",
            "Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Unser berechtigtes Interesse ist, Menschen vor Phishing zu schützen und dafür eine Erkennung zu entwickeln, die echte Websites möglichst selten zu Unrecht verdächtigt und die derzeit kostenlos angeboten wird. Eine einzelne Benachrichtigung der Betroffenen wäre nur mit unverhältnismäßigem Aufwand möglich (Art. 14 Abs. 5 lit. b DSGVO); darum informieren wir hier. Der Abruf läuft auf Servern von GitHub; dabei können Daten in den USA verarbeitet werden. Die Angaben speichern wir so lange, wie wir sie für Training und Prüfung der Erkennung brauchen, höchstens 24 Monate; ob wir sie noch brauchen, prüfen wir mindestens einmal im Jahr.",
            "So erkennen Sie unseren Abruf: Er sendet die Kennung „mailharpoon-collector/1.0“ mit dem Hinweis auf https://github.com/Andrej-Art/Mailharpoon und unsere Kontaktseite https://mailharpoon.vercel.app/en/kontakt.",
            "So schließen Sie Ihre Website aus: durch ein Verbot in der robots.txt (wir beachten die Einträge für mailharpoon, mailharpoon-collector und alle Programme sowie für CCBot, GPTBot und Google-Extended) oder durch einen maschinenlesbaren Vorbehalt gegen Text und Data Mining (TDM Reservation Protocol, ai.txt, noai).",
            `Sie können der Verarbeitung nach Art. 21 DSGVO widersprechen. Wenn Sie uns an ${OPERATOR.email} schreiben, rufen wir Ihre Website für diese Sammlung und unsere Messungen nicht mehr auf, auch nicht über eine Weiterleitung, und speichern nichts von ihren Seiten. Ab Ihrem Widerspruch schlagen wir zu Ihrer Website nichts mehr nach und nutzen sie nicht für neues Training. Lässt jemand selbst eine Adresse Ihrer Website von Mailharpoon prüfen, rufen wir sie auf diesen Wunsch weiterhin ab. Ihre weiteren Rechte stehen im Abschnitt „Ihre Rechte“.`,
          ],
        },
        {
          h: "11. Cookies und lokaler Speicher",
          p: [STATS ? "Mailharpoon setzt keine Tracking-Cookies ein; die Besuchsstatistik (Abschnitt 2) kommt ohne Cookies aus. Gespeichert wird nur, was Sie selbst einstellen:" : "Mailharpoon setzt kein Tracking ein. Gespeichert wird nur, was Sie selbst einstellen:"],
          list: [
            "Cookie „mh-lang“: die Sprache, die Sie über den Sprachknopf gewählt haben. Es wird erst beim Umschalten gesetzt und ist ein Jahr gültig.",
            "Lokaler Speicher „mh-theme“: ob Sie den hellen oder dunklen Modus gewählt haben.",
            "Lokaler Speicher „mh-notice“: dass Sie den Datenschutz-Hinweis geschlossen haben.",
          ],
          after: ["Diese Einträge sind für die von Ihnen gewünschte Funktion unbedingt erforderlich und brauchen deshalb keine Einwilligung (§ 25 Abs. 2 Nr. 2 TDDDG). Sie verlassen Ihr Gerät nicht, nur das Sprach-Cookie wird beim Seitenaufruf mitgesendet, damit die Seite in Ihrer Sprache öffnet. Sie können alle Einträge jederzeit in Ihrem Browser löschen."],
        },
        {
          h: "12. Aktuelles und externe Links",
          p: [
            "Die Meldungen unter „Aktuelles“ lädt unser Server aus den öffentlichen Feeds der genannten Quellen. Zusammengefasst werden sie von einem offenen Sprachmodell (Gemma), das auf einem Server von GitHub läuft, ohne Anfrage an einen KI-Dienst. Daten von Besuchern sind daran nicht beteiligt.",
            "Links zu anderen Websites, zu GitHub oder zu Feed-Readern wie Feedly und Inoreader werden erst aufgerufen, wenn Sie sie anklicken. Dann gilt die Datenschutzerklärung des jeweiligen Anbieters.",
          ],
        },
        {
          h: "13. Kontaktformular und E-Mail",
          p: [
            "Wenn Sie uns schreiben, verwenden wir Ihre Angaben nur, um Ihre Anfrage zu beantworten, und löschen sie, wenn sie erledigt ist. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO.",
            "Meldungen zu Sicherheitsproblemen behandeln wir besonders: Zugangsdaten, die eine Meldung enthält, löschen wir sofort nach dem Lesen und tauschen den betroffenen Schlüssel aus. Den Rest der Meldung löschen wir 30 Tage, nachdem das Problem behoben ist. Bitte senden Sie keine Passwörter, Schlüssel oder Daten anderer Personen.",
            "Wenn Sie ein größeres Kontingent für die Schnittstelle anfragen, das es noch nicht gibt, bewahren wir Ihre Nachricht auf, bis wir Ihnen dazu antworten können oder Sie die Anfrage zurückziehen. Dafür genügt eine formlose E-Mail.",
            "Nachrichten aus dem Kontaktformular (Thema, E-Mail-Adresse, Nachricht und freiwillig Name und betroffener Link) speichert Mailharpoon nicht. Sie werden über den Versanddienst Resend (Resend, Inc., USA) als E-Mail an uns weitergeleitet. Dabei werden die Angaben aus dem Formular in den USA verarbeitet. Wir stützen die Verarbeitung auf Art. 6 Abs. 1 lit. f DSGVO (Bearbeitung Ihrer Anfrage). Die vertragliche Grundlage der Übermittlung (Auftragsverarbeitungsvertrag, Standardvertragsklauseln) klären wir mit dem Anbieter und ergänzen sie hier. Zum Schutz vor Spam wird Ihre IP-Adresse bis zu einer Stunde und einer Minute nach Ihrer letzten Nachricht im Arbeitsspeicher des Servers gehalten.",
          ],
        },
        {
          h: "14. Ihre Rechte",
          p: [
            "Sie haben das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18) und Datenübertragbarkeit (Art. 20). Da wir geprüfte Inhalte nicht speichern und außer Zugangsschlüsseln für die Schnittstelle keine Konten führen, liegen zu Ihrer Person bei uns in der Regel keine Daten vor.",
            "Widerspruchsrecht: Soweit wir Daten auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO verarbeiten, können Sie aus Gründen, die sich aus Ihrer besonderen Situation ergeben, jederzeit widersprechen (Art. 21 DSGVO).",
            `Sie können sich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel bei der für uns zuständigen: ${a.name}, ${a.url}`,
          ],
        },
        {
          h: "15. Automatisierte Bewertungen",
          p: ["Mailharpoon bewertet Links und Nachrichten automatisch. Diese Bewertung betrifft den geprüften Inhalt, nicht Sie als Person, und hat für Sie keine rechtliche Wirkung. Eine automatisierte Entscheidung im Sinne von Art. 22 DSGVO findet nicht statt."],
        },
      ],
    };
  return {
    title: "Privacy policy",
    lead: STATS
      ? "Mailharpoon needs no sign-up, uses no ads and no tracking cookies, counts visits only without cookies and without recognising anyone (section 2), and does not store the links and messages you check. This page explains exactly which data is still processed when you use it, by whom and why."
      : "Mailharpoon needs no sign-up, uses no tracking and no ads, and does not store the links and messages you check. This page explains exactly which data is still processed when you use it, by whom and why.",
    updated: "Last updated: 31 December 2026",
    sections: [
      { h: "1. Controller", p: [`${address()}\nGermany\nE-mail: ${OPERATOR.email}`, "There is no data protection officer, as none is required. Please send any privacy questions to the address above."] },
      {
        h: "2. Hosting and server logs",
        p: [
          "The website runs on Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA. Whenever a page is requested, Vercel processes technically necessary data: IP address, time, requested address, browser identifier (user agent) and referrer. This is needed to deliver the page and to protect it against attacks. The legal basis is Art. 6(1)(f) GDPR (legitimate interest in a secure, working service). Vercel is based in the USA; the data may be processed there. We currently use Vercel's free plan. To our knowledge there is no separate data processing agreement with Vercel for this plan; under Vercel's terms such an agreement applies only to the Pro and Enterprise plans. We are examining a move to a plan with such an agreement or to a provider in the EU and will update this statement then.",
          ...statsParagraphs("en"),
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
          "Google Web Risk (Google Cloud EMEA Limited, 70 Sir John Rogerson’s Quay, Dublin 2, Ireland): comparison with Google’s list of dangerous pages. For this service there is a data processing agreement with Google under the Google Cloud terms (Cloud Data Processing Addendum), which forms part of those terms. To keep costs bounded there is a daily limit on lookups at Google. If it is reached or the lookup fails, the result may show this check as “not checked” and give a qualified verdict.",
          "Quad9 (Quad9 Foundation, Zurich, Switzerland): DNS lookups and blocklists",
          "VeriSign, Inc. (USA), registry for .com and .net, via RDAP: age and status of the domain. We do not query other domain endings, .de included. We keep the result per domain (registration date, expiry, status, registrar) at Upstash Inc. for up to 30 days; it contains no data about you. If our allowance of queries is used up, we do not query; the age then reads “not checked”.",
          "crt.sh (Sectigo Limited, United Kingdom): public logs of issued certificates",
          "ipwho.is: country and network of the destination server. We keep the result per destination server IP address (country, network operator, AS number) at Upstash Inc. for up to 7 days; it contains no data about you.",
        ],
      },
      {
        h: "5. AI analysis",
        p: [
          "Mailharpoon can use a language-model service for a second opinion. This is currently switched off; no content is sent to an AI service. Before we switch it on again, we will change this notice and name the provider, the data sent and the legal basis.",
        ],
      },
      {
        h: "6. List of dangerous domains",
        p: [
          "When Mailharpoon rates a link as dangerous, we count only its domain and the imitated brand, to warn about sites currently in circulation. How many different people checked a domain is estimated from a hash that changes daily and is formed with a secret value. Your IP address, the full link and messages are not stored, and the hash cannot be traced back to your IP address. The data is held by Upstash Inc. and deleted automatically after 9 days.",
          "The legal basis is Art. 6(1)(f) GDPR (legitimate interest in warning others about current scam sites).",
        ],
      },
      { h: "7. Abuse protection", p: ["To keep the service from being overloaded automatically, we limit the number of checks per IP address. For this, your IP address is kept in the server’s memory for up to 11 minutes after your last request and is not stored permanently. The legal basis is Art. 6(1)(f) GDPR.", "We also count per day how often a query to Google Web Risk or to the domain registry VeriSign (RDAP) was triggered from your IP address, so that a single source cannot use up the daily limits for everyone. For this we store a shortened hash of your IP address, salted with a secret value, together with a separate counter for each of the two services at Upstash Inc., not the IP address itself and not the checked domain. If you use the interface for AI agents with an access key, the hash is formed from the identifier of the key instead of the IP address. The counters are deleted automatically up to two days after your last request. The legal basis is Art. 6(1)(f) GDPR (protection against abuse and limiting costs and protecting quotas)."] },
      {
        h: "8. Interface for AI agents (MCP)",
        p: [
          "Programs and AI agents can have links and messages checked through an interface (Model Context Protocol, address /api/mcp). The checked content is treated as on the website (sections 3 to 5): it is processed only for the check and then discarded, not stored. The thorough check may add the AI analysis described in section 5.",
          "Messages an agent has checked often contain personal data of third parties, such as the sender and recipients of an e-mail. Anyone who uses the interface for other people's messages, for example a company for the e-mails of its staff or customers, will usually need a data processing agreement (Art. 28 GDPR). Please contact us about this.",
          "For access keys we store a hash of the key (not the key itself), the name it was issued to, the date it was created, the agreed quotas and the number of checks per month. The monthly figures are deleted automatically after about 13 months, the other details when the key is deleted.",
          "To limit the number of requests, we count checks per key or, without a key, per shortened, salted hash of the IP address, in time windows of 10 minutes. The counter is deleted automatically up to 11 minutes after your last request, and at the latest 21 minutes after the window began. This data is held by Upstash Inc. (USA) on servers in Frankfurt am Main (Germany). Under Upstash's terms of service, Upstash's data processing agreement applies, which contains standard contractual clauses for possible access from the USA. We have not signed this agreement separately. We count the same per access key; the counter then holds the key’s identifier in salted, shortened form.",
          "The legal basis is Art. 6(1)(b) GDPR (providing the requested check and the key) and, for limiting requests, Art. 6(1)(f) GDPR (legitimate interest in preventing abuse).",
        ],
      },
      {
        h: "9. Opening reported addresses to train the detection",
        p: [
          "To get better at recognising phishing, we collect addresses that public warning lists report as phishing. For the domains we look up technical details. In doing so we send the domain or its IP address to public registries (RDAP), certificate logs (crt.sh), name servers and a service that identifies network operators (ipwho.is), and we open an encrypted connection to the server. We open some of the addresses once, automatically, in a browser: without signing in, without filling in forms and without following links on the page. As usual, the browser also loads embedded files from other providers, such as fonts and scripts; we block known trackers. This has nothing to do with your use of Mailharpoon: links and messages you check are not included.",
          "The page is processed only briefly in memory and then discarded. We store derived information, not the content, the title or an image of the page: the reported address in a non-clickable form and without query parameters, the domain and the domains the page points to (the target of a redirect or a form), date, language, response status, recognised brand names from a fixed list and numbers describing how the page is built. Such pages may contain data of victims, for example a name; we do not store it. Older entries from before 22 December 2026 may still contain page titles; we do not use them for training. An address or domain may, however, itself contain a name. We also store details from the warning lists, such as the source and date of the report, the country of the server and the imitated brand, as well as technical details of the server and the domain from the lookups, such as IP addresses, name servers, certificate and network operator, and values we derive from them, such as the age of a domain.",
          "The legal basis is Art. 6(1)(f) GDPR. Our legitimate interest is to protect people from phishing and to develop a detection for that purpose, which may later also be offered as a paid service. Informing each person concerned would require disproportionate effort (Art. 14(5)(b) GDPR), which is why we inform you here. The pages are fetched from GitHub's servers, so data may be processed in the USA. We keep this information for as long as we need it to train and test the detection, at most 24 months; we review at least once a year whether we still need it. This applies to the collected address lists and to the information derived from them.",
          "How to recognise our requests: they send the identifier “mailharpoon-collector/1.0”, with a pointer to https://github.com/Andrej-Art/Mailharpoon and our contact page https://mailharpoon.vercel.app/en/kontakt.",
          "We open a reported address even if robots.txt disallows it, because fraudsters could otherwise lock us out. If it belongs to a well-known website from Google's public Chrome UX Report that has apparently been abused, or redirects to such a website, we follow that website's robots.txt and machine-readable reservations against text and data mining. Pages that users publish on platforms such as sites.google.com or github.io do not count as a well-known website here.",
          `You may object to the processing under Art. 21 GDPR. If you write to ${OPERATOR.email}, we will no longer access your website for this collection and our measurements, not even through a redirect, and we store nothing from its pages. An address reported by a warning list may stay in, or be newly added to, our collected list. From your objection on, we look up nothing more about your website and do not use it for new training. If someone asks Mailharpoon to check an address of your website, we still access it at their request. Your other rights are described in the section “Your rights”.`,
        ],
      },
      {
        h: "10. Opening genuine websites to train and test the detection",
        p: [
          "To tell phishing from genuine websites and to measure false alarms, we also open genuine websites. The addresses come from Google's public Chrome UX Report, a list of frequently visited websites, and from a small list we compiled ourselves of pages on hosting platforms such as github.io. This has nothing to do with your use of Mailharpoon: links and messages you check are not included.",
          "We also train with domain names from public lists and datasets (Majestic Million, PhiUSIIL, Chrome UX Report) without opening those pages for this. If your domain is listed there, it may stay in our copy of the list even after you object; we then do not use it for new training.",
          "We open only the home page, automatically in a browser: without signing in, without filling in forms and without following links on the page, at most once in 30 days. Before that we read the files in which a website sets its rules for automated access. As usual, the browser also loads embedded files from other providers, such as fonts and scripts; we block known trackers. We discard cookies immediately. If a website gives access to its home page only after sign-in or payment, asks for a check such as a captcha or refuses access, we stop and circumvent nothing. For some of the domains we also look up technical details. In doing so we send the domain or its IP address to public registries (RDAP), name servers and a service that identifies network operators (ipwho.is), and we open an encrypted connection to the server.",
          "The page is processed only briefly in memory and then discarded. We store derived information, not the content, the title or an image of the page: the address of the home page, the domain and the target of a redirect, date, rank range in the Chrome UX Report, response status, numbers describing how the page is built, technical details of the server and the domain and, for measurements, the verdict of our detection. A page may contain personal data; we do not store it. A domain may, however, itself contain a name. We do not publish which websites from the Chrome UX Report we opened or how our detection rated individual pages. Our list of platform pages is public in our project.",
          "The legal basis is Art. 6(1)(f) GDPR. Our legitimate interest is to protect people from phishing and to develop a detection for that purpose which wrongly suspects genuine websites as rarely as possible and which is currently offered free of charge. Informing each person concerned would require disproportionate effort (Art. 14(5)(b) GDPR), which is why we inform you here. The pages are fetched from GitHub's servers, so data may be processed in the USA. We keep this information for as long as we need it to train and test the detection, at most 24 months; we review at least once a year whether we still need it.",
          "How to recognise our requests: they send the identifier “mailharpoon-collector/1.0”, with a pointer to https://github.com/Andrej-Art/Mailharpoon and our contact page https://mailharpoon.vercel.app/en/kontakt.",
          "How to exclude your website: by disallowing it in robots.txt (we follow the entries for mailharpoon, mailharpoon-collector and all programs as well as those for CCBot, GPTBot and Google-Extended) or by a machine-readable reservation against text and data mining (TDM Reservation Protocol, ai.txt, noai).",
          `You may object to the processing under Art. 21 GDPR. If you write to ${OPERATOR.email}, we will no longer access your website for this collection and our measurements, not even through a redirect, and we store nothing from its pages. From your objection on, we look up nothing more about your website and do not use it for new training. If someone asks Mailharpoon to check an address of your website, we still access it at their request. Your other rights are described in the section “Your rights”.`,
        ],
      },
      {
        h: "11. Cookies and local storage",
        p: [STATS ? "Mailharpoon uses no tracking cookies; the visitor statistics (section 2) work without cookies. Only what you set yourself is stored:" : "Mailharpoon uses no tracking. Only what you set yourself is stored:"],
        list: [
          "Cookie “mh-lang”: the language you picked with the language switch. It is only set when you switch and is valid for one year.",
          "Local storage “mh-theme”: whether you picked the light or dark mode.",
          "Local storage “mh-notice”: that you closed the privacy note.",
        ],
        after: ["These entries are strictly necessary for the function you asked for and therefore need no consent (§ 25(2) no. 2 TDDDG). They stay on your device; only the language cookie is sent with page requests so the site opens in your language. You can delete all of them in your browser at any time."],
      },
      {
        h: "12. News and external links",
        p: [
          "Our server loads the items under “News” from the public feeds of the named sources. They are summarised by an open language model (Gemma) that runs on a GitHub server, without a request to an AI service. No visitor data is involved.",
          "Links to other websites, to GitHub or to feed readers such as Feedly and Inoreader are only opened when you click them. The privacy policy of that provider then applies.",
        ],
      },
      {
        h: "13. Contact form and e-mail",
        p: [
          "If you write to us, we use your details only to answer your request and delete them once it is settled. The legal basis is Art. 6(1)(f) GDPR.",
          "We handle reports of security problems separately: credentials contained in a report are deleted right after reading, and the affected key is replaced. The rest of the report is deleted 30 days after the problem is fixed. Please do not send passwords, keys or other people’s data.",
          "If you ask for a larger quota for the interface that does not exist yet, we keep your message until we can answer it or until you withdraw the request. An informal e-mail is enough for that.",
          "Mailharpoon does not store messages from the contact form (topic, e-mail address, message and, optionally, name and the link concerned). They are forwarded to us as an e-mail through the delivery service Resend (Resend, Inc., USA). The details from the form are processed in the USA. We rely on Art. 6(1)(f) GDPR (handling your request). We are clarifying the contractual basis of the transfer (data processing agreement, standard contractual clauses) with the provider and will add it here. To prevent spam, your IP address is kept in the server's memory for up to one hour and one minute after your last message.",
        ],
      },
      {
        h: "14. Your rights",
        p: [
          "You have the right of access (Art. 15 GDPR), rectification (Art. 16), erasure (Art. 17), restriction of processing (Art. 18) and data portability (Art. 20). As we do not store checked content and keep no accounts apart from access keys for the interface, we usually hold no data about you.",
          "Right to object: where we process data on the basis of Art. 6(1)(f) GDPR, you may object at any time on grounds relating to your particular situation (Art. 21 GDPR).",
          `You can also lodge a complaint with a data protection authority, for example the one responsible for us: ${a.name}, ${a.url}`,
        ],
      },
      { h: "15. Automated ratings", p: ["Mailharpoon rates links and messages automatically. The rating concerns the checked content, not you as a person, and has no legal effect on you. No automated decision within the meaning of Art. 22 GDPR takes place."] },
    ],
  };
}
