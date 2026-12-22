// The texts when no AI provider is set for pages or messages (AI_PAGE, AI_MESSAGE, see
// src/lib/ai/providers.ts): the AI layer, and the visual brand check that builds on it, are not
// presented as running. The home page leaves both out of its list of checks and its example scan
// and counts six checks, sentences that count the AI as working on top drop it, and the
// methodology page keeps both descriptions with a note that they are switched off.
// Untouched: texts that only appear with an AI result (report labels, signal reasons) and
// measurements that name the AI as switched off or report a past run with it.
import type { Dict } from "./en";

type Swap = [from: string, to: string];

/** The note about the message check names the AI check only while an AI provider is set for messages. */
const MESSAGE_AI: Record<"de" | "en", string> = { de: ", dazu kommt eine KI-Prüfung", en: ", plus an AI check" };
export const withoutMessageAi = (d: Dict, locale: "de" | "en"): Dict => ({ ...d, messageNote: d.messageNote.replace(MESSAGE_AI[locale], "") });

const SWAPS: Record<"de" | "en", Swap[]> = {
  de: [
    [" Vor einer KI-Analyse werden Telefonnummern, E-Mail-Adressen, IBANs und Kartennummern automatisch entfernt.", ""],
    ["untersucht sie unter acht Gesichtspunkten.", "untersucht sie unter sechs Gesichtspunkten."],
    ["sieht sich Mailharpoon jeden Link von acht Seiten an.", "sieht sich Mailharpoon jeden Link von sechs Seiten an."],
    ["Im Alltag arbeiten beide zusätzlich mit und machen den Schutz noch stärker.", "Im Alltag ergänzen die Warnlisten die Prüfung."],
    ["Sperrlisten und KI waren dabei abgeschaltet. Im echten Einsatz arbeiten beide zusätzlich mit.", "Warnlisten und KI waren dabei abgeschaltet. Im echten Einsatz ergänzen die Warnlisten die Prüfung."],
    ["der Markenabgleich, die Warnlisten und die KI.", "der Markenabgleich und die Warnlisten."],
    ["So kann sich keine Seite selbst für echt erklären.", "So kann sich keine Seite selbst für echt erklären. In dieser Installation ist der visuelle Markenabgleich derzeit ausgeschaltet, denn er baut auf der KI-Zweitmeinung auf."],
    ["Anweisungen, die in einer Seite versteckt sind, laufen deshalb ins Leere.", "Anweisungen, die in einer Seite versteckt sind, laufen deshalb ins Leere. In dieser Installation ist die KI-Zweitmeinung derzeit ausgeschaltet."],
  ],
  en: [
    [" Before any AI analysis, phone numbers, email addresses, IBANs and card numbers are removed automatically.", ""],
    ["examines it from eight different angles.", "examines it from six different angles."],
    ["looks at every link from eight angles.", "looks at every link from six angles."],
    ["In everyday use, both work on top and make the protection even stronger.", "In everyday use, the warning lists add to the check."],
    ["Blocklists and AI were switched off for it. In real use, both work on top.", "Warning lists and AI were switched off for it. In real use, the warning lists add to the check."],
    ["the brand check, the blocklists and the AI decide.", "the brand check and the warning lists decide."],
    ["That way no page can declare itself genuine.", "That way no page can declare itself genuine. In this installation the visual brand check is currently switched off, as it builds on the AI second opinion."],
    ["Instructions hidden in a page therefore go nowhere.", "Instructions hidden in a page therefore go nowhere. In this installation the AI second opinion is currently switched off."],
  ],
};

/**
 * Applies the swaps across all texts and counts how often each one matched. Parts without a
 * change keep their identity, so the rest of the texts stay the very same objects.
 */
function swapAll<T>(value: T, swaps: Swap[], used: number[]): T {
  if (typeof value === "string") {
    let s: string = value;
    swaps.forEach(([from, to], i) => {
      if (!s.includes(from)) return;
      used[i] += s.split(from).length - 1;
      s = s.split(from).join(to);
    });
    return s as T;
  }
  if (Array.isArray(value)) {
    const out = value.map((v) => swapAll(v, swaps, used));
    return (out.every((v, i) => v === value[i]) ? value : out) as T;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value);
    const out = entries.map(([k, v]) => [k, swapAll(v, swaps, used)] as const);
    return (out.every(([, v], i) => v === entries[i][1]) ? value : Object.fromEntries(out)) as T;
  }
  return value;
}

/** Every swap must match exactly once; one that no longer matches throws, so the test fails. */
export function withoutAi(d: Dict, locale: "de" | "en"): Dict {
  const swaps = SWAPS[locale];
  const used = swaps.map(() => 0);
  const out = swapAll(withoutMessageAi(d, locale), swaps, used);
  used.forEach((n, i) => {
    if (n !== 1) throw new Error(`without-ai: "${swaps[i][0]}" found ${n} times`);
  });
  // The visual brand check builds on the AI's answer (src/lib/scan.ts), so it is off as well.
  const off = locale === "de" ? ["Optik", "KI"] : ["Visuals", "AI"];
  const { ai: _item, visual: _visualItem, ...items } = out.layers.items;
  const { ai: _demo, visual: _visualDemo, ...demo } = out.layers.demo;
  void [_item, _visualItem, _demo, _visualDemo];
  return {
    ...out,
    how: { ...out.how, demo: { ...out.how.demo, layers: out.how.demo.layers.filter((l) => !off.includes(l)) } },
    layers: { ...out.layers, items, demo },
  } as Dict;
}
