// The texts when no AI provider is set for pages or messages (AI_PAGE, AI_MESSAGE, see
// src/lib/ai/providers.ts): the AI layer is not presented as running. The home page leaves it out
// of its list of checks and its example scan, sentences that count it as working on top drop it,
// and the methodology page keeps its description with a note that it is switched off.
// Untouched: texts that only appear with an AI result (report labels, signal reasons) and
// measurements that name the AI as switched off or report a past run with it.
import type { Dict } from "./en";

type Swap = [from: string, to: string];

const SWAPS: Record<"de" | "en", Swap[]> = {
  de: [
    [" Vor einer KI-Analyse werden Telefonnummern, E-Mail-Adressen, IBANs und Kartennummern automatisch entfernt.", ""],
    ["Im Alltag arbeiten beide zusätzlich mit und machen den Schutz noch stärker.", "Im Alltag arbeiten die Warnlisten zusätzlich mit und machen den Schutz noch stärker."],
    ["Im echten Einsatz arbeiten beide zusätzlich mit.", "Im echten Einsatz arbeiten die Sperrlisten zusätzlich mit."],
    ["aus den Regeln, der Absenderprüfung, den Links oder der KI.", "aus den Regeln, der Absenderprüfung oder den Links."],
    ["der Markenabgleich, die Warnlisten und die KI.", "der Markenabgleich und die Warnlisten."],
    ["Anweisungen, die in einer Seite versteckt sind, laufen deshalb ins Leere.", "Anweisungen, die in einer Seite versteckt sind, laufen deshalb ins Leere. Im gehosteten Dienst ist die KI-Zweitmeinung derzeit ausgeschaltet."],
  ],
  en: [
    [" Before any AI analysis, phone numbers, email addresses, IBANs and card numbers are removed automatically.", ""],
    ["In everyday use, both work on top and make the protection even stronger.", "In everyday use, the warning lists work on top and make the protection even stronger."],
    ["In real use, both work on top.", "In real use, the blocklists work on top."],
    ["from the rules, the sender check, the links or the AI.", "from the rules, the sender check or the links."],
    ["the brand check, the blocklists and the AI decide.", "the brand check and the blocklists decide."],
    ["Instructions hidden in a page therefore go nowhere.", "Instructions hidden in a page therefore go nowhere. The AI second opinion is currently switched off in the hosted service."],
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
  const out = swapAll(d, swaps, used);
  used.forEach((n, i) => {
    if (n !== 1) throw new Error(`without-ai: "${swaps[i][0]}" found ${n} times`);
  });
  const ai = locale === "de" ? "KI" : "AI";
  const { ai: _item, ...items } = out.layers.items;
  const { ai: _demo, ...demo } = out.layers.demo;
  void _item;
  void _demo;
  return {
    ...out,
    how: { ...out.how, demo: { ...out.how.demo, layers: out.how.demo.layers.filter((l) => l !== ai) } },
    layers: { ...out.layers, items: items, demo: demo },
  } as Dict;
}
