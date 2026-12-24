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
/** Those that count as a part of a word as well ("Paketzustellung"). */
const LONG_SERVICE = SERVICE_WORDS.filter((w) => w.length >= 5);
const isService = (word: string) => SERVICE.has(word) || LONG_SERVICE.some((w) => word.includes(w));

/** What stands behind the name of a company in one word: "Paket", "Paketshop", "Versand24". */
const startsWithService = (rest: string) => SERVICE.has(rest) || LONG_SERVICE.some((w) => rest.startsWith(w));

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };
const words = (s: string): string[] => (s.normalize("NFC").toLowerCase().replace(/[äöüß]/g, (c) => UMLAUTS[c]).match(/[\p{L}\p{N}]+/gu) ?? []);
const TITLES = new Set(["dipl", "dr", "prof", "mag", "di", "fh", "med"]);
/** Numbers and titles are no names. */
const isName = (word: string) => /\p{L}/u.test(word) && !isService(word) && !TITLES.has(word);

/** "Ing." as a title, also in "Dipl.-Ing."; "ing.com" is an address. */
const TITLE = /(?<![\p{L}\p{N}])ing\.(?!(?:com|de|at|net|info)(?![\p{L}\p{N}]))/giu;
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

/** Short names begin many other words ("MetaFit", "Visateam"), and "orange" is a word itself. */
const LONG_NAME = 6;
const TEAM_OR_INFO = /^(?:team|info)/;
const distinct = (brand: string) => brand.length >= LONG_NAME && brand !== "orange";

/** The companies with a service word attached ("HermesPaket", "dhlkundenservice24"), or "my" in front. `loose`: "Visateam" as well. */
function attached(all: string[], loose = false): Set<string> {
  const found = new Set<string>();
  for (const word of all) {
    const mine = MINE.test(word);
    for (const w of mine ? [word, word.replace(MINE, "")] : [word]) {
      for (const [name, brand] of BY_NAME) {
        // "Meining" is a surname.
        if (w.startsWith(name) && ((startsWithService(w.slice(name.length)) && (loose || distinct(brand) || !TEAM_OR_INFO.test(w.slice(name.length)))) || (w !== word && w === name && brand !== "ing"))) found.add(brand);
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
  const sure = attached([...all, ...all.map(skeleton)], true);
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

export interface NamedCompanies {
  /** Names of companies as they stand there, without the title "Ing.". */
  written: string[];
  /** Companies the name claims to be, in any spelling. */
  sure: string[];
  /** One of ALSO_NAMES next to other words, none of which a company would add. */
  maybe: string[];
  /** Those of `sure` with nothing else in the name, or with a word that a company adds. */
  only: string[];
  /** The sender may pose as a company, so what the text says about one is not a private remark. */
  poses: boolean;
}

/** "LedgerLive", "Norton360": a new word begins behind the company. */
const continued = (word: string, brand: string) =>
  brand.length >= LONG_NAME && word.toLowerCase().startsWith(brand) && (/^\d/.test(word.slice(brand.length)) || (/^\p{Lu}/u.test(word.slice(brand.length)) && /\p{Ll}/u.test(word[brand.length - 1])));

/** Companies in the name that a sender gives. */
export function companiesInName(name: string): NamedCompanies {
  // A title belongs to a person as soon as a name stands next to it.
  const untitled = name.normalize("NFC").replace(TITLE, " ");
  const text = untitled !== name && words(untitled.slice(0, 200)).some(isName) ? untitled : name.normalize("NFC");
  const written = brandsIn(text);

  const raw = text.slice(0, 200).match(/[\p{L}\p{N}]+/gu) ?? [];
  const all = raw.map((w) => words(w).join(""));
  // A capital "I" looks like an "l" ("PayPaI"), which is lost in small letters.
  const withL = raw.map((w) => words(w.replace(/I/g, "l")).join(""));
  const found = new Map([...spelled(withL), ...spelled(all)]);
  const capitals = raw.some((w) => w.startsWith("ING") && (w === "ING" || startsWithService(w.slice(3).toLowerCase())));
  const joined = new Map<string, number>();
  raw.forEach((w, i) => {
    for (const brand of attached([all[i], skeleton(all[i]), withL[i]])) if (brand !== "ing" || capitals) joined.set(brand, i);
    for (const brand of ALSO_NAMES) if (brand !== "ing" && continued(w, brand)) joined.set(brand, i);
  });

  const result: NamedCompanies = { written, sure: [], maybe: [], only: [], poses: attached(all, true).size > 0 };
  for (const brand of new Set([...written, ...found.keys(), ...joined.keys()])) {
    const [from, to] = joined.has(brand) ? [joined.get(brand)!, joined.get(brand)!] : (found.get(brand) ?? [-1, -1]);
    const others = all.filter((w, i) => (i < from || i > to) && w !== brand);
    const address = from >= 0 && new RegExp(`(?<![\\p{L}\\p{N}])${brand}\\.(?:com|de|at|net|info)(?![\\p{L}\\p{N}])`, "iu").test(text);
    const mine = from > 0 && all[from - 1].replace(MINE, "") === "";
    const alone = !others.some(isName);
    // Only ALSO_NAMES as a word of their own may be something else. A part of another word ("Orangerie") counts as before.
    const clear = !ALSO_NAMES.has(brand) || !found.has(brand) || joined.has(brand) || address || mine || alone || others.some(isService) || (brand === "ing" && capitals);
    (clear ? result.sure : result.maybe).push(brand);

    if (clear) result.poses = true;
    if (from < 0) continue;
    // Other companies in the name are no name of a person, unless people are called like that.
    const names = others.filter((w) => isName(w) && !(address && /^(?:com|net|at)$/.test(w)) && (ALSO_NAMES.has(w) || !spells(w)));
    const service = others.some((w) => isService(w) && !/^steuer./.test(w)) || attached([all[from], skeleton(all[from]), withL[from]]).has(brand);
    if (!names.length || ((service || mine) && (brand !== "ing" || capitals))) result.only.push(brand);
  }
  return result;
}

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
