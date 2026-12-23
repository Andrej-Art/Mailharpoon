// A request to pass on a code that came to the reader. German and English.
import { clauses, find, inside, near, NEGATION, partOf, plainQuotes, sentences, words, type Span } from "@/lib/text/word-search";

const NUMERAL = "(?:\\d|four|five|six|eight|vier|fünf|sechs|acht)";
const CODE = words(`[\\p{L}-]{0,30}codes?|otps?|[\\p{L}-]{0,30}pins?|(?:push|sms|mobile|photo|chip|m)?-?tans?|pass-?codes?|(?:zahlen|ziffern|zeichen)(?:folge|kombination|reihe)|(?:transaktions|bestätigungs|verifizierungs|verifikations|prüf|sicherheits|geheim|freigabe)(?:nummer|zahl)|${NUMERAL}[- ]digit numbers?|${NUMERAL}[- ]?stellige[nrs]? (?:zahl|nummer|ziffernfolge)|digits|ziffern|(?:sms|text|text message|nachricht) (?:with|mit) (?:a|the|some|einer|der) (?:numbers?|zahl|nummer)`);
const THE_NUMBER = words("(?:the|that|die|der) (?:numbers?|digits|zahl|zahlen|nummer|ziffern)");
// A code that proves who someone is, not one for a door, a booking or a discount.
const PROOF_CODE = words("(?:verification|verifying|security|log-?in|sign-?in|one[- ]time|authentication|activation|registration) (?:codes?|pins?|passcodes?)|otps?|(?:verifizierungs|verifikations|sicherheits|anmelde|login|einmal|aktivierungs|freischalt|registrierungs|prüf|bestätigungs)-?codes?|(?:push|sms|mobile|photo|chip|m)?-?tans?|(?:whatsapp|google|telegram|instagram|facebook|paypal|sms)[- ]codes?");

// ---- what is asked for
const PASS_ON = words(
  "send|sending|give|tell|forward|share|read|pass|provide|message|text|write|paste|dm|whatsapp|screenshot|reply|respond|" +
    "schick(?:e|en|st|t)?|send(?:e|en|est|et)|sag(?:e|en|st|t)?|gib|gibst|geben|gebt|nenn(?:e|en|st|t)?|leit(?:e|en|est|et)|teil(?:e|en|st|t)|lies|lesen|liest|" +
    "verrat(?:e|en|et)|verrätst|schreib(?:e|en|st|t)?|zeig(?:e|en|st|t)?|diktier(?:e|en|st|t)?|übermitteln?|mitteilen|weiterzuleiten|zukommen|antwort(?:e|en|est|et)",
);
// These say by themselves that the code goes to the sender of the message.
const PASS_BACK = words("weiterleiten|weiterleitest|weitergeben|weiterschicken|zurückschicken|zurücksenden|zuschicken|zusenden|durchgeben|durchgibst|durchsagen|rüberschicken|vorlesen|let (?:me|us) know(?= (?:the|what|which|your|that)(?![\\p{L}]))");
const TO_SENDER = words("me|us|back|over|along|here|mir|uns|an mich|zurück|rüber|weiter|durch|hier|hierher|an diese nummer|(?:our|unsere[mnr]?|the support|the security|dem|der) ?(?:agents?|teams?|staff|advisors?|operators?|employees?|mitarbeiter(?:in|n)?|kundendienst|kundenservice|support|kolleg(?:e|en|in))");
const REPLY = /^(?:reply|respond|antwort)/i;
// These verbs are about handing something over, whether or not they say to whom.
const HAND_OVER = words(
  "share|sharing|forward(?:ing)?|provide|providing|repeat|copy(?: and |[- ])?(?:paste)?|read (?:it|them|me|us|out)|pass(?:ing)? (?:it|them|me|us)|tell(?:ing)? (?:me|us)|sending (?:it|them|me|us)|post(?= (?:it|them|the))|screenshot|" +
    "nennen|mitteilen|teilen sie uns|durchgeben|durchsagen|weiterleiten|weiterschicken|weitersenden|zurückschicken|zusenden|zuschicken|vorlesen|abtippen|abfotografieren|posten|verraten",
);
// Someone at a door or a counter gets the code, not the sender of the message.
const OTHERS = words("(?:the |your |dem |der |den |an )?(?:drivers?|couriers?|delivery (?:man|person)|counter|reception(?:ist)?|cashier|entrance|zusteller(?:in|n)?|fahrer(?:in|n)?|kurier(?:in|en)?|bot(?:e|en)|empfang|filiale|kasse|schalter|eingang|techniker(?:in|n)?)");
const FILL = "you|u|du|ihr|Sie|me|us|mir|uns|bitte|please|mal|kurz|schnell|einfach|just|doch|hier|here|with|mit";
// "Send it to me", "reply with yours": the code was named just before. Case matters: "Sie" is the person spoken to, "sie"
// can be the number, and an article before a German noun ("den Schlüssel") names something else.
const PRONOUN =
  "(?:it|them|yours|ihn|sie|es|deinen|the (?:numbers?|digits)|die (?:zahl|zahlen|ziffern|nummer))(?![\\p{L}\\p{N}])|(?:den|die|das|diesen|diese)(?![\\p{L}\\p{N}])(?!\\s+(?:[\\p{Ll}\\p{N}-]+\\s+)?\\p{Lu})|(?:that|this)(?=\\s*(?:[.,!?;]|$)|\\s+(?:to|back|here|over|asap|please|when|as|so|and)(?![\\p{L}\\p{N}]))";
const IT = new RegExp(`^(?:\\s+(?:${FILL}))*\\s+(?:${PRONOUN})`, "u");
const IT_BEFORE = new RegExp(`(?<![\\p{L}\\p{N}])(?:it|that|ihn|den|die|das|diesen|sie|es)(?:\\s+(?:me|us|mir|uns|bitte|mal|eben|rasch|noch|auch|kurz|schnell|einfach|doch|dann|gleich|hier|an mich))*\\s+$`, "iu");
// "Send us the form", "share your location with us" next to a code: something else is asked for.
const OBJECT = new RegExp(`^(?:\\s+(?:${FILL}))*\\s+(?:an?|the|your|my|das|die|der|den|dem|einen?|deine?n?|[Ii]hre?n?|eure?n?)\\s+((?:[\\p{L}\\p{N}'-]+\\s*){1,5})`, "u");
// Asking for the code without a word for passing it on.
const KNOWN = "(?:the|that|your|der|die|den|dein|deinen|ihr|ihren|diesen) (?:[\\p{L}\\p{N}-]+ ){0,3}(?:[\\p{L}-]{0,30}codes?|pin|otp|[\\p{L}-]{0,10}tan|zahl|nummer|numbers?|digits|ziffern)";
// What a text message says is asked for: the code need not be named.
const ASK_SMS = words("was steht in der sms|was (?:sagt|schreibt) die sms|what (?:does|did) (?:the|that) (?:text|text message|sms) say|what (?:is|was) in (?:the|that) (?:text|text message|sms)");
// "I need ... the code", with whatever stands between.
const NEED = words("(?:i|we) (?:[\\p{L}]+ ){0,2}(?:need|want|require)|(?:ich|wir) (?:brauche?n?|benötigen?|bräuchten?)|(?:brauche?n?|benötigen?|bräuchten?) (?:ich|wir)|asap");
const ASK_FOR = words(
  `(?:what is|what's|whats|what was|what are|wie lautet|wie ist) ${KNOWN}|what (?:it|the (?:text|message|sms)) (?:says|is)|what does (?:it|the (?:text|message|sms)) say|what is it|was steht (?:da|dort|drin|in der (?:sms|nachricht))|` +
    `(?:i|we) (?:just |only |really |urgently |still )?(?:need|want) ${KNOWN}|(?:brauche?|benötige|bräuchte|brauchen|benötigen|bräuchten) (?:(?:ich|wir|nur|noch|bitte|dringend|ganz|schnell|kurz|jetzt|mal|einmal) ){0,4}${KNOWN}|(?<!you |u |will |'ll )(?:need|want) (?:it|them)|(?:brauche?|benötige|brauchen|benötigen) (?:ich |wir )?(?:ihn|sie|den|die)|(?:die|den) (?:brauche?|benötige|brauchen|benötigen) (?:ich|wir)`,
);

// ---- where the code is
const YOU = "(?:you|u|ya|dir|dich|ihnen|sie|euch)";
const DEVICE = words("(?:on|to|at|in) (?:your|ur) (?:[\\p{L}]+ ){0,2}(?:phone|mobile|cell|cellphone|smartphone|handset|telephone|whatsapp|messages)|(?:auf|an) (?:dein|deine|deinem|ihr|ihre|ihrem|euer|eure|eurem) (?:[\\p{L}]+ ){0,1}(?:handy|telefon|smartphone|mobiltelefon|mobilgerät|whatsapp)(?:nummer)?");
const YOUR_NUMBER = words("(?:your|ur) (?:phone |mobile |cell |telephone |whatsapp )?number|(?:deine?r?|ihre?r?|eure?r?) (?:handy|telefon|mobil|ruf|whatsapp[- ]?)?nummer");
const NUMBER_USED = words("mistake|mistakenly|accident|accidentally|wrong|wrongly|enter(?:ed)?|typed|used|put|gave|given|registered|listed|sent|send|versehen|versehentlich|falsch|irrtümlich|angegeben|eingegeben|eingetippt|eingetragen|verwendet|benutzt|hinterlegt|registriert|vertippt|genommen|erwischt|hinterlassen|verwechselt|geschickt|gesendet|gegangen|geht|ging|landed|delivered");
const SMS = words("sms|text message|text|by text|via text|kurznachricht");
const TEXTED_YOU = words(`(?:text|texts|texted|texting) ${YOU}`);
const SMS_YOU_GOT = words("(?:sms|text message|text),? (?:die|which|that) (?:[\\p{L}\\p{N}-]+ ){0,5}(?:got|get|received|receive|came|bekommen|bekommst|erhalten|erhältst|kriegst|gekriegt|kam|kommt|gekommen|ankommt|angekommen)");
const ARRIVED = words(
  "received?|receives|receiving|got|get|gets|getting|sent|sends|came|come|comes|coming|arrived?|arrives|arriving|went|goes|landed|shows|showed|appears|appeared|popped|" +
    "bekommen|bekommst|bekommt|bekamst|erhalten|erhältst|erhielt(?:st|en)?|kriegst|kriegen|gekriegt|kam|kommt|kommen|gekommen|ankam|ankommt|ankommen|angekommen|eingegangen|eingeht|rausging|rausgegangen|verschickt|versendet|geschickt|gesendet|delivered|gegangen|ging|geht|gelandet|empfangen|zugestellt|zugeschickt",
);
// Someone or something sends the reader a code, or it arrives with the reader.
const SENT_TO_YOU = words(
  `(?:send|sends|sent|sending|forwarded) ${YOU}|(?:schick(?:e|en|t)|send(?:e|en|et)|geschickt|gesendet) (?:(?:wir|ich|das|die|der|portal|app|seite|plattform|system|bank) ){0,3}${YOU}|${YOU} (?:[\\p{L}\\p{N}-]+ ){0,6}(?:geschickt|gesendet|zugeschickt|zugesendet|verschickt)|` +
    `(?:ging|geht|gegangen|kam|kommt) (?:[\\p{L}\\p{N}-]+ ){0,5}(?:an|bei|zu) ${YOU}|(?:an|bei|zu) ${YOU} (?:[\\p{L}\\p{N}-]+ ){0,3}(?:gegangen|gelandet|angekommen|ankommt|ankommen|ankam|eingegangen|geschickt|gesendet|verschickt|versendet)|` +
    `(?:went|came|come|comes|sent|delivered|arrived|arrives|gone) (?:[\\p{L}\\p{N}-]+ ){0,3}to ${YOU}|${YOU}(?:'ll|'ve)? (?:will |should |just |have |are about to |gleich |jetzt |soeben |gerade ){0,2}(?:get|got|receive|received|bekommen|erhalten)|bekommst|erhältst|kriegst|(?:bekommen|erhalten) sie|sie (?:[\\p{L}\\p{N}-]+ ){0,2}(?:bekommen|erhalten)`,
);
const JUST_CAME = words(
  "(?:just|now|recently) (?:received|got|get|sent|came|arrived|went)|(?:about to|should|will|'ll|going to) (?:receive|get|arrive|come)|" +
    "(?:gerade|eben|soeben|gleich|jetzt|vorhin) (?:[\\p{L}\\p{N}-]+ ){0,5}(?:bekommen|bekommst|bekommt|erhalten|erhältst|kriegst|gekriegt|kam|kommt|gekommen|ankam|ankommt|ankommen|angekommen|eingegangen|geschickt|gesendet)",
);
const JUST_SENT = words("(?:soeben|gerade|eben) (?:zugestellt|erhalten|gesendet|empfangen|verschickt|übermittelt|zugesandt)[\\p{L}]{0,2}|(?:newly|just) (?:issued|delivered)");
const DIGITS = words(`${NUMERAL}[- ]digits?|${NUMERAL}[- ]?stellige[nmrs]?|(?:four|six|eight|vier|sechs|acht) ziffern`);

const NEVER = words("never(?! mind)|nie|niemals");
const AROUND = 300;

/**
 * Whether the message asks the reader to pass on a code. "phone": and says that the code came to the reader's own phone.
 * "code": a code of 4 to 8 digits, one that was sent to the reader, or a code that proves who someone is, without that
 * (genuine hotlines do have such a code read out). Null for any other request ("send me the code for the door").
 */
export function codeRequest(raw: string): "phone" | "code" | null {
  const text = plainQuotes(raw);
  const messages = find(text, SMS);
  // "The text comes in, give me the number": in such a message the number is the code.
  const codes = [...find(text, CODE), ...find(text, ASK_SMS), ...(messages.length ? find(text, THE_NUMBER) : [])];
  if (!codes.length) return null;
  const inSentences = sentences(text);
  const inClauses = clauses(text);
  const negations = find(text, NEGATION);
  const toSender = find(text, TO_SENDER);
  // "Never" holds for its whole sentence ("we never ask you to tell us a code"), "not" for its own part of it.
  const never = find(text, NEVER);
  const negated = (s: Span) => inside(negations, partOf(inClauses, s)).length > 0 || inside(never, partOf(inSentences, s)).length > 0;

  const asks: Span[] = [];
  const passBack = find(text, PASS_BACK);
  const handOver = find(text, HAND_OVER);
  const others = find(text, OTHERS);
  const verbs = [...find(text, PASS_ON), ...passBack, ...handOver];
  // "Me", "us" and the like belong to the nearest verb of their sentence: in "enter the code and send us the form" it is
  // not the code that goes to us. "Do not pass the code on to us" names nobody.
  const directed = new Set<Span>();
  const byPlace = [...verbs].sort((a, b) => a.at - b.at);
  for (const m of toSender) {
    if (negated(m)) continue;
    const next = byPlace.findIndex((v) => v.at >= m.at);
    const beside = [byPlace[next < 0 ? byPlace.length - 1 : next - 1], byPlace[next]].filter((v) => v && near(v, m, 120) && partOf(inSentences, v) === partOf(inSentences, m));
    const gap = (v: Span) => (v.at >= m.end ? v.at - m.end : m.at - v.end);
    const least = Math.min(...beside.map(gap));
    beside.filter((v) => gap(v) === least).forEach((v) => directed.add(v));
  }
  for (const verb of verbs) {
    if (negated(verb)) continue; // "do not share this code"
    const sentence = partOf(inSentences, verb);
    const word = text.slice(verb.at, verb.end);
    const wants = passBack.includes(verb) || REPLY.test(word) || directed.has(verb) || (handOver.includes(verb) && !inside(others, sentence).length);
    if (!wants) continue;
    const it = IT.test(text.slice(verb.end, verb.end + 60)) || IT_BEFORE.test(text.slice(Math.max(sentence.at, verb.at - 50), verb.at));
    const object = OBJECT.exec(text.slice(verb.end, verb.end + 100));
    if (!it && object && !find(object[1], CODE).length) continue;
    const here = inside(codes, sentence).some((c) => near(c, verb, 160));
    const before = codes.some((c) => c.end <= verb.at && near(c, verb, 250));
    // "Just forward to me": the code was named before, and nothing else is.
    const bare = !object && (passBack.includes(verb) || handOver.includes(verb)) && !/^(?:let|tell|pass|read|sending|teilen)/i.test(word);
    if (here || ((it || bare) && before)) asks.push(verb);
  }
  for (const ask of [...find(text, ASK_FOR), ...find(text, ASK_SMS)]) {
    if (!negated(ask) && codes.some((c) => near(c, ask, 250) || inside([c], ask).length)) asks.push(ask);
  }
  for (const need of find(text, NEED)) {
    if (!negated(need) && codes.some((c) => c.at >= need.end && near(c, need, 80) && partOf(inSentences, c) === partOf(inSentences, need))) asks.push(need);
  }
  if (!asks.length) return null;
  const close = (spans: Span[]) => spans.some((p) => asks.some((v) => near(p, v, AROUND)));

  const arrived = find(text, ARRIVED).filter((a) => !asks.some((v) => v.at === a.at));
  const together = (a: Span[], b: Span[], list: Span[]) => a.filter((x) => inside(b, partOf(list, x)).some((y) => y.at !== x.at));
  const sent = find(text, SENT_TO_YOU).filter((s) => !asks.some((v) => v.at === s.at));
  const proof = find(text, PROOF_CODE);
  const phone = [
    ...find(text, DEVICE),
    ...together(find(text, YOUR_NUMBER), find(text, NUMBER_USED), inSentences),
    ...together(messages, [...arrived, ...sent], inClauses),
    ...find(text, SMS_YOU_GOT),
    ...find(text, TEXTED_YOU).filter((s) => !asks.some((v) => v.at === s.at)),
  ];
  if (close(phone)) return "phone";
  return close([...proof, ...sent, ...find(text, DIGITS), ...find(text, JUST_CAME), ...find(text, JUST_SENT)]) ? "code" : null;
}
