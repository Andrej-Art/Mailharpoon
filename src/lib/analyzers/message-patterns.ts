// Two kinds of message that single patterns cannot tell from everyday ones, because only the combination counts: a
// request to pass on a code, and an offer of well-paid work through a messenger. German and English.
//
// Each search finds words and then compares their positions, so the time grows with the length of the text.

interface Span {
  at: number;
  end: number;
}

// Whole words, with German letters: \b treats "ü" as a word boundary.
const words = (alternatives: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`, "giu");
const find = (text: string, re: RegExp): Span[] => [...text.matchAll(re)].map((m) => ({ at: m.index, end: m.index + m[0].length }));
const inside = (spans: Span[], part: Span) => spans.filter((s) => s.at >= part.at && s.end <= part.end);
const near = (a: Span, b: Span, max: number) => (a.at >= b.end ? a.at - b.end : b.at - a.end) <= max;

/** The text cut at every match of the separator. */
function parts(text: string, separator: RegExp): Span[] {
  const out: Span[] = [];
  let at = 0;
  for (const m of text.matchAll(separator)) {
    out.push({ at, end: m.index });
    at = m.index + m[0].length;
  }
  out.push({ at, end: text.length });
  return out;
}
const SENTENCE_END = /[.!?…]+(?=\s|$)|\n+/g;
const CLAUSE_END = /[.!?…]+(?=\s|$)|\n+|[,;:()]|\s[-–—]\s|\s(?:und|aber|sondern|and|but)\s/gi;
const partOf = (list: Span[], s: Span): Span => list.find((p) => s.at >= p.at && s.at <= p.end) ?? { at: s.at, end: s.end };

const NEGATION = words("not|never|don't|dont|doesn't|didn't|won't|cannot|can't|nobody|no one|nicht|nie|niemals|niemand(?:em|en)?|kein(?:e|en|em|er|es)?");

// ---- a request to pass on a code

const CODE = words("[\\p{L}-]{0,30}codes?|otps?|[\\p{L}-]{0,30}pins?|tans?|pass-?codes?|(?:\\d|four|five|six|eight)[- ]digit numbers?|(?:\\d|vier|fünf|sechs|acht)[- ]?stellige[nrs]? (?:zahl|nummer|ziffernfolge)|zahlencodes?|digits|ziffern|(?:sms|text|text message|nachricht) (?:with|mit) (?:a|the|einer|der) (?:number|zahl|nummer)");
const PASS_ON = words(
  "send|sending|give|tell|forward|share|read|pass|provide|message|text|dm|whatsapp|screenshot|reply|respond|" +
    "schick(?:e|en|st|t)?|send(?:e|en|est|et)|sag(?:e|en|st|t)?|gib|gibst|geben|gebt|nenn(?:e|en|st|t)?|leit(?:e|en|est|et)|teil(?:e|en|st|t)|lies|lesen|liest|" +
    "verrat(?:e|en|et)|verrätst|schreib(?:e|en|st|t)?|zeig(?:e|en|st|t)?|diktier(?:e|en|st|t)?|übermitteln?|mitteilen|zukommen|antwort(?:e|en|est|et)",
);
// These say by themselves that the code goes to the sender of the message.
const PASS_BACK = words("weiterleiten|weiterzuleiten|weiterleitest|weitergeben|weiterschicken|zurückschicken|zurücksenden|zuschicken|zusenden|durchgeben|durchgibst|durchsagen|rüberschicken|vorlesen|let (?:me|us) know");
const TO_SENDER = words("me|us|back|over|here|mir|uns|an mich|zurück|rüber|weiter|durch|hierher|an diese nummer");
const REPLY = /^(?:reply|respond|antwort)/i;
// Asking for the code without a word for passing it on.
const ASK_FOR = words(
  "(?:what is|what's|whats|what was|what are) (?:the|that|your) (?:[\\p{L}\\p{N}-]+ ){0,3}(?:code|pin|otp|number|digits)|(?:i|we) (?:just |only |really |urgently )?(?:need|want) (?:the|that|your) (?:[\\p{L}\\p{N}-]+ ){0,3}(?:code|pin|otp|digits)|what (?:it|the (?:text|message|sms)) says|" +
    "wie lautet (?:der|die|dein|ihr) (?:[\\p{L}\\p{N}-]+ ){0,3}(?:[\\p{L}-]{0,30}code|pin|tan|zahl|nummer)|was steht (?:da|dort|drin|in der (?:sms|nachricht))|(?:brauche?|benötige|bräuchte|brauchen|benötigen|bräuchten) (?:(?:ich|wir|nur|noch|bitte|dringend|ganz|schnell|kurz|jetzt|mal|einmal) ){0,4}(?:den|die|diesen|deinen|ihren) (?:[\\p{L}\\p{N}-]+ ){0,3}(?:[\\p{L}-]{0,30}code|pin|tan|zahl|nummer)",
);
// "Send it to me": the code was named just before.
// Case matters: "Sie" is the person spoken to, "sie" can be the number.
const IT = /^(?:\s+(?:you|du|ihr|Sie|me|us|mir|uns|bitte|please|mal|kurz|just|doch))*\s+(?:it|that|them|this|ihn|den|diesen|die|sie|es)(?![\p{L}\p{N}])/u;
const IT_BEFORE = /(?<![\p{L}\p{N}])(?:it|that|ihn|den|diesen|sie|es)(?:\s+(?:me|us|mir|uns|bitte|mal|kurz|doch|dann|gleich|an mich))*\s+$/u;

// "Share your location with us" next to a code: what is asked for is something else.
const YOUR_OTHER = /^(?:\s+(?:you|du|ihr|Sie|me|us|mir|uns|bitte|please))*\s+(?:your|deine?n?|[Ii]hre?n?|eure?n?)\s+((?:[\p{L}\p{N}'-]+\s*){1,3})/u;

// The code came to the phone of the person who is asked.
const YOUR_PHONE = words("(?:on|to|at|in) your (?:own )?(?:phone|mobile|cell|cellphone|smartphone|handset|telephone|whatsapp|messages)(?: number| phone)?|(?:auf|an) (?:dein|deine|deinem|ihr|ihre|ihrem|euer|eure|eurem) (?:handy|telefon|smartphone|mobiltelefon|mobilgerät|whatsapp)(?:nummer)?");
const YOUR_NUMBER = words("your (?:phone |mobile |cell |telephone |whatsapp )?number|(?:deine?r?|ihre?r?|eure?r?) (?:handy|telefon|mobil|ruf|whatsapp[- ]?)?nummer");
const NUMBER_USED = words("mistake|mistakenly|accident|accidentally|wrong|wrongly|enter(?:ed)?|typed|used|put|gave|given|registered|listed|sent|send|versehen|versehentlich|falsch|irrtümlich|angegeben|eingegeben|eingetippt|eingetragen|verwendet|benutzt|hinterlegt|registriert|vertippt|genommen|geschickt|gesendet|gegangen|geht|ging");
const TEXTED_YOU = words("texted you");
// "the text that you got": what follows the comma belongs to the text message.
const SMS_YOU_GOT = words("(?:sms|text message|text),? (?:die|which|that) (?:[\\p{L}\\p{N}-]+ ){0,5}(?:got|get|received|receive|came|bekommen|bekommst|erhalten|erhältst|kriegst|gekriegt|kam|kommt|gekommen|ankommt|angekommen)");
const SMS = words("sms|text message|text|by text|via text");
const ARRIVED = words(
  "received?|receives|receiving|got|get|gets|getting|sent|came|come|comes|coming|arrived?|arrives|arriving|went|goes|landed|shows|showed|appears|appeared|popped|" +
    "bekommen|bekommst|bekommt|bekamst|erhalten|erhältst|erhielt(?:st|en)?|kriegst|kriegen|gekriegt|kam|kommt|kommen|gekommen|ankam|ankommt|ankommen|angekommen|eingegangen|eingeht|geschickt|gesendet|gegangen|ging|geht|gelandet|empfangen|zugestellt|zugeschickt",
);
const JUST_CAME = words(
  "(?:just|now|recently) (?:received|got|get|sent|came|arrived|went)|(?:about to|should|will|'ll|going to) (?:receive|get|arrive|come)|" +
    "(?:gerade|eben|soeben|gleich|jetzt|vorhin) (?:[\\p{L}\\p{N}-]+ ){0,5}(?:bekommen|bekommst|bekommt|erhalten|erhältst|kriegst|gekriegt|kam|kommt|gekommen|ankam|ankommt|ankommen|angekommen|eingegangen|geschickt|gesendet)",
);
const DIGITS = words("(?:\\d|four|five|six|eight)[- ]digits?|(?:\\d|vier|fünf|sechs|acht)[- ]?stellige[nmrs]?");

const AROUND = 300;

/**
 * Whether the message asks the reader to pass on a code. "phone": and says that the code came to the reader's own
 * phone, which only the owner of that phone may use. "code": a code that has 4 to 8 digits or arrived just now, without
 * that. Null for any other request ("send me the code for the door").
 */
export function codeRequest(raw: string): "phone" | "code" | null {
  const text = raw.replace(/[’‘]/g, "'");
  const codes = find(text, CODE);
  if (!codes.length) return null;
  const sentences = parts(text, SENTENCE_END);
  const clauses = parts(text, CLAUSE_END);
  const negations = find(text, NEGATION);
  const toSender = find(text, TO_SENDER);

  const negated = (s: Span) => inside(negations, partOf(clauses, s)).length > 0;
  const asks: Span[] = [];
  const passBack = find(text, PASS_BACK);
  for (const verb of [...find(text, PASS_ON), ...passBack]) {
    if (negated(verb)) continue; // "do not share this code"
    const sentence = partOf(sentences, verb);
    const word = text.slice(verb.at, verb.end);
    const wants = passBack.includes(verb) || REPLY.test(word) || inside(toSender, sentence).some((m) => near(m, verb, 120) && !negated(m)); // "leiten Sie den Code, ..., nicht an uns weiter"
    if (!wants) continue;
    const other = YOUR_OTHER.exec(text.slice(verb.end, verb.end + 80));
    if (other && !find(other[1], CODE).length) continue;
    const here = inside(codes, sentence).some((c) => near(c, verb, 160));
    const it = IT.test(text.slice(verb.end, verb.end + 40)) || IT_BEFORE.test(text.slice(Math.max(sentence.at, verb.at - 40), verb.at));
    const before = codes.some((c) => c.end <= verb.at && near(c, verb, 250));
    if (here || (it && before)) asks.push(verb);
  }
  for (const ask of find(text, ASK_FOR)) {
    if (!negated(ask) && codes.some((c) => near(c, ask, 250) || inside([c], ask).length)) asks.push(ask);
  }
  if (!asks.length) return null;

  const arrived = find(text, ARRIVED).filter((a) => !asks.some((v) => v.at === a.at));
  const together = (a: Span[], b: Span[], list: Span[]) => a.filter((x) => inside(b, partOf(list, x)).some((y) => y.at !== x.at));
  const phone = [
    ...together(find(text, YOUR_PHONE), [...arrived, ...codes], sentences),
    ...together(find(text, YOUR_NUMBER), find(text, NUMBER_USED), sentences),
    ...together(find(text, SMS), arrived, clauses),
    ...find(text, SMS_YOU_GOT),
    ...find(text, TEXTED_YOU),
  ];
  if (asks.some((v) => phone.some((p) => near(p, v, AROUND)))) return "phone";
  const recent = [...find(text, DIGITS), ...find(text, JUST_CAME)];
  return asks.some((v) => recent.some((p) => near(p, v, AROUND))) ? "code" : null;
}

// ---- well-paid work through a messenger

const WORK = words(
  "[\\p{L}-]{0,30}jobs?|work from home|working from home|home ?office|remote work|online work|part[- ]time|side (?:job|hustle|income)|vacanc(?:y|ies)|hiring|recruiters?|recruiting|recruitment|employees|" +
    "[\\p{L}]{0,30}(?:verdienst|einkommen)|heimarbeit|[\\p{L}]{0,30}mitarbeiter(?:in|innen)?|teilzeit|nebenbei|nebentätigkeit|nebenberuflich|personalabteilung|personalvermittl(?:er|erin|ung)|stellenangebot|arbeit|tätigkeit|earn|earning|verdiene?n?|verdienst",
);
const MESSENGER = words("whats ?app|telegram|wa\\.me|t\\.me|(?:via|per|über|on|auf|by) signal");
// A usual way to apply next to the messenger.
const APPLY = words("lebenslauf|bewerbungsunterlagen|bewerbungsmappe|cv|resume|résumé|careers? (?:page|site|portal)|karriereseite|karriereportal|bewerbungsportal");
const EASY = words("no (?:prior |previous )?experience|without experience|ohne (?:vor)?(?:kenntnisse|erfahrung)|keine (?:vor)?(?:kenntnisse|erfahrung)|from (?:home|your phone|your mobile|anywhere)|von zu ?hause(?: aus)?|von überall|am handy|mit dem handy|(?:\\d+|one|two|few|ein bis zwei|wenige) (?:hours?|minutes|stunden?|minuten) (?:a|per|pro|am|each|täglich)(?: day| tag)?");
const MONEY = /(?:(?<up>up to|bis zu)\s+)?(?:(?:€|\$|£|euros?|eur|usd|gbp)\s?)?(?<from>\d{1,3}(?:[.,]\d{3})+|\d{2,6})(?:[.,]\d{1,2})?(?:\s?(?:-|–|bis|to|and|und)\s?(?:(?:€|\$|£|eur|usd|gbp)\s?)?(?<to>\d{1,3}(?:[.,]\d{3})+|\d{2,6}))?\s?(?:€|\$|£|euros?|eur|usd|dollars?|pounds?|gbp)?/giu;
const CURRENCY = /€|\$|£|eur|usd|dollar|pound|gbp/i;
const PER_DAY = /^\W{0,3}(?:(?:netto|brutto|cash|bar|in cash)\s+)?(?:(?:per|a|each|every|pro|am|je|jeden|the|\/)\s*(?:working\s)?(?:day|tag|arbeitstag)|daily|täglich|tgl)/iu;
const PER_DAY_BEFORE = /(?:daily|per day|a day|täglich|pro tag|am tag|tageslohn|tagesverdienst|tagesgage)[^.!?\n\d]{0,30}$/iu;
const PER_OTHER = /^\W{0,3}(?:(?:netto|brutto|gross|net)\s+)?(?:(?:per|an?|each|pro|im|in der|die|je|\/)\s*(?:hour|month|year|week|annum|stunde|std|monat|jahr|woche)|hourly|monthly|yearly|annually|weekly|stündlich|monatlich|jährlich|wöchentlich)/iu;
const amount = (s: string | undefined) => Number((s ?? "0").replace(/[.,]/g, ""));

const HIGH_DAILY_PAY = 150;
const DAILY_PAY = 50;
const TOGETHER = 600;

/** Whether the message offers work with high daily or "up to" pay and names a messenger as the only way to get in touch. */
export function messengerJob(raw: string): boolean {
  const text = raw.replace(/[’‘]/g, "'");
  const messengers = find(text, MESSENGER);
  if (!messengers.length || find(text, APPLY).length) return false;
  const work = find(text, WORK);
  if (!work.length) return false;
  const easy = find(text, EASY).length > 0;
  for (const m of text.matchAll(MONEY)) {
    if (!CURRENCY.test(m[0])) continue;
    const pay = { at: m.index, end: m.index + m[0].length };
    const after = text.slice(pay.end, pay.end + 30);
    if (PER_OTHER.test(after)) continue;
    const daily = PER_DAY.test(after) || PER_DAY_BEFORE.test(text.slice(Math.max(0, pay.at - 50), pay.at));
    if (!daily && !m.groups?.up) continue;
    const most = Math.max(amount(m.groups?.from), amount(m.groups?.to));
    if (most < (easy ? DAILY_PAY : HIGH_DAILY_PAY)) continue;
    if (work.some((w) => near(w, pay, TOGETHER)) && messengers.some((x) => near(x, pay, TOGETHER))) return true;
  }
  return false;
}
