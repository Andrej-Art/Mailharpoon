// Companies in the name and the address of a sender with a free mailbox. Some company names are also names of people, titles or words:
// "Hermes Weber", "Ing. Karl Huber", "Visa consulting".
import { BRAND_NAMES, brandsIn, skeleton } from "@/lib/analyzers/brand";

export interface Companies {
  sure: string[];
  maybe: string[];
}

const BY_NAME = new Map(BRAND_NAMES.map((brand) => [brand.replace(/-/g, ""), brand]));
const LONGEST = Math.max(...[...BY_NAME.keys()].map((x) => x.length));

/** Decided one by one; other companies with such names count like any company. */
const ALSO_NAMES = new Set(["hermes", "chase", "santander", "norton", "ledger", "wise", "nike", "meta", "elster", "ing", "orange", "visa"]);

/** What a company adds to its name, and a private person does not. */
const SERVICE_WORDS = [
  "kundenservice", "service", "support", "hilfe", "help", "sicherheit", "security", "team", "bank", "konto", "account", "paket", "parcel", "package",
  "paketdienst", "versand", "shipping", "pay", "id", "card", "online", "info", "news", "gmbh", "ag", "se", "inc", "ltd", "llc", "corp", "deutschland",
  "germany", "de", "rechnung", "invoice", "zahlung", "payment", "rueckerstattung", "erstattung", "refund", "lieferung", "delivery", "zustellung",
  "sendung", "shipment", "kundencenter", "customer", "warnung", "warning", "bestaetigung", "confirmation", "finanzamt", "steuer", "tax", "zoll", "customs",
  "alert", "notification", "verification", "billing", "consumer", "portal", "wallet", "formular", "steuerbescheid", "bescheid",
];
const SERVICE = new Set(SERVICE_WORDS);
/** Those that count as a part of a word as well ("Paketzustellung"). Not "steuer": tax consultants have it in their name. */
const LONG_SERVICE = SERVICE_WORDS.filter((w) => w.length >= 5 && w !== "steuer");
const isService = (word: string) => SERVICE.has(word) || LONG_SERVICE.some((w) => word.includes(w));

/** What stands behind the name of a company in one word: "Paket", "Paketshop", "Versand24". */
const startsWithService = (rest: string) => SERVICE.has(rest) || LONG_SERVICE.some((w) => rest.startsWith(w));

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };
const words = (s: string): string[] => (s.normalize("NFC").toLowerCase().replace(/[äöüß]/g, (c) => UMLAUTS[c]).match(/[\p{L}\p{N}]+/gu) ?? []);
/** Numbers are no names. */
const isName = (word: string) => /\p{L}/u.test(word) && !isService(word);

/** "Ing." and "Att." as abbreviations: with a dot, or as part of "Dipl.-Ing". */
const TITLE = /(?<![\p{L}\p{N}])(?:(?:dipl|dr)\.?[\s-]*ing(?![\p{L}\p{N}])\.?|(?:ing|att)\.(?!(?:com|de|at|net|info)(?![\p{L}\p{N}])))/giu;
/** Another title or an initial may stand between a title and the name: "Dr. med. K. Norton". */
const TITLED = /(?<![\p{L}\p{N}])(?:dr|prof|mag|dipl|ing|di|med)(?![\p{L}\p{N}])[.\s-]*(?:(?:dr|prof|mag|dipl|ing|di|med|\p{L})(?![\p{L}\p{N}])[.\s-]*)*$/iu;
/** Surnames and buildings ("Hermesmann", "Orangerie"). */
const HARMLESS_ENDING = /^(?:manns?|rie)$/;
/** Words that only begin like a company: the river and the message. */
const OTHER_WORDS = /(?<![\p{L}\p{N}])(?:amazonas|telegramm)(?![\p{L}\p{N}])/giu;

/** "my" before the name of a company ("MyHermes", "Mein DHL"). */
const MINE = /^(?:meine|mein|my)/;

/** Which company a word spells, also with lookalike characters. */
const spells = (word: string) => BY_NAME.get(word) ?? BY_NAME.get(skeleton(word));

/** The companies that a word, or several words in a row, spell ("Pay Pal", "D.H.L.", "pаypal" with a Cyrillic letter), with their place. */
function spelled(all: string[]): Map<string, [from: number, to: number]> {
  const found = new Map<string, [number, number]>();
  for (let from = 0; from < all.length; from++) {
    let joined = "";
    let letters = true;
    for (let to = from; to < all.length && joined.length <= LONGEST; to++) {
      joined += all[to];
      letters &&= all[to].length === 1;
      const brand = spells(joined);
      // Several words make a short company by accident, single letters do not.
      if (brand && !found.has(brand) && (to === from || letters || brand.length >= 5)) found.set(brand, [from, to]);
    }
  }
  return found;
}

/** The companies with a service word attached ("HermesPaket", "dhlkundenservice24"), or "my" in front. */
function attached(all: string[]): Set<string> {
  const found = new Set<string>();
  for (const word of all) {
    const mine = MINE.test(word);
    for (const w of mine ? [word, word.replace(MINE, "")] : [word]) {
      for (const [name, brand] of BY_NAME) {
        // "Meining" is a surname.
        if (w.startsWith(name) && (startsWithService(w.slice(name.length)) || (w !== word && w === name && brand !== "ing"))) found.add(brand);
      }
    }
  }
  return found;
}

/**
 * `sure`: companies the text claims to be. `maybe`: names that may as well be a person's or a word, since other words stand
 * next to them and nothing a company would add.
 */
function companies(raw: string, all: string[], alone: boolean): Companies {
  const sure = attached([...all, ...all.map(skeleton)]);
  const maybe = new Set<string>();
  const found = spelled(all);
  for (const brand of new Set([...brandsIn(raw), ...found.keys()])) {
    if (!ALSO_NAMES.has(brand)) sure.add(brand);
    // Only a part of another word ("Hotel Orangerie") is not the company.
    else if (found.has(brand)) {
      const [from, to] = found.get(brand)!;
      const others = all.filter((w, i) => (i < from || i > to) && w !== brand);
      const mine = from > 0 && all[from - 1].replace(MINE, "") === "";
      (mine || others.some(isService) || (alone && !others.some(isName)) ? sure : maybe).add(brand);
    }
  }
  return { sure: [...sure], maybe: [...maybe].filter((x) => !sure.has(x)) };
}

/** How one of ALSO_NAMES is written in the name: what the letters, a title or the rest of the word say about it. */
function written(name: string, brand: string): "sure" | "maybe" | null {
  let result: "maybe" | null = null;
  for (const m of name.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${brand}([\\p{L}\\p{N}]*)`, "giu"))) {
    const spelling = m[0].slice(0, brand.length);
    const rest = m[1];
    if (/^\d/.test(rest)) return "sure"; // "Norton360"
    if (brand === "ing") {
      if (rest && !startsWithService(rest.toLowerCase())) continue; // "Ingrid"
      // The title is not written in capitals.
      if (spelling === "ING") return "sure";
      result = "maybe";
    } else if (/^\p{Lu}/u.test(rest) && /\p{Ll}$/u.test(spelling)) return "sure"; // "LedgerLive"
    else if (!rest && TITLED.test(name.slice(0, m.index))) result = "maybe";
    else if (rest && brand.length >= 6 && !HARMLESS_ENDING.test(rest.toLowerCase())) result ??= "maybe";
  }
  return result;
}

/** Companies in the name that a sender gives. */
export function companiesInName(name: string): Companies {
  const whole = name.normalize("NFC").slice(0, 200).replace(OTHER_WORDS, " ");
  // A title belongs to a person as soon as a name stands next to it.
  const untitled = whole.replace(TITLE, " ");
  const text = words(untitled).some(isName) ? untitled : whole;
  const all = words(text);
  const found = companies(text, all, true);
  // A capital "I" looks like an "l" ("PayPaI"), which is lost in small letters.
  const capitalI = companies("", words(text.replace(/I/g, "l")), true).sure;
  const sure = new Set([...found.sure, ...capitalI]);
  const maybe = new Set(found.maybe);
  for (const brand of ALSO_NAMES) {
    // "wise.com" is an address.
    const address = new RegExp(`(?<![\\p{L}\\p{N}])${brand}\\.(?:com|de|at|net|info)(?![\\p{L}\\p{N}])`, "iu").test(text);
    const how = address ? "sure" : written(brand === "ing" ? text : whole, brand);
    if (how === "sure") sure.add(brand);
    if (how !== "maybe") continue;
    // "Ing Kundenservice" without the name of a person is the bank; attached, only "ING" is.
    const alone = brand === "ing" && all.includes(brand) && !all.some((w) => w !== brand && isName(w));
    if (!alone && !spelledOut(whole, brand)) sure.delete(brand);
    if (!sure.has(brand)) maybe.add(brand);
  }
  return { sure: [...sure], maybe: [...maybe].filter((x) => !sure.has(x)) };
}

/** Whether the company also stands in the name with a service word attached ("Dr. Weber HermesPaket"). */
const spelledOut = (name: string, brand: string) => brand !== "ing" && attached(words(name)).has(brand);

/** Companies in the part of an address before the "@". "chase.miller" is a person; only a service word makes such a name a company. */
export function companiesInMailbox(address: string): Companies {
  const text = address.split("@")[0].slice(0, 200).replace(OTHER_WORDS, " ");
  // Digits part words, or stand for letters ("paypa1").
  const parts = [/[._+-]+/, /[._+\d-]+/].map((x) => companies(text, text.split(x).flatMap(words), false));
  // Addresses are kept in small letters, where a capital "I" for an "l" is an "i" ("netfiix").
  const sameL = (x: string) => x.replace(/[i1]/g, "l");
  const capitalI = BRAND_NAMES.filter((b) => b.length >= 5 && !ALSO_NAMES.has(b) && text.split(/[._+\d-]+/).some((w) => sameL(w) === sameL(b)));
  const sure = [...new Set([...parts.flatMap((x) => x.sure), ...capitalI])];
  return { sure, maybe: [...new Set(parts.flatMap((x) => x.maybe))].filter((x) => !sure.includes(x)) };
}
