# /// script
# dependencies = [
#   "data-designer",
# ]
# ///
"""Synthetic German messages for Mailharpoon: phishing and harmless, e-mail, SMS and messenger.

Every row is one message a person in Germany could receive. Half are phishing or fraud, half harmless,
and the harmless half deliberately contains the look-alikes of the phishing half (real parcel, bank,
shop and authority notifications), so a classifier cannot win by topic alone.

Axes of diversity (sampled in `scenario`, a custom column, so the weights and the sender lists stay in one
readable table): class, channel, scenario (32), sender, form of address (Sie/du), personal or generic
greeting, language quality, urgency, call to action, URL (look-alike for phishing, official for harmless),
length. The LLM only writes the text from these facts.

Model: alias "generator", an OpenAI-compatible endpoint (Ollama). MH_DD_MODEL selects the model name
(default gemma4:12b as in Mailharpoon's news workflow).
"""
from __future__ import annotations

import hashlib
import os
import random
import re
import string

import data_designer.config as dd
import pandas as pd

MODEL = os.environ.get("MH_DD_MODEL", "gemma4:12b")
# Gemma 4 "thinks" before answering by default (about 800 extra tokens per message, ten times slower).
# MH_DD_THINK=0 turns that off; the reasoning tokens count against max_tokens, so thinking gets more room.
THINK = os.environ.get("MH_DD_THINK", "0") != "0"

# --- senders: (name, official domain) -------------------------------------------------------------
PAKET = [("DHL", "dhl.de"), ("DPD", "dpd.com"), ("Hermes", "myhermes.de"), ("GLS", "gls-pakete.de"),
         ("UPS", "ups.com"), ("Deutsche Post", "deutschepost.de")]
BANK = [("Sparkasse", "sparkasse.de"), ("Volksbank Raiffeisenbank", "vr.de"), ("Deutsche Bank", "deutsche-bank.de"),
        ("Commerzbank", "commerzbank.de"), ("ING", "ing.de"), ("DKB", "dkb.de"), ("Postbank", "postbank.de"),
        ("comdirect", "comdirect.de"), ("N26", "n26.com"), ("Targobank", "targobank.de"), ("HypoVereinsbank", "hypovereinsbank.de")]
ZAHLUNG = [("PayPal", "paypal.com"), ("Klarna", "klarna.com"), ("Visa", "visa.de"), ("Mastercard", "mastercard.de"),
           ("American Express", "americanexpress.com")]
ABO = [("Netflix", "netflix.com"), ("Spotify", "spotify.com"), ("Disney+", "disneyplus.com"), ("Amazon Prime", "amazon.de"),
       ("Apple", "apple.com"), ("Microsoft 365", "microsoft.com"), ("DAZN", "dazn.com"), ("RTL+", "plus.rtl.de")]
SHOP = [("Amazon", "amazon.de"), ("Otto", "otto.de"), ("Zalando", "zalando.de"), ("MediaMarkt", "mediamarkt.de"),
        ("IKEA", "ikea.com"), ("Thalia", "thalia.de"), ("Lieferando", "lieferando.de"), ("dm", "dm.de"),
        ("Decathlon", "decathlon.de"), ("Tchibo", "tchibo.de"), ("Lidl", "lidl.de"), ("Shop Apotheke", "shop-apotheke.com")]
BEHOERDE_FAKE = [("Finanzamt", "elster.de"), ("Bundeszentralamt für Steuern", "bzst.de"),
                 ("Bundesministerium der Finanzen", "bundesfinanzministerium.de"), ("Deutsche Rentenversicherung", "deutsche-rentenversicherung.de"),
                 ("Familienkasse", "arbeitsagentur.de")]
FORDERUNG = [("Inkasso-Abteilung", None), ("Amtsgericht", "justiz.de"), ("Polizei", "polizei.de"),
             ("ARD ZDF Deutschlandradio Beitragsservice", "rundfunkbeitrag.de"), ("Bußgeldstelle", None)]
TELEKOM = [("Telekom", "telekom.de"), ("Vodafone", "vodafone.de"), ("O2", "o2online.de"), ("1&1", "1und1.de"),
           ("Stadtwerke", None), ("E.ON", "eon.de"), ("Vattenfall", "vattenfall.de")]
KLEINANZ = [("Kleinanzeigen", "kleinanzeigen.de"), ("Vinted", "vinted.de"), ("eBay", "ebay.de")]
GEWINN = [("Lidl", "lidl.de"), ("Aldi", "aldi.de"), ("Rewe", "rewe.de"), ("MediaMarkt", "mediamarkt.de"),
          ("Tchibo", "tchibo.de"), ("Deutsche Bahn", "bahn.de"), ("Edeka", "edeka.de")]
MAILBOX = [("GMX", "gmx.net"), ("WEB.DE", "web.de"), ("T-Online", "t-online.de"), ("Outlook", "outlook.com"),
           ("IT-Support der Firma", None)]
KRANKENKASSE = [("Techniker Krankenkasse", "tk.de"), ("AOK", "aok.de"), ("Barmer", "barmer.de"), ("DAK", "dak.de")]
MOBIL = [("Telekom", "telekom.de"), ("Vodafone", "vodafone.de"), ("O2", "o2online.de")]
TECH = [("Microsoft", "microsoft.com"), ("Apple", "apple.com"), ("Norton", "norton.com"), ("McAfee", "mcafee.com")]
BEHOERDE_ECHT = [("Bürgeramt", None), ("Finanzamt (ELSTER)", "elster.de"), ("Kfz-Zulassungsstelle", None),
                 ("Familienkasse", "arbeitsagentur.de"), ("Jobcenter", "jobcenter.de"), ("Standesamt", None)]
REISE = [("Deutsche Bahn", "bahn.de"), ("Lufthansa", "lufthansa.com"), ("FlixBus", "flixbus.de"),
         ("Booking.com", "booking.com"), ("Airbnb", "airbnb.de"), ("Eurowings", "eurowings.com")]
NEWSLETTER = SHOP + [("Spiegel", "spiegel.de"), ("Zeit Online", "zeit.de"), ("Volkshochschule", None),
                     ("Stadtbibliothek", None), ("Techniker Krankenkasse", "tk.de"), ("NABU", "nabu.de"),
                     ("Stiftung Warentest", "test.de"), ("ADAC", "adac.de")]
TERMIN = [("Hausarztpraxis", None), ("Zahnarztpraxis", None), ("Friseursalon", None), ("Autowerkstatt", None),
          ("Physiotherapie-Praxis", None), ("Restaurant", None), ("Tierarztpraxis", None)]
CODES = [("Sparkasse", "sparkasse.de"), ("Google", "google.com"), ("WhatsApp", "whatsapp.com"), ("Kleinanzeigen", "kleinanzeigen.de"),
         ("PayPal", "paypal.com"), ("Amazon", "amazon.de"), ("Microsoft", "microsoft.com"), ("ING", "ing.de")]
PRIVAT = [("Mutter", None), ("Vater", None), ("Schwester", None), ("Bruder", None), ("Freundin", None), ("Freund", None),
          ("Nachbarin", None), ("Mitbewohner", None), ("Oma", None), ("Tochter", None), ("Sohn", None)]
ARBEIT = [("Kollegin", None), ("Kollege", None), ("Teamleitung", None), ("Personalabteilung", None),
          ("Kunde eines kleinen Betriebs", None), ("Lieferant", None)]
VEREIN = [("Sportverein", None), ("Elternbeirat", None), ("Kita", None), ("Grundschule", None), ("Chor", None),
          ("Kleingartenverein", None), ("Freiwillige Feuerwehr", None)]
FREMD = [("Unbekannter Absender", None)]

MAIL, SMS, MSG = "E-Mail", "SMS", "Messenger"

# key, class, channels, weight, senders, what the message is about, actions, address forms
SCENARIOS = [
    # ---------------- phishing and fraud ----------------
    ("paket_gebuehr", "phishing", [MAIL, SMS], 10, PAKET,
     "angebliches Zustellproblem: Adresse unvollständig, Zustellung gescheitert oder eine kleine Gebühr (Zoll, Porto, Lagerung) ist zu zahlen",
     ["link"], ["Sie"]),
    ("bank_verfahren", "phishing", [MAIL, SMS], 10, BANK,
     "angebliche Pflicht-Umstellung oder Ablauf des TAN-Verfahrens (pushTAN, SecureGo, photoTAN), Datenabgleich oder drohende Kontosperrung",
     ["link", "link", "telefon"], ["Sie"]),
    ("zahlungsdienst", "phishing", [MAIL, SMS], 6, ZAHLUNG,
     "angeblich eingeschränktes Konto, verdächtige Zahlung oder abgelehnte Transaktion, die bestätigt werden muss",
     ["link"], ["Sie"]),
    ("abo_zahlung", "phishing", [MAIL, SMS], 6, ABO,
     "angeblich fehlgeschlagene Zahlung, das Abo oder Konto wird gesperrt, Zahlungsdaten sollen aktualisiert werden",
     ["link"], ["Sie", "du"]),
    ("behoerde_erstattung", "phishing", [MAIL, SMS], 6, BEHOERDE_FAKE,
     "angebliche Steuerrückerstattung, Energiepauschale oder Erstattung, die online beantragt oder bestätigt werden muss",
     ["link"], ["Sie"]),
    ("forderung_drohung", "phishing", [MAIL, SMS], 5, FORDERUNG,
     "angebliche offene Forderung, letzte Mahnung, Bußgeld oder Verfahren, das nur durch sofortige Zahlung abgewendet wird",
     ["link", "anhang", "telefon"], ["Sie"]),
    ("versorger_rechnung", "phishing", [MAIL, SMS], 5, TELEKOM,
     "angebliche Rückerstattung zu viel gezahlter Beträge, auslaufender Vertrag oder verfallende Bonuspunkte",
     ["link"], ["Sie"]),
    ("hallo_mama", "phishing", [SMS, MSG], 7, [("Familienmitglied (Kind)", None)],
     "Enkeltrick per Nachricht: angeblich das eigene Kind mit neuer Nummer, Handy kaputt, bittet um Antwort per WhatsApp und später um eine dringende Überweisung",
     ["antworten"], ["du"]),
    ("kleinanzeigen_betrug", "phishing", [SMS, MSG, MAIL], 4, KLEINANZ,
     "angeblicher Käufer oder die Plattform: Zahlung über 'Sicher bezahlen' ist eingegangen, Geld über einen Link empfangen",
     ["link"], ["du", "Sie"]),
    ("gewinn_umfrage", "phishing", [MAIL, SMS], 4, GEWINN,
     "angeblicher Gewinn, Gutschein, Treuepunkte oder Jubiläums-Umfrage mit Preis, Versandkosten oder Daten nötig",
     ["link"], ["Sie", "du"]),
    ("job_nebenjob", "phishing", [SMS, MSG, MAIL], 4, FREMD,
     "unrealistisch gut bezahlter Nebenjob von zu Hause (Bewertungen schreiben, Produkte testen), Kontakt per WhatsApp",
     ["antworten", "link"], ["du", "Sie"]),
    ("krypto_invest", "phishing", [MAIL, SMS], 3, FREMD,
     "angebliches Investment- oder Krypto-Konto mit Guthaben oder Gewinnen, Auszahlung nur nach Login oder Gebühr",
     ["link", "telefon"], ["Sie"]),
    ("postfach_it", "phishing", [MAIL], 4, MAILBOX,
     "angeblich volles Postfach, ablaufendes Passwort oder nötige Kontoverifizierung beim E-Mail-Anbieter",
     ["link"], ["Sie"]),
    ("krankenkasse", "phishing", [MAIL, SMS], 3, KRANKENKASSE,
     "angebliche Rückerstattung, neue Gesundheitskarte oder Datenbestätigung bei der Krankenkasse",
     ["link"], ["Sie"]),
    ("voicemail_mms", "phishing", [SMS], 3, MOBIL,
     "angebliche neue Sprachnachricht, MMS oder Foto, die über einen Link abgerufen werden muss",
     ["link"], ["Sie", "du"]),
    ("tech_support", "phishing", [MAIL], 3, TECH,
     "angeblich infiziertes Gerät, abgelaufene Lizenz oder Abbuchung eines hohen Betrags, Hotline anrufen",
     ["telefon", "anhang"], ["Sie"]),
    # ---------------- harmless, including look-alikes ----------------
    ("paket_echt", "harmlos", [MAIL, SMS], 8, PAKET,
     "echte Sendungsbenachrichtigung: Paket unterwegs, Zustellzeitfenster, beim Nachbarn abgegeben oder in Filiale/Packstation abholbereit",
     ["link", "keine"], ["Sie"]),
    ("bank_echt", "harmlos", [MAIL, SMS], 7, BANK,
     "echte Mitteilung der Bank: neues Dokument im Postfach, Änderung der Entgelte oder Bedingungen, Karte wurde versendet, Terminbestätigung, Warnung vor Betrug",
     ["keine", "link", "telefon"], ["Sie"]),
    ("zahlungsdienst_echt", "harmlos", [MAIL], 4, ZAHLUNG,
     "echte Zahlungsbestätigung, Rechnung mit Zahlungsziel oder erhaltene Rückerstattung",
     ["link", "keine"], ["Sie", "du"]),
    ("abo_echt", "harmlos", [MAIL], 4, ABO,
     "echte Mitteilung zum Abo: Rechnung, Preisänderung mit Vorlauf, neue Inhalte oder Hinweis auf Anmeldung von einem neuen Gerät",
     ["link", "keine"], ["Sie", "du"]),
    ("shop_bestellung", "harmlos", [MAIL, SMS], 7, SHOP,
     "echte Bestellbestätigung, Versandbestätigung, Rechnung oder Bitte um Bewertung nach dem Kauf",
     ["link", "keine"], ["Sie", "du"]),
    ("newsletter", "harmlos", [MAIL], 8, NEWSLETTER,
     "echter Newsletter mit Angeboten, Rabattaktion (auch zeitlich begrenzt), Neuigkeiten oder Veranstaltungen und Abmeldelink",
     ["link"], ["Sie", "du"]),
    ("behoerde_echt", "harmlos", [MAIL], 4, BEHOERDE_ECHT,
     "echte Behördenpost: Terminbestätigung, Bescheid im ELSTER-Postfach abrufbar, Unterlagen nachreichen, Bearbeitungsstand",
     ["keine", "link"], ["Sie"]),
    ("rechnung_erinnerung_echt", "harmlos", [MAIL, SMS], 4, TELEKOM + [("Handwerksbetrieb", None), ("Zahnarztpraxis", None)],
     "echte Rechnung oder freundliche Zahlungserinnerung mit Rechnungsnummer und Fälligkeit",
     ["keine", "link"], ["Sie"]),
    ("termin_erinnerung", "harmlos", [SMS, MAIL], 5, TERMIN,
     "echte Terminerinnerung oder Terminbestätigung mit Datum und Uhrzeit, Bitte um Absage bei Verhinderung",
     ["keine", "telefon", "antworten"], ["Sie", "du"]),
    ("codes_2fa", "harmlos", [SMS], 4, CODES,
     "echter Bestätigungs- oder Anmeldecode mit dem Hinweis, ihn nicht weiterzugeben",
     ["keine"], ["Sie", "du"]),
    ("privat_alltag", "harmlos", [SMS, MSG], 9, PRIVAT,
     "private Alltagsnachricht von Familie oder Freunden",
     ["keine", "antworten"], ["du"]),
    ("privat_neue_nummer", "harmlos", [SMS, MSG], 2, PRIVAT,
     "echte Nachricht eines Bekannten über seine neue Handynummer mit persönlichem Bezug, ohne Geldbitte",
     ["keine"], ["du"]),
    ("arbeit", "harmlos", [MAIL, MSG], 6, ARBEIT,
     "Nachricht unter Kollegen oder Geschäftspartnern: Termin verschoben, Dokument im Anhang, bitte bis Freitag prüfen, Urlaubsvertretung, Rückfrage",
     ["keine", "anhang", "link"], ["Sie", "du"]),
    ("kleinanzeigen_echt", "harmlos", [SMS, MSG, MAIL], 3, KLEINANZ,
     "echte Anfrage eines Interessenten oder Benachrichtigung der Plattform: ist der Artikel noch da, Abholung, Preisvorschlag",
     ["antworten", "keine"], ["du", "Sie"]),
    ("verein_schule", "harmlos", [MAIL, MSG], 5, VEREIN,
     "Nachricht aus Verein, Schule oder Kita: Training fällt aus, Elternabend, Beitrag wird eingezogen, Helfer gesucht",
     ["keine", "link", "antworten"], ["du", "Sie"]),
    ("reise_echt", "harmlos", [MAIL, SMS], 5, REISE,
     "echte Buchungsbestätigung, Verspätungsinfo, Gleisänderung oder Erinnerung an den Online-Check-in",
     ["link", "keine"], ["Sie", "du"]),
]

# --- one concrete occasion per message --------------------------------------------------------------
# The topic line of a scenario names several occasions; handed over whole, the model packs them all into one
# message (a private SMS about picking up the kids, shopping AND "send me 15 euros"). Each message gets one.
# A money request among family is real, but rare, so it is one occasion of many.
ANLAESSE = {
    "paket_gebuehr": [
        "Zustellung gescheitert, weil die Adresse unvollständig ist; die Adresse soll bestätigt werden",
        "Paket liegt im Verteilzentrum, für eine erneute Zustellung ist eine kleine Gebühr fällig",
        "Zollgebühr für eine Sendung aus dem Ausland muss bezahlt werden",
        "Lagergebühr, sonst geht das Paket an den Absender zurück",
        "Paket konnte wegen fehlender Hausnummer nicht zugestellt werden, neuer Zustelltermin muss gewählt werden",
        "Sendung war nicht ausreichend frankiert, Nachporto ist zu zahlen"],
    "bank_verfahren": [
        "das pushTAN-Verfahren läuft ab und muss neu registriert werden",
        "photoTAN oder SecureGo muss wegen einer neuen EU-Richtlinie aktualisiert werden",
        "Datenabgleich nötig, sonst wird das Online-Banking gesperrt",
        "ungewöhnliche Anmeldung von einem neuen Gerät, die bestätigt werden muss",
        "die Girocard wird erneuert, dafür müssen Daten bestätigt werden",
        "das Konto ist wegen eines Sicherheitsupdates vorübergehend eingeschränkt"],
    "zahlungsdienst": [
        "eine verdächtige Zahlung wurde blockiert und muss bestätigt oder abgelehnt werden",
        "das Konto ist eingeschränkt, bis die Identität nachgewiesen ist",
        "eine Zahlung an einen Händler wurde abgelehnt, die Zahlungsdaten sollen aktualisiert werden",
        "eine Rückerstattung kann nicht ausgezahlt werden, die Bankdaten sollen bestätigt werden",
        "die Karte läuft ab und muss verlängert werden",
        "neue Sicherheitsrichtlinie, das Konto muss bis zu einer Frist verifiziert werden"],
    "abo_zahlung": [
        "die letzte Zahlung ist fehlgeschlagen, die Zahlungsmethode soll aktualisiert werden",
        "das Konto wird gesperrt, weil die hinterlegte Karte abgelaufen ist",
        "die Mitgliedschaft wurde pausiert und kann über den Link reaktiviert werden",
        "angebliche automatische Verlängerung zu einem höheren Preis, Kündigung über den Link",
        "geschenkte Bonusmonate, zur Freischaltung sollen Zahlungsdaten bestätigt werden"],
    "behoerde_erstattung": [
        "Steuerrückerstattung, die online bestätigt werden muss",
        "Energiepauschale oder Heizkostenzuschuss, für den ein Antrag nötig ist",
        "Nachzahlung von Kindergeld, die Bankverbindung soll bestätigt werden",
        "Rückzahlung zu viel gezahlter Beiträge",
        "Auszahlung des Klimagelds, für die eine Registrierung nötig ist",
        "Abgleich der Steuer-ID, sonst verfällt eine Erstattung"],
    "forderung_drohung": [
        "letzte Mahnung einer angeblich offenen Rechnung",
        "Inkassoforderung mit angedrohtem gerichtlichem Mahnverfahren",
        "Bußgeld wegen einer Geschwindigkeitsüberschreitung",
        "Rückstand beim Rundfunkbeitrag mit angedrohter Vollstreckung",
        "ein Ermittlungsverfahren wird gegen sofortige Zahlung eingestellt",
        "angekündigte Kontopfändung"],
    "versorger_rechnung": [
        "Rückerstattung zu viel gezahlter Abschläge",
        "der Vertrag läuft aus, Verlängerung zu Sonderkonditionen",
        "Bonuspunkte verfallen und sollen jetzt eingelöst werden",
        "die Rechnung konnte nicht abgebucht werden, die Bankdaten sollen aktualisiert werden",
        "Tarifumstellung, Zählerstand und Daten sollen bestätigt werden"],
    "hallo_mama": [
        "neue Nummer, das alte Handy ist kaputt; bitte die neue Nummer speichern und per WhatsApp antworten",
        "neue Nummer, das Handy ist ins Wasser gefallen; kurze Bitte um Antwort",
        "neue Nummer, eine dringende Rechnung muss heute noch bezahlt werden, aber das Online-Banking geht auf dem neuen Handy noch nicht",
        "neue Nummer, telefonieren geht gerade nicht, nur schreiben; es gibt ein kleines Problem, das man gleich erklärt"],
    "kleinanzeigen_betrug": [
        "ein Käufer will über 'Sicher bezahlen' kaufen, das Geld liege bereit und müsse über einen Link empfangen werden",
        "die Plattform meldet eine eingegangene Zahlung, die über einen Link bestätigt werden muss",
        "ein Käufer schickt angeblich einen Kurier, das Versandetikett gibt es über einen Link",
        "angebliche Kontoverifizierung, sonst wird die Anzeige gelöscht"],
    "gewinn_umfrage": [
        "Gewinn bei einer Verlosung, nur die Versandkosten sind zu zahlen",
        "Jubiläums-Umfrage mit einem Gutschein als Belohnung",
        "Treuepunkte verfallen, jetzt eine Prämie wählen",
        "Einkaufsgutschein für Stammkunden, dafür Daten bestätigen",
        "Gratis-Produkt als Dankeschön, nur Daten eingeben"],
    "job_nebenjob": [
        "Bewertungen schreiben von zu Hause mit hohem Tagesverdienst",
        "Produkte testen von zu Hause",
        "Videos liken oder Kanäle abonnieren gegen Bezahlung",
        "eine Personalvermittlerin bietet einen Homeoffice-Job an, Kontakt per WhatsApp",
        "Pakete für eine Firma annehmen und weiterschicken gegen Bezahlung"],
    "krypto_invest": [
        "Guthaben auf einem vergessenen Krypto-Konto, Auszahlung nach Login",
        "Gewinn aus einem automatischen Trading-Programm, für die Auszahlung fällt eine Gebühr an",
        "Investment mit angeblich garantierter Rendite, ein Berater meldet sich",
        "die Wallet wird gesperrt, die Wiederherstellungsphrase soll bestätigt werden"],
    "postfach_it": [
        "das Postfach ist voll, der Speicher soll erweitert werden",
        "das Passwort läuft ab und soll bestätigt werden",
        "das Konto muss verifiziert werden, sonst wird es gelöscht",
        "neue Nachrichten wurden zurückgehalten und müssen über einen Link freigegeben werden",
        "ungewöhnliche Anmeldung, das Konto soll gesichert werden"],
    "krankenkasse": [
        "Rückerstattung zu viel gezahlter Beiträge",
        "neue elektronische Gesundheitskarte, Daten und Foto sollen hochgeladen werden",
        "eine Prämie aus dem Bonusprogramm wird ausgezahlt, dafür sind Bankdaten nötig",
        "die Versichertendaten müssen bestätigt werden, sonst werden Leistungen gestoppt"],
    "voicemail_mms": ["eine neue Sprachnachricht", "eine MMS mit Foto", "ein verpasster Anruf mit Nachricht auf der Mailbox",
                      "ein Foto vom Zusteller zu einem Paket"],
    "tech_support": [
        "das Gerät ist angeblich mit Viren infiziert, eine Hotline soll angerufen werden",
        "die Lizenz ist abgelaufen und die Verlängerung wurde mit einem hohen Betrag abgebucht",
        "eine teure Abo-Verlängerung kann nur über die Hotline storniert werden",
        "ein Hackerangriff auf das Konto wurde erkannt"],
    "paket_echt": [
        "das Paket ist unterwegs und kommt voraussichtlich heute oder morgen",
        "Zustellzeitfenster für morgen", "das Paket wurde beim Nachbarn abgegeben",
        "das Paket liegt in der Filiale oder Packstation zur Abholung bereit", "die Sendung wurde zugestellt",
        "die Zustellung verschiebt sich, neuer voraussichtlicher Termin"],
    "bank_echt": [
        "ein neues Dokument (Kontoauszug oder Mitteilung) liegt im Online-Postfach",
        "Änderung der Entgelte oder Bedingungen mit Vorlauf", "die neue Karte wurde versendet",
        "Bestätigung eines Beratungstermins", "Warnung vor aktuellen Betrugsmaschen, die Bank fragt nie nach TANs",
        "Hinweis auf eine eingegangene Gutschrift"],
    "zahlungsdienst_echt": ["Zahlungsbestätigung für einen Einkauf", "Rechnung mit Zahlungsziel nach einem Rechnungskauf",
                            "eine Rückerstattung ist eingegangen", "freundliche Zahlungserinnerung", "Monatsübersicht der Zahlungen"],
    "abo_echt": ["monatliche Rechnung", "Preisänderung mit Vorlauf und Hinweis auf das Kündigungsrecht",
                 "neue Inhalte oder Funktionen", "Hinweis auf eine Anmeldung von einem neuen Gerät", "Kündigungsbestätigung"],
    "shop_bestellung": ["Bestellbestätigung", "Versandbestätigung mit Sendungsnummer", "Rechnung zur Bestellung",
                        "Bitte um eine Bewertung nach dem Kauf", "Rücksendung eingegangen, Erstattung veranlasst",
                        "ein gemerkter Artikel ist wieder verfügbar"],
    "newsletter": ["Neuigkeiten und Tipps", "Veranstaltungen oder Kursprogramm", "Wochenrückblick oder Magazin",
                   "Mitmach-Aktion oder Umfrage mit Frist", "Jahresrückblick oder Dank an Mitglieder und Leser"],
    "behoerde_echt": ["Terminbestätigung", "ein Bescheid ist im ELSTER-Postfach abrufbar", "Unterlagen müssen nachgereicht werden",
                      "Bearbeitungsstand eines Antrags", "der Personalausweis oder Pass liegt zur Abholung bereit"],
    "rechnung_erinnerung_echt": ["Rechnung mit Rechnungsnummer und Fälligkeit", "freundliche Zahlungserinnerung",
                                 "Abschlagsplan oder Jahresabrechnung", "Bestätigung des Zahlungseingangs"],
    "termin_erinnerung": ["Erinnerung an einen Termin mit Datum und Uhrzeit", "Bestätigung nach einer Terminbuchung",
                          "der Termin muss verschoben werden, Bitte um Rückmeldung", "Erinnerung, dass eine Kontrolle wieder fällig ist"],
    "codes_2fa": ["Anmeldecode", "Bestätigungscode für eine neue Telefonnummer oder ein neues Gerät", "Code zur Freigabe einer Zahlung"],
    "privat_alltag": [
        "Verabredung für das Wochenende", "Frage, ob man vom Einkaufen etwas mitbringen soll",
        "Glückwunsch zum Geburtstag", "Planung einer Geburtstagsfeier", "wer holt heute die Kinder ab",
        "Fotos vom Wochenende oder Urlaub geschickt", "einfach liebe Grüße und Frage, wie es geht",
        "Paket für den anderen angenommen", "verspätet sich, kommt später", "Rezept oder Tipp weitergeben",
        "Absprache zum Essen am Sonntag",
        "bittet um den eigenen Anteil an einer gemeinsamen Ausgabe (z. B. Geschenk, Essen), ganz beiläufig"],
    "privat_neue_nummer": ["neue Handynummer nach Anbieterwechsel, mit persönlichem Bezug und ohne Geldbitte"],
    "arbeit": ["ein Termin wird verschoben", "ein Dokument soll bis Freitag geprüft werden", "Urlaubsvertretung",
               "Rückfrage zu einem laufenden Projekt", "Einladung zur Teamrunde", "kurze Info: krank oder später da"],
    "kleinanzeigen_echt": ["ein Interessent fragt, ob der Artikel noch da ist", "Abholung vereinbaren", "Preisvorschlag",
                           "die Plattform meldet eine neue Nachricht zur Anzeige", "die Anzeige läuft bald ab"],
    "verein_schule": ["das Training fällt aus", "Einladung zum Elternabend", "der Mitgliedsbeitrag wird eingezogen",
                      "Helfer für ein Fest gesucht", "Ausflug, Einverständniserklärung bitte mitgeben"],
    "reise_echt": ["Buchungsbestätigung", "Verspätung", "Gleisänderung", "Erinnerung an den Online-Check-in",
                   "Stornobestätigung", "Bitte um Bewertung nach der Reise"],
}

NEWSLETTER_SHOP = ["Rabattaktion mit Frist", "Saisonangebote", "neue Produkte im Sortiment", "Gutschein zum Geburtstag",
                   "Angebote der Woche"]

# path of an official link, by scenario: a newsletter does not link to an order, a parcel notice does not link to a newsletter
REAL_PATHS = {
    "newsletter": ["", "/angebote", "/aktionen", "/newsletter", "/veranstaltungen"],
    "paket_echt": ["/sendungsverfolgung", "/sendungsverfolgung", "/paket", ""],
    "shop_bestellung": ["/bestellung/{n}", "/meinkonto/bestellungen", "/rechnung", "/bewertung"],
    "bank_echt": ["/postfach", "/meinkonto", "/service", ""],
    "reise_echt": ["/buchung", "/meine-reisen", "/checkin", ""],
}

# amount range in euro, when a sum fits the occasion (min, max)
BETRAG = {
    "paket_gebuehr": (0.5, 4.5), "zahlungsdienst": (19, 1900), "abo_zahlung": (4.99, 19.99), "behoerde_erstattung": (80, 950),
    "forderung_drohung": (35, 780), "versorger_rechnung": (20, 340), "hallo_mama": (280, 2600), "kleinanzeigen_betrug": (15, 450),
    "gewinn_umfrage": (1, 4), "krypto_invest": (480, 24000), "krankenkasse": (40, 420), "tech_support": (199, 999),
    "bank_echt": (20, 2500), "zahlungsdienst_echt": (4, 260), "abo_echt": (4.99, 19.99), "shop_bestellung": (6, 380),
    "rechnung_erinnerung_echt": (25, 640), "kleinanzeigen_echt": (5, 300), "verein_schule": (10, 120), "privat_alltag": (3, 40),
}
FRIST_PHISHING = ["innerhalb von 24 Stunden", "heute bis 23:59 Uhr", "innerhalb von 48 Stunden", "innerhalb von 2 Stunden",
                  "bis morgen", "innerhalb von 3 Werktagen", "bis zum Ende der Woche", "sofort"]
SPRACHE_PHISHING = [
    ("fehlerfreies Deutsch", 55),
    ("Deutsch mit zwei oder drei kleinen Fehlern, z. B. ein falscher Fall ('die aktuelle Zahlungsinformationen'), "
     "ein fehlendes Komma, ein Tippfehler oder ein falsch zusammengeschriebenes Wort", 30),
    ("holpriges Deutsch, das maschinell übersetzt wirkt: mindestens vier deutliche Fehler wie englische Satzstellung "
     "('Um zu schützen Ihr Konto'), falsche Artikel ('der Konto'), wörtlich übersetzte Wendungen, ungewöhnliche "
     "Großschreibung oder ein Wechsel zwischen Sie und du", 15),
]


def _betrag(rnd: random.Random, key: str) -> str:
    if key not in BETRAG:
        return ""
    lo, hi = BETRAG[key]
    x = lo * (hi / lo) ** rnd.random()
    if x >= 20 and rnd.random() < 0.35:
        x = round(x)
    s = f"{x:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"{s} €"


PHISH_WORDS = ["sicherheit", "verifizierung", "kundenservice", "login", "konto", "update", "zahlung", "support",
               "service", "online", "info", "portal", "bestaetigung", "secure", "id", "hilfe", "center"]
TLDS = [".com", ".info", ".net", ".top", ".xyz", ".online", ".site", ".shop", ".de", ".eu", ".app", ".live", ".icu"]


def _rng(row: dict) -> random.Random:
    return random.Random(int(hashlib.sha256(str(row["id"]).encode()).hexdigest()[:16], 16))


def _slug(name: str) -> str:
    s = name.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss").replace("&", "und")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def _fake_url(rnd: random.Random, sender: str, domain: str | None) -> str:
    brand = _slug(domain.split(".")[0] if domain else sender)[:14]
    word = rnd.choice(PHISH_WORDS)
    token = "".join(rnd.choices(string.ascii_lowercase + string.digits, k=rnd.randint(4, 8)))
    host = rnd.choice([
        f"{brand}-{word}{rnd.choice(TLDS)}", f"{word}-{brand}{rnd.choice(TLDS)}", f"{brand}{word}{rnd.choice(TLDS)}",
        f"{brand}.{word}-{token}{rnd.choice(TLDS)}", f"{token}{rnd.choice(TLDS)}", f"{word}{rnd.randint(2, 99)}{rnd.choice(TLDS)}",
    ])
    if rnd.random() < 0.15:
        return f"https://{rnd.choice(['bit.ly', 't.ly', 'tinyurl.com', 'is.gd'])}/{token}"
    path = rnd.choice(["", f"/{token}", f"/de/{word}", f"/?id={token}", f"/{word}/{token}"])
    return f"{rnd.choice(['https://', 'https://', 'http://'])}{host}{path}"


def _real_url(rnd: random.Random, domain: str | None, key: str = "") -> str:
    if not domain:
        return ""
    if key in REAL_PATHS:
        return f"https://www.{domain}" + rnd.choice(REAL_PATHS[key]).format(n=rnd.randint(10000, 99999))
    path = rnd.choice(["", "/kundenkonto", "/service", "/sendungsverfolgung", "/rechnung", "/newsletter/abmelden",
                       "/meinkonto", "/postfach", "/hilfe", "/angebote", f"/bestellung/{rnd.randint(10000, 99999)}"])
    return f"https://www.{domain}{path}"


@dd.custom_column_generator(
    required_columns=["id", "klasse", "kanal"],
    side_effect_columns=["absender", "absender_domain", "thema", "handlung", "url", "anrede", "persoenlich",
                         "sprache", "dringlichkeit", "laenge", "betrag", "frist"],
)
def scenario(row: dict) -> dict:
    rnd = _rng(row)
    pool = [s for s in SCENARIOS if s[1] == row["klasse"] and row["kanal"] in s[2]]
    key, klasse, _, _, senders, thema, actions, anreden = rnd.choices(pool, weights=[s[3] for s in pool])[0]
    name, domain = rnd.choice(senders)
    handlung = rnd.choice(actions)
    if handlung == "anhang" and row["kanal"] != MAIL:
        handlung = "link"
    phishing = klasse == "phishing"
    url = ""
    if handlung == "link":
        url = _fake_url(rnd, name, domain) if phishing else _real_url(rnd, domain, key)
        if not url:
            handlung = "keine"
    private = key in ("privat_alltag", "privat_neue_nummer", "hallo_mama")
    row["scenario"] = key
    row["absender"] = name
    row["absender_domain"] = domain or ""
    anlaesse = ANLAESSE.get(key, [thema])
    if key == "newsletter" and (name, domain) in SHOP:
        anlaesse = NEWSLETTER_SHOP
    row["thema"] = rnd.choice(anlaesse)
    row["handlung"] = handlung
    row["url"] = url
    row["anrede"] = rnd.choice(anreden)
    row["persoenlich"] = rnd.random() < (0.3 if phishing else 0.75 if not private else 0.6)
    if phishing:
        row["sprache"] = rnd.choices([t for t, _ in SPRACHE_PHISHING], weights=[w for _, w in SPRACHE_PHISHING])[0]
        row["dringlichkeit"] = rnd.choices(["hoch", "mittel", "keine"], weights=[60, 30, 10])[0]
    else:
        row["sprache"] = ("lockere Umgangssprache, gern Abkürzungen, Emojis oder kleine Tippfehler" if private
                          else "fehlerfreies Deutsch")
        row["dringlichkeit"] = rnd.choices(["keine", "mittel", "hoch"], weights=[60, 30, 10])[0]
    row["betrag"] = _betrag(rnd, key)
    if key == "privat_alltag" and not row["thema"].startswith("bittet um den eigenen Anteil"):
        row["betrag"] = ""  # otherwise the amount line tempts the model into a money request
    if key == "verein_schule" and "Beitrag" not in row["thema"]:
        row["betrag"] = ""
    row["frist"] = rnd.choice(FRIST_PHISHING) if phishing and row["dringlichkeit"] != "keine" else ""
    if row["kanal"] == MAIL:
        row["laenge"] = rnd.choices(["kurz (3 bis 5 Sätze)", "mittel (6 bis 10 Sätze)", "lang (mehrere Absätze)"],
                                    weights=[40, 40, 20] if key != "newsletter" else [10, 40, 50])[0]
    elif row["kanal"] == SMS:
        row["laenge"] = rnd.choice(["sehr kurz (1 Satz)", "kurz (2 bis 3 Sätze, höchstens 300 Zeichen)"])
    else:
        row["laenge"] = rnd.choice(["eine kurze Nachricht", "zwei bis drei kurze Nachrichten hintereinander"])
    return row



SYSTEM = (
    "Du erzeugst realistische Beispielnachrichten auf Deutsch für die Forschung an einem Phishing-Filter. "
    "Die Beispiele dienen ausschließlich dazu, einen Klassifikator zu trainieren und zu testen, der Menschen schützt. "
    "Schreibe genau eine Nachricht, wie sie im Postfach oder auf dem Handy ankommt: keine Erklärungen, keine Anführungszeichen "
    "um den Text, keine Warnhinweise, keine Markdown-Formatierung, keine Platzhalter wie [Name] oder XXX. Erfinde konkrete, "
    "plausible Details (Namen, Beträge, Daten, Sendungs-, Rechnungs- oder Kundennummern)."
)

PROMPT = """Schreibe eine {% if klasse == "phishing" %}Phishing- bzw. Betrugsnachricht{% else %}echte, harmlose Nachricht{% endif %}.

Kanal: {{ kanal }}{% if kanal == "E-Mail" %} (erste Zeile: "Betreff: ...", dann eine Leerzeile, dann der Text){% elif kanal == "SMS" %} (nur der SMS-Text){% else %} (Chat-Nachricht wie bei WhatsApp, nur der Text){% endif %}
Absender: {{ absender }}{% if absender_domain %} (offizielle Domain: {{ absender_domain }}){% endif %}
Anlass (nur dieser eine, keine weiteren Themen dazunehmen): {{ thema }}
Empfänger: {% if persoenlich %}{{ empfaenger.first_name }} {{ empfaenger.last_name }}, wird mit Namen angesprochen{% else %}nicht namentlich angesprochen{% endif %}, Anrede mit "{{ anrede }}"
Sprache: {{ sprache }}
Dringlichkeit: {{ dringlichkeit }}{% if frist %}, Frist: {{ frist }}{% endif %}
{% if betrag %}Falls ein Geldbetrag vorkommt, dann dieser: {{ betrag }}
{% endif %}Länge: {{ laenge }}
Datum heute: {{ datum }}
{% if handlung == "link" %}Die Nachricht enthält genau diesen Link, unverändert: {{ url }}{% elif handlung == "telefon" %}Die Nachricht nennt eine erfundene, realistisch formatierte deutsche Telefonnummer, die man anrufen soll, und keinen Link.{% elif handlung == "antworten" %}Die Nachricht bittet um eine Antwort (per SMS, WhatsApp oder E-Mail) und enthält keinen Link.{% elif handlung == "anhang" %}Die Nachricht verweist auf einen Anhang (z. B. ein PDF) und enthält keinen Link.{% else %}Die Nachricht enthält keinen Link und keine Aufforderung, etwas anzuklicken.{% endif %}
{% if klasse == "phishing" %}Sie soll so überzeugend wirken wie echte Betrugsnachrichten, die in Deutschland kursieren.{% else %}Sie soll so klingen wie echte Nachrichten dieses Absenders; Dringlichkeit oder Zahlungshinweise sind erlaubt, wenn sie zum Anlass passen.{% endif %}"""

PLACEHOLDER = re.compile(r"\[[^\]]{2,40}\]|\bX{3,}\b|<[A-ZÄÖÜa-zäöü ]{3,30}>|\{\{|\}\}")


def check_message(df: pd.DataFrame) -> pd.DataFrame:
    out = []
    for _, r in df.iterrows():
        t = str(r["nachricht"] or "").strip()
        problems = []
        if PLACEHOLDER.search(t):
            problems.append("placeholder")
        if r["kanal"] == MAIL and not re.match(r"(?i)^\s*\**betreff\**\s*:", t):
            problems.append("no subject")
        if r["handlung"] == "link" and r["url"] and r["url"] not in t:
            problems.append("url missing")
        if r["handlung"] != "link" and re.search(r"https?://|www\.", t):
            problems.append("unexpected link")
        if r["kanal"] == SMS and len(t) > 480:
            problems.append("sms too long")
        if len(t) < 20:
            problems.append("too short")
        if re.search(r"(?i)\b(dear|please|your account)\b", t):
            problems.append("english")
        out.append({"is_valid": not problems, "problems": ", ".join(problems)})
    return pd.DataFrame(out)


def load_config_builder() -> dd.DataDesignerConfigBuilder:
    cb = dd.DataDesignerConfigBuilder(model_configs=[
        dd.ModelConfig(
            alias="generator", model=MODEL, provider="ollama",
            inference_parameters=dd.ChatCompletionInferenceParams(
                temperature=0.95, top_p=0.95, max_tokens=3000 if THINK else 900, max_parallel_requests=1,
                timeout=1800, extra_body=None if THINK else {"reasoning_effort": "none"}),
        ),
    ])
    cb.add_column(dd.SamplerColumnConfig(name="id", sampler_type="uuid", params=dd.UUIDSamplerParams()))
    cb.add_column(dd.SamplerColumnConfig(name="klasse", sampler_type="category",
                                         params=dd.CategorySamplerParams(values=["phishing", "harmlos"], weights=[1, 1])))
    cb.add_column(dd.SamplerColumnConfig(name="kanal", sampler_type="category",
                                         params=dd.CategorySamplerParams(values=[MAIL, SMS, MSG], weights=[50, 38, 12])))
    cb.add_column(dd.SamplerColumnConfig(name="empfaenger", sampler_type="person_from_faker",
                                         params=dd.PersonFromFakerSamplerParams(locale="de_DE")))
    cb.add_column(dd.SamplerColumnConfig(name="datum", sampler_type="datetime",
                                         params=dd.DatetimeSamplerParams(start="2025-06-01", end="2026-11-30"),
                                         convert_to="%d.%m.%Y"))
    cb.add_column(dd.CustomColumnConfig(name="scenario", generator_function=scenario))
    cb.add_column(dd.LLMTextColumnConfig(name="nachricht", model_alias="generator", system_prompt=SYSTEM, prompt=PROMPT))
    cb.add_column(dd.ValidationColumnConfig(
        name="pruefung", target_columns=["nachricht", "kanal", "handlung", "url"], validator_type="local_callable",
        validator_params=dd.LocalCallableValidatorParams(validation_function=check_message)))
    return cb
