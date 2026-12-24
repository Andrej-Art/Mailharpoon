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
  "alert", "notification", "verification", "billing",
];
const SERVICE = new Set(SERVICE_WORDS);
const LONG_SERVICE = SERVICE_WORDS.filter((w) => w.length >= 5);
const isService = (word: string) => SERVICE.has(word) || LONG_SERVICE.some((w) => word.includes(w));

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };
const words = (s: string): string[] => (s.normalize("NFC").toLowerCase().replace(/[äöüß]/g, (c) => UMLAUTS[c]).match(/[\p{L}\p{N}]+/gu) ?? []);
/** Numbers are no names. */
const isName = (word: string) => /\p{L}/u.test(word) && !isService(word);

/** "Ing." and "Att." as abbreviations: with a dot, or as part of "Dipl.-Ing". */
const TITLE = /(?<![\p{L}\p{N}])(?:(?:dipl|dr)\.?[\s-]*ing(?![\p{L}\p{N}])\.?|(?:ing|att)\.)/giu;
/** Words that only begin like a company: the river and the message. */
const OTHER_WORDS = /(?<![\p{L}\p{N}])(?:amazonas|telegramm)(?![\p{L}\p{N}])/giu;

/** The company that a word, or several words in a row, spell ("Pay Pal", "pаypal" with a Cyrillic letter), also with lookalike characters. */
function spelled(all: string[]): Map<string, [from: number, to: number]> {
  const found = new Map<string, [number, number]>();
  for (let from = 0; from < all.length; from++) {
    let joined = "";
    for (let to = from; to < all.length && joined.length <= LONGEST; to++) {
      joined += all[to];
      const brand = BY_NAME.get(joined) ?? BY_NAME.get(skeleton(joined));
      // Several words make a short company by accident.
      if (brand && !found.has(brand) && (to === from || brand.length >= 5)) found.set(brand, [from, to]);
    }
  }
  return found;
}

/**
 * `sure`: companies the text claims to be. `maybe`: names that may as well be a person's or a word, since other words stand
 * next to them and nothing a company would add.
 */
function companies(raw: string, all: string[], alone: boolean): Companies {
  const sure = new Set<string>();
  const maybe = new Set<string>();
  const found = spelled(all);
  // With a service word attached ("HermesPaket"), also those that are too short to be found inside a word otherwise.
  const joined = [...ALSO_NAMES].filter((brand) => all.some((w) => w.startsWith(brand) && SERVICE.has(w.slice(brand.length))));
  for (const brand of new Set([...brandsIn(raw), ...found.keys(), ...joined])) {
    if (!ALSO_NAMES.has(brand) || joined.includes(brand)) sure.add(brand);
    // Only a part of another word ("Hotel Orangerie") is not the company.
    else if (found.has(brand)) {
      const [from, to] = found.get(brand)!;
      const others = all.filter((w, i) => (i < from || i > to) && w !== brand);
      (others.some(isService) || (alone && !others.some(isName)) ? sure : maybe).add(brand);
    }
  }
  return { sure: [...sure], maybe: [...maybe].filter((x) => !sure.has(x)) };
}

/** Companies in the name that a sender gives. */
export function companiesInName(name: string): Companies {
  let text = name.normalize("NFC").slice(0, 200).replace(OTHER_WORDS, " ");
  // A title belongs to a person as soon as a name stands next to it.
  const untitled = text.replace(TITLE, " ");
  if (words(untitled).some(isName)) text = untitled;
  const { sure, maybe } = companies(text, words(text), true);
  // The title is not written in capitals, and "wise.com" is an address.
  const meant = (brand: string) => (brand === "ing" && /(?<![\p{L}\p{N}])ING(?![\p{L}\p{N}])/u.test(text)) || new RegExp(`(?<![\\p{L}\\p{N}])${brand}\\.[a-z]{2,}`, "iu").test(text);
  return { sure: [...sure, ...maybe.filter(meant)], maybe: maybe.filter((x) => !meant(x)) };
}

/** Companies in the part of an address before the "@". "chase.miller" is a person; only a service word makes such a name a company. */
export function companiesInMailbox(address: string): Companies {
  const text = address.split("@")[0].slice(0, 200).replace(OTHER_WORDS, " ");
  // Digits part words, or stand for letters ("paypa1").
  const parts = [/[._+-]+/, /[._+\d-]+/].map((x) => companies(text, text.split(x).flatMap(words), false));
  const sure = [...new Set(parts.flatMap((x) => x.sure))];
  return { sure, maybe: [...new Set(parts.flatMap((x) => x.maybe))].filter((x) => !sure.includes(x)) };
}
