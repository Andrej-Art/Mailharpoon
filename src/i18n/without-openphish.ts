// The texts when the OpenPhish feed is switched off (OPENPHISH_ENABLED, src/lib/feeds.ts): the
// feed is not named as a running source, and the number of lists matches. Untouched: the reason
// text of an OpenPhish hit (cannot occur then) and the home line with the feed count (not shown then).
import type { Dict } from "./en";

const swap = (text: string, from: string, to: string): string => {
  // A changed text must not slip through unnoticed: the test fails instead.
  if (!text.includes(from)) throw new Error(`without-openphish: "${from}" not found`);
  return text.replace(from, to);
};

const notOpenPhish = <T,>(list: readonly T[]): T[] => list.filter((x) => x !== "OpenPhish");

export function withoutOpenPhish(d: Dict, locale: "de" | "en"): Dict {
  const de = locale === "de";
  const intel = d.methodology.layers.intel;
  return {
    ...d,
    layers: { ...d.layers, demo: { ...d.layers.demo, intel: { ...d.layers.demo.intel, lists: notOpenPhish(d.layers.demo.intel.lists) } } },
    news: {
      ...d.news,
      trendLead: de
        ? swap(d.news.trendLead, "die OpenPhish und URLhaus gerade melden", "die URLhaus gerade meldet")
        : swap(d.news.trendLead, "currently reported by OpenPhish and URLhaus", "currently reported by URLhaus"),
    },
    methodology: {
      ...d.methodology,
      layers: {
        ...d.methodology.layers,
        intel: {
          ...intel,
          text: de ? swap(intel.text, "vier unabhängige", "drei unabhängige") : swap(intel.text, "four independent", "three independent"),
          tech: notOpenPhish(intel.tech),
          readout: intel.readout.map(([k, v]) => [k, v === "OpenPhish" ? "URLhaus" : v]) as typeof intel.readout,
        },
      },
    },
  } as Dict;
}
