// Content and sender analysis for pasted messages (email, SMS, chat).
// Patterns follow the scam types reported by consumer-protection agencies
// (parcel fees, bank/TAN, "hi mum", fake support, prizes, advance fee, CEO fraud).
import { parse as parseDomain } from "tldts";
import { analyzeBrand, brandsIn, isMailProvider, isOfficialDomain, ownsBrand } from "./brand";
import { signal, type LayerResult, type Signal } from "./types";
import { parseTarget } from "./url";
import type { ParsedMessage } from "@/lib/text/parse";
import { companiesInMailbox, companiesInName } from "@/lib/text/sender-name";

type Rule = [id: string, weight: number, pattern: RegExp];

// Each rule fires at most once. Patterns are German and English.
const CONTENT_RULES: Rule[] = [
  ["msg_family_new_number", 2.4, /\b(hallo|hi|hey)\s+(mama|mami|papa|papi|mum|mom|dad)\b.{0,160}\b(neue nummer|new number|handy (ist )?(kaputt|defekt|ins wasser)|phone (is )?(broken|lost))|\b(neue nummer|new number)\b.{0,80}\b(mama|papa|mum|mom|dad)\b/is],
  ["msg_gift_cards", 2.2, /\b(google[- ]?play|itunes|apple|amazon|steam|paysafe)[- ]?(karte|karten|card|cards|gutschein|code)\b|\bgift ?cards?\b|\bgutscheinkarten?\b/i],
  ["msg_crypto", 1.6, /\b(bitcoin|btc|krypto|crypto|usdt|ethereum|wallet)\b.{0,120}\b(schick|send|überweis|transfer|verdoppel|double|invest|gewinn|profit)/is],
  ["msg_wallet_address", 1.4, /\b(bc1[a-z0-9]{25,60}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|0x[a-fA-F0-9]{40})\b/],
  ["msg_parcel_fee", 2.0, /\b(paket|sendung|zustellung|lieferung|parcel|package|delivery|shipment)\b.{0,200}\b(gebühr|zollgebühr|nachzahlung|lagergebühr|fee|customs|duty|zahlen|pay)\b|\b(gebühr|fee)\b.{0,30}\d+[,.]\d{2}\s?(€|eur|euro|\$|£)/is],
  ["msg_account_locked", 1.4, /\b(gesperrt|sperrung|eingeschränkt|deaktiviert|gelöscht|pausiert|suspended|locked|restricted|disabled|deactivated|will be (closed|deleted))\b/i],
  ["msg_payment_failed", 1.2, /\b(nicht abgebucht|abbuchung (ist )?fehlgeschlagen|zahlung (ist )?fehlgeschlagen|konnte nicht (abgebucht|eingezogen)|payment (has )?failed|unable to (process|charge) your payment|billing problem)\b/i],
  ["msg_verify_account", 1.4, /\b(verifizier|bestätigen sie (ihre|ihr)|bestätige (deine|dein)|daten (aktualisieren|bestätigen)|identität (bestätigen|verifizieren)|verify (your|account|identity)|confirm your (account|identity|details)|update your (payment|billing|account))/i],
  ["msg_credentials", 1.6, /\b(passwort|kennwort|zugangsdaten|pin\b|tan\b|pushtan|login[- ]?daten|password|passcode|one[- ]time code|security code|verification code)\b.{0,80}\b(eingeben|senden|schicken|mitteilen|bestätigen|enter|send|share|confirm|provide)/is],
  ["msg_send_code", 2.2, /\b(code|bestätigungscode),?\s.{0,60}\b(an diese nummer|an mich|weiterleiten|zurückschicken|send (it|me)|forward)/is],
  ["msg_urgency", 0.7, /\b(innerhalb von \d+ (stunden|tagen)|within \d+ (hours|days)|(?<!ab )sofort|umgehend|unverzüglich|heute noch|letzte mahnung|final notice|immediately|urgent|dringend|act now|expires? today|läuft heute ab)\b/i],
  ["msg_threat_authority", 1.8, /\b(haftbefehl|verhaftung|polizei|staatsanwalt|gericht|arrest|warrant|lawsuit|klage)\b/i],
  ["msg_prize", 1.6, /\b(gewonnen|gewinner|gewinnspiel|glückwunsch.{0,40}ausgewählt|winner|you('ve| have) won|prize|lottery|lotto|selected to receive)\b/i],
  ["msg_inheritance", 2.0, /\b(erbe|erbschaft|erben|inheritance|beneficiary|next of kin)\b.{0,160}\b(million|mio|\$|€|usd|eur)/is],
  ["msg_refund_bait", 1.2, /\b(rückerstattung|erstattung|steuerrückerstattung|refund|reimbursement|cashback)\b.{0,160}\b(iban|kontodaten|bankdaten|card|karte|formular|form|link|hier|here)\b/is],
  ["msg_tech_support", 2.0, /\b(computer|pc|gerät|device|windows|microsoft|apple|mac)\b.{0,80}\b(infiziert|virus|gehackt|infected|hacked|compromised)\b.{0,160}\b(rufen sie|anrufen|call|kontaktieren sie)/is],
  ["msg_callback", 0.9, /\b(rufen sie (uns |sofort |umgehend )?(an|zurück)|rufen sie .{0,30} an|call (us|now|immediately|this number)|kundendienst an)\b/i],
  ["msg_ceo_fraud", 1.8, /\b(geschäftsführer|ceo|vorstand|chef)\b.{0,200}\b(überweisung|überweisen|zahlung|gutschein|karten|wire|transfer|payment|vertraulich|confidential|im meeting|in a meeting)\b/is],
  ["msg_id_copy", 1.4, /\b(kopie (ihres|deines) (ausweises|personalausweises|passes)|ausweisdokument|copy of your (id|passport))\b/i],
  ["msg_generic_greeting", 0.5, /\b(sehr geehrter kunde|sehr geehrte kundin|lieber kunde|liebe kundin|lieber nutzer|dear (customer|user|client|valued|account holder|sir\/madam))\b/i],
  ["msg_storage_full", 1.2, /\b(postfach|mailbox|speicher|storage)\b.{0,60}\b(voll|full|überschritten|exceeded)\b/i],
  ["msg_voicemail_lure", 1.0, /\b(neue sprachnachricht|sprachnachricht erhalten|voicemail|voice message)\b.{0,80}(hier|here|http|link)/is],
];

const PHONE_RE = /(?:\+|00)\d{1,3}[\s/-]?\d{2,5}[\s/-]?\d{3,}|\b0\d{2,5}[\s/-]?\d{3,}(?:[\s/-]?\d{2,})?/;

// Calls to action that are not a regular link: obfuscated addresses ("www . site . com",
// "http : / /"), SMS short codes ("Text WIN to 85023") and premium-rate numbers.
const CTA_RE =
  /\bh\s?t\s?t\s?p\s?s?\s?:\s?\/\s?\/|\bwww\s?\.\s?[a-z0-9-]+\s?\.\s?[a-z]{2,}|\b(text|txt|send|sms|reply|simse?)\s+[A-Z0-9]{2,12}\s+(to|an)\s+\d{4,6}\b|\b09\d{8,10}\b|\b(click|klicken sie) (here|hier)\b|\b(visit|besuchen sie|order|bestellen sie) (now|today|jetzt|heute|our|unsere)/i;

/** Providers whose senders are rated as private ones (see also isMailProvider). A Return-Path at another domain is not counted there. */
const LARGE_FREEMAIL = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "icloud.com", "me.com", "aol.com",
  "gmx.de", "gmx.net", "web.de", "t-online.de", "freenet.de", "mail.de", "posteo.de", "proton.me", "protonmail.com", "yandex.ru", "mail.ru",
]);

/** All known providers where anybody gets a mailbox: for the addresses that an answer goes to. */
const FREEMAIL = new Set([
  ...LARGE_FREEMAIL,
  "outlook.de", "outlook.fr", "outlook.es", "outlook.it", "outlook.at", "hotmail.de", "hotmail.fr", "hotmail.it", "hotmail.es", "hotmail.co.uk",
  "live.de", "live.fr", "live.nl", "live.co.uk", "msn.com", "yahoo.de", "yahoo.fr", "yahoo.it", "yahoo.es", "yahoo.co.uk", "ymail.com", "rocketmail.com",
  "aol.de", "mac.com", "gmx.at", "gmx.ch", "gmx.com", "arcor.de", "mailbox.org", "mail.com", "email.com",
  "tutanota.com", "tutanota.de", "tuta.com", "tuta.io", "tutamail.com", "pm.me", "protonmail.ch", "zohomail.com", "zohomail.eu", "zoho.com",
  "fastmail.com", "yandex.com", "ya.ru", "bk.ru", "inbox.ru", "list.ru", "bluewin.ch", "aon.at", "chello.at", "orange.fr", "laposte.net", "free.fr",
  "libero.it", "wp.pl", "o2.pl", "onet.pl", "interia.pl", "seznam.cz", "btinternet.com", "comcast.net", "qq.com", "163.com", "126.com",
]);

const reg = (domain: string) => parseDomain(domain, { allowPrivateDomains: true }).domain ?? domain;

export interface MessageData {
  kind: ParsedMessage["kind"];
  subject: string | null;
  from: ParsedMessage["from"];
  replyTo: ParsedMessage["replyTo"];
  auth: ParsedMessage["auth"];
  claimedBrands: string[];
  linkCount: number;
  length: number;
  rules: string[];
}

export function analyzeMessageContent(m: ParsedMessage): LayerResult<MessageData> {
  const start = Date.now();
  const s: Signal[] = [];
  // An email can say one thing in its plain text and another in its HTML, and programs show only one of them. Both are
  // read, each for itself; a rule still counts once.
  const texts = [m.body, m.alternative ?? ""].filter((x, i) => i === 0 || x).map((x) => `${m.subject ?? ""}\n${x}`);
  const rules: string[] = [];

  const hasPhone = texts.some((text) => PHONE_RE.test(text));
  for (const [id, w, re] of CONTENT_RULES) {
    // A call-back request only matters when the message actually supplies a number to call.
    if ((id === "msg_callback" || id === "msg_tech_support") && !hasPhone) continue;
    if (texts.some((text) => re.test(text))) {
      rules.push(id);
      s.push(signal("message", id, w));
    }
  }

  // Link text that shows one address while pointing to another (HTML mails).
  for (const l of m.links) {
    const shown = l.text?.match(/(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})/i)?.[1];
    if (shown) {
      const shownDomain = reg(shown.toLowerCase());
      const realDomain = (() => {
        try {
          return reg(new URL(l.url).hostname);
        } catch {
          return null;
        }
      })();
      if (realDomain && shownDomain && realDomain !== shownDomain) {
        s.push(signal("message", "msg_link_text_mismatch", 2.4, { shown: shownDomain, real: realDomain }));
        break;
      }
    }
  }

  const claimedBrands = [...new Set(texts.flatMap((text) => brandsIn(text.slice(0, 4000))))];
  const hasAsk = m.links.length > 0 || hasPhone || rules.length > 0 || texts.some((text) => CTA_RE.test(text));
  if (!hasAsk && !oddAnswer(m) && m.body.length > 0) s.push(signal("message", "msg_no_call_to_action", -1.4));

  return {
    layer: "message",
    status: "ok",
    ms: Date.now() - start,
    signals: s,
    data: {
      kind: m.kind,
      subject: m.subject,
      from: m.from,
      replyTo: m.replyTo,
      auth: m.auth,
      claimedBrands,
      linkCount: m.links.length,
      length: m.body.length,
      rules,
    },
  };
}

/** What shows that a domain imitates a company (paypa1-service.com), by the brand checks for links. */
function imitation(domain: string): Signal[] {
  try {
    return analyzeBrand(parseTarget(`https://${domain}`)).signals.filter((x) => x.weight > 0 && ["homoglyph", "typosquat", "mixed_script"].includes(x.id));
  } catch {
    return [];
  }
}

const free = (d: string) => FREEMAIL.has(d) || FREEMAIL.has(reg(d));
const imitates = (d: string) => imitation(d).length > 0;

/** An answer leaves a company for a free mailbox, or goes to an imitated domain or an address that cannot be read. That is a call to action too. */
const oddAnswer = (m: ParsedMessage) => m.from !== null && (m.replyUnread === true || m.replyDomains.some((d) => imitates(d) || (free(d) && !free(m.from!.domain))));

/** Sender checks: only meaningful when the user pasted an email with a sender. */
export function analyzeSender(m: ParsedMessage, claimedBrands: string[]): LayerResult | null {
  if (!m.from) return null;
  const start = Date.now();
  const s: Signal[] = [];
  const S = "sender" as const;
  const domain = reg(m.from.domain);
  const freemail = LARGE_FREEMAIL.has(m.from.domain) || isMailProvider(m.from.domain);

  // Authentication results are only present when the full source (headers) was pasted, and then they are part of the text:
  // a failure counts against the message, a "pass" does not count for it. It would not say that the message is harmless
  // either, only where it comes from.
  const { spf, dkim, dmarc } = m.auth;
  if (dmarc === "fail") s.push(signal(S, "sender_dmarc_fail", 2.6));
  else if (spf === "fail" || spf === "softfail" || dkim === "fail") s.push(signal(S, "sender_auth_fail", 1.6, { spf: spf ?? "-", dkim: dkim ?? "-" }));

  // Companies let others send and answer their emails. An answer that goes to a free mailbox, to a domain that imitates a
  // company or to an address that cannot be read is something else.
  const odd = [...m.replyDomains.filter(imitates), ...m.replyDomains.filter(free)];
  const usual = odd.length || m.replyUnread || m.replyAside ? {} : { usual: true as const };
  // Of several addresses the most conspicuous one counts.
  const elsewhere = [...odd, ...m.replyDomains].find((d) => reg(d) !== domain);
  if (elsewhere) s.push({ ...signal(S, "sender_reply_to_mismatch", 1.4, { replyTo: elsewhere }), ...usual });
  else if (m.replyUnread) s.push(signal(S, "sender_reply_to_unread", 1.4));

  // Display name or content claims a brand, but the address belongs to someone else.
  // Anybody gets a mailbox at such a provider, so an address there does not speak for the provider itself.
  const owns = (b: string) => !isMailProvider(domain) && ownsBrand(domain, b);
  const named = companiesInName(m.from.name);
  const foreign = (b: string) => !owns(b);
  const inText = claimedBrands.find(foreign);
  const official = isOfficialDomain(domain);
  const names = freemail ? named.written : brandsIn(m.from.name);
  let spoof: string | undefined;
  let brand: string | undefined;
  if (!freemail) {
    brand = names[0] ?? inText;
    if (names.length && !owns(names[0]) && !official) spoof = names[0];
  } else if (official) {
    // Behind a free mailbox stands no company, also when a known one runs the provider (gmail.com). There, another one in the
    // name has to stand alone or next to a word that a company adds.
    spoof = named.only.find(foreign);
    brand = spoof ?? names[0] ?? inText;
  } else {
    spoof = named.sure[0] ?? named.maybe[0];
    brand = spoof ?? inText;
  }
  // People write about companies ("I ordered it at …" from a private mailbox), and some are called like one. Not a sender who
  // poses as one, also in another spelling or in the address ("paypal-service@…").
  const poses = named.poses || (official && names.length) || companiesInMailbox(m.from.address).sure.length;
  const mention = freemail && !poses ? { mention: true as const } : {};
  if (spoof) s.push({ ...signal(S, "sender_display_spoof", 2.4, { brand: spoof, domain: m.from.domain }), ...mention });
  else if (brand && !names.length && !owns(brand) && !official) s.push({ ...signal(S, "sender_brand_mismatch", 1.6, { brand, domain: m.from.domain }), ...mention });
  if (freemail && brand) s.push({ ...signal(S, "sender_freemail_brand", 1.2, { domain: m.from.domain, brand }), ...mention });

  if (m.returnPath && reg(m.returnPath) !== domain && !LARGE_FREEMAIL.has(m.from.domain)) {
    // Nor does a mailing service have an imitated name. Small companies do send through a free mailbox.
    const common = imitates(m.returnPath) ? {} : usual;
    const service = common.usual && !freemail && !names.length && !named.poses && !companiesInMailbox(m.from.address).sure.length ? { service: true as const } : {};
    s.push({ ...signal(S, "sender_return_path_mismatch", 0.4), ...common, ...service });
  }

  // Lookalike sender domains (paypa1-service.com) – reuse the URL brand checks.
  if (!freemail) s.push(...imitation(m.from.domain).map((x) => ({ ...x, layer: S })));

  return {
    layer: S,
    status: "ok",
    ms: Date.now() - start,
    signals: s,
    data: { from: m.from, replyTo: m.replyTo, replyDomains: m.replyDomains, returnPath: m.returnPath, auth: m.auth, freemail },
  };
}
