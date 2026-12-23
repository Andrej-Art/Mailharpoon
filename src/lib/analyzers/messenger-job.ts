// An offer of well-paid work with a messenger as the only contact. German and English.
import { find, near, NEGATION, clauses, inside, partOf, plainQuotes, words, type Span } from "@/lib/text/word-search";

// Work, or the small online tasks such offers name instead of it.
const WORK = words(
  "[\\p{L}-]{0,30}jobs?|job[\\p{L}]{1,20}|income|salary|gig|data entry|agents?|inspectors?|clerks?|trainees?|work from home|working from home|work from your (?:phone|mobile)|home ?office|remote (?:work|position|role)|online work|part[- ]time|side (?:hustle|income)|extra (?:cash|income|money)|vacanc(?:y|ies)|hiring|recruiters?|recruiting|recruitment|employees|applicants|assistants?|staff|" +
    "[\\p{L}]{0,30}(?:verdienst|einkommen)|heimarbeit|[\\p{L}]{0,30}mitarbeiter(?:in|innen)?|teilzeit|nebenbei|nebentätigkeit|nebenberuflich|personalabteilung|personalvermittl(?:er|erin|ung)|recruiterin|stellenangebot|stellen?|stellt|[\\p{L}-]{0,30}arbeit(?:en)?|gehalt|[\\p{L}-]{0,20}lohn|tätigkeit|bewerber[\\p{L}]{0,20}|earn|earning|get paid|make(?= (?:up to |around )?[£$€]?\\d)|verdiene?n?|[\\p{L}]{0,20}assistent(?:in|en)?|" +
    "(?:simple|easy|online|daily|small|\\d{1,3}) tasks?|tasks? (?:a|per) day|(?:per|complet(?:e|ing)|finish|do) (?:[\\p{L}]+ )?tasks?|(?:einfache|kleine|leichte|tägliche|\\d{1,3}) aufgaben|(?:pro|je) aufgabe|aufgaben (?:in|am|zur|erledigen)|aufgabenplattform|testers?|[\\p{L}-]{2,30}bewertungen|bewertungen (?:schreiben|abgeben|verfassen)|(?:products?|hotels?|apps?|videos?|movies?|trailers?|produkte|hotels|filme) (?:reviews?|bewerten|testen|liken)|(?:rate|review|like|test|boost|optimi[sz]e|watch) (?:[\\p{L}]+ ){0,2}(?:products?|hotels?|apps?|videos?|movies?|trailers?|listings|adverts|ads|games)|product boosting|optimi[sz](?:ation|ers?)",
);
const MESSENGER = words("whats ?app|telegram|wa\\.me|t\\.me|(?:via|per|über|on|auf|by) signal|messenger|im chat");
// Small effort for the money: hardly any time, only a phone, no skills.
const LITTLE_TIME = words(`(?:only |just |nur )?(?:\\d{1,3}\\s?(?:-|–|to|bis)\\s?)?(?:\\d{1,3}|an?|one|two|few|a few|eine?|zwei|wenige|ein paar|ein bis zwei) (?:minutes?|minuten|mins?)(?: (?:a|per|pro|am|each|jeden) (?:day|tag)| täglich| daily)?|(?:[1-3]\\s?(?:-|–|to|bis)\\s?)?(?:[1-3]|one|two|an|few|a few|eine|zwei|wenige|ein paar|ein bis zwei) (?:hours?|stunden?) (?:(?:a|per|pro|am|each|jeden) (?:day|tag)|täglich|daily)|(?:[1-9]|10|one|two|three|five|ten|zwei|drei|fünf|zehn) (?:hours?|stunden?) (?:(?:a|per|pro|in der|die) (?:week|woche)|weekly|wöchentlich)`);
const ONLY_PHONE = words("(?:from|on|with|only|just|but) your (?:phone|mobile|smartphone)|(?:nur|am|mit dem|per) (?:handy|smartphone)(?: nötig)?");
const EASY = words("no (?:prior |previous |special )?(?:experience|skills)|without experience|ohne (?:vor)?(?:kenntnisse|erfahrung)|keine (?:vor)?(?:kenntnisse|erfahrung)|from (?:home|anywhere)|at home|from your (?:home|couch|sofa)|no degree|not required|von zu ?hause(?: aus)?|von überall");
// Taking in money or goods for others and passing them on.
const PASS_THROUGH = words("(?:receive|accept|collect|take in|empfang(?:e|en|t)|erhalten|annehmen|entgegennehmen) (?:[\\p{L}]+ ){0,2}(?:transfers?|payments?|money|funds|parcels?|packages?|boxes|shipments?|sendungen|kartons?|pakete?n?|päckchen|überweisungen|zahlungen|geld|gelder|waren)|(?:transfers?|payments?|parcels?|packages?|pakete|überweisungen|zahlungen|geld|briefe|päckchen) (?:[\\p{L}]+ ){0,3}(?:receive|arrive|come|delivered|empfangen|annehmen|entgegennehmen)|reship(?:ping)?");
const COMMISSION = words("commissions?|provision(?:en)?|(?:keep|behalten?|behältst) (?:[\\p{L}]+ ){0,2}\\d{1,2}\\s?(?:%|percent|prozent)|\\d{1,2}\\s?(?:%|percent|prozent) (?:[\\p{L}]+ ){0,2}(?:keep|behalten)");
const PASS_ALONG = words("forward|repack|reship|ship|send (?:them|it) on|pass (?:them|it) on|weiterleiten|weiterschicken|weiterversenden|weitersenden|umpacken|wire|transfer|withdraw|abheben|weitergeben|überweisen|an (?:die|eine) (?:[\\p{L}]+ )?(?:adresse|konto) (?:schicken|senden|überweisen)|leiten (?:sie )?(?:sie|diese|es|das geld) weiter|weiter");
// A usual way to apply next to the messenger.
const CV = words("lebenslauf|bewerbungsunterlagen|bewerbungsmappe|unterlagen|cv|resume|résumé");
const HAND_IN = words("send|submit|apply|with|include|attach|bring|schick(?:e|en|t)?|send(?:e|en|et)?|mit|inklusive|bewerbung(?:en)?|bewerben|einreichen|zusenden|bringen");
const APPLY = words("(?:careers?|application) (?:page|site|website|portal)|karriereseite|karriereportal|bewerbungsportal|in person|persönlich (?:vorbei|im|in|bei)|(?:via|per|by|an) (?:e-?mail|post)|[\\p{L}\\p{N}._-]{1,40}@[\\p{L}\\p{N}.-]{1,60}");

const CUR = "(?:€|\\$|£|euros?|eur|usdt?|dollars?|pounds?|gbp|chf)";
const NUM = "\\d{1,3}(?:[.,]\\d{3})+|\\d{1,6}";
const MONEY = new RegExp(`(?:(?<up>up to|bis zu)\\s+)?(?:${CUR}\\s?)?(?<from>${NUM})(?:[.,]\\d{1,2})?\\+?(?:\\s?(?:-|–|—|bis|to|and|und)\\s?(?:${CUR}\\s?)?(?<to>${NUM}))?\\+?\\s?${CUR}?`, "giu");
const HAS_CUR = new RegExp(CUR, "iu");
const LEAD = "^[\\s,]{0,3}\\+?(?:(?:netto|brutto|gross|net|cash|bar|in cash)\\s+)?";
const EACH = "(?:per|an?|each|every|pro|am|je|jeden|the|im|in der|die|\\/)\\s*";
const PER_DAY = new RegExp(`${LEAD}(?:${EACH}(?:working\\s)?(?:day|tag|arbeitstag)|daily|täglich|tgl)(?![\\p{L}])`, "iu");
const PER_WEEK = new RegExp(`${LEAD}(?:${EACH}(?:week|woche)|weekly|wöchentlich)(?![\\p{L}])`, "iu");
const PER_MONTH = new RegExp(`${LEAD}(?:${EACH}(?:month|monat)|monthly|monatlich)(?![\\p{L}])`, "iu");
const PER_OTHER = new RegExp(`${LEAD}(?:${EACH}(?:hour|year|annum|stunde|std|jahr)|hourly|yearly|annually|stündlich|jährlich)(?![\\p{L}])`, "iu");
const PER_HOUR = new RegExp(`${LEAD}(?:${EACH}(?:hour|stunde|std)|hourly|stündlich)(?![\\p{L}])`, "iu");
const PER_TASK = new RegExp(`${LEAD}(?:per|pro|je|for each|for every|für jede[ns]?)\\s+(?:[\\p{L}]+\\s)?(?:tasks?|reviews?|likes?|videos?|ratings?|clicks?|channels?|songs?|surveys?|downloads?|follows?|comments?|subscriptions?|aufgabe|[\\p{L}-]{0,30}(?:bewertung|rezension)|like|klick|paket|kanal|auftrag|umfrage|abo|kommentar|video)(?![\\p{L}])`, "iu");
const PER_TASK_BEFORE = /(?<![\p{L}])(?:per|pro|je|for each|for every|für jede[ns]?)\s+(?:[\p{L}]+[ -])?(?:tasks?|reviews?|likes?|videos?|ratings?|clicks?|follows?|surveys?|aufgabe|umfrage|bewertung|rezension|like|klick|abo)(?![\p{L}])[^.!?\n\d]{0,30}$/iu;
const DAILY_BEFORE = /(?<![\p{L}])(?:daily|per day|a day|täglich|pro tag|am tag|tageslohn|tagesverdienst|tagesgage|tagessatz)[^.!?\n\d]{0,30}$/iu;
const WEEKLY_BEFORE = /(?<![\p{L}])(?:weekly|per week|a week|wöchentlich|pro woche|wochenlohn|wochenverdienst)[^.!?\n\d]{0,30}$/iu;
const amount = (s: string | undefined) => Number((s ?? "0").replace(/[.,]/g, ""));

// What counts as high pay, and what counts when hardly any effort or skill is asked for.
const HIGH = { day: 150, week: 800 };
const HIGH_FOR_LITTLE = { hour: 50, day: 50, week: 300, month: 1500 };
const TOGETHER = 600;

/**
 * Whether the message offers work or small online tasks, names pay that is high for the effort, and names a messenger
 * without a usual way to apply. A monthly wage counts only when hardly any time or only a phone is asked for: an ordinary
 * part-time job with a WhatsApp number for questions is none.
 */
export function messengerJob(raw: string): boolean {
  const text = plainQuotes(raw);
  const messengers = find(text, MESSENGER);
  if (!messengers.length) return false;
  const littleTime = find(text, LITTLE_TIME);
  const along = find(text, PASS_ALONG);
  const through = find(text, PASS_THROUGH).filter((t) => /^reship/i.test(text.slice(t.at, t.end)) || along.some((a) => near(a, t, 120)));
  const work = [...find(text, WORK), ...littleTime, ...through];
  const inClauses = clauses(text);
  const negations = find(text, NEGATION);
  const negated = (s: Span) => inside(negations, partOf(inClauses, s)).length > 0;
  const handIn = find(text, HAND_IN);
  if (find(text, APPLY).some((a) => !negated(a)) || find(text, CV).some((c) => handIn.some((h) => near(h, c, 40)))) return false;

  const fits = (pay: Span) => work.some((w) => near(w, pay, TOGETHER)) && messengers.some((m) => near(m, pay, TOGETHER));
  const quick = littleTime.length > 0 || find(text, ONLY_PHONE).length > 0;
  const easy = quick || find(text, EASY).length > 0;
  for (const m of text.matchAll(MONEY)) {
    if (!HAS_CUR.test(m[0])) continue;
    const pay = { at: m.index, end: m.index + m[0].length };
    const after = text.slice(pay.end, pay.end + 40);
    const before = text.slice(Math.max(0, pay.at - 50), pay.at);
    const most = Math.max(amount(m.groups?.from), amount(m.groups?.to));
    if (PER_TASK.test(after) || PER_TASK_BEFORE.test(before)) {
      if (messengers.some((x) => near(x, pay, TOGETHER))) return true; // paid by the like or rating: that is the work
      continue;
    }
    if (through.length && fits(pay)) return true;
    const enough = PER_OTHER.test(after)
      ? PER_HOUR.test(after) && quick && most >= HIGH_FOR_LITTLE.hour
      : PER_MONTH.test(after)
      ? quick && most >= HIGH_FOR_LITTLE.month
      : PER_WEEK.test(after) || (WEEKLY_BEFORE.test(before) && !PER_DAY.test(after))
        ? most >= (easy ? HIGH_FOR_LITTLE.week : HIGH.week)
        : (PER_DAY.test(after) || DAILY_BEFORE.test(before) || m.groups?.up) && most >= (easy ? HIGH_FOR_LITTLE.day : HIGH.day);
    if (enough && fits(pay)) return true;
  }
  // Paid by commission: for little effort, or for passing on money or goods.
  return find(text, COMMISSION).some((c) => fits(c) && (through.length > 0 || easy)) || (through.length > 0 && easy && through.some(fits));
}
