import { de } from "./de";
import { aiEnabled } from "@/lib/ai/enabled";
import { openPhishEnabled } from "@/lib/feeds";
import { en, type Dict } from "./en";
import { withoutAi } from "./without-ai";
import { withoutOpenPhish } from "./without-openphish";

export const locales = ["en", "de"] as const;
export type Locale = (typeof locales)[number];
export const isLocale = (v: string): v is Locale => (locales as readonly string[]).includes(v);

const dicts: Record<Locale, Dict> = { en, de };
const trimmed = new Map<string, Dict>();
/** Whether an AI provider is set for pages or for messages. */
const aiOn = () => aiEnabled("page") || aiEnabled("message");
/**
 * The texts of a language. They do not name a switched-off part as running: the OpenPhish feed
 * (OPENPHISH_ENABLED) or the AI layer (no provider for pages and messages).
 */
export function getDict(l: Locale): Dict {
  const openPhish = openPhishEnabled();
  const ai = aiOn();
  if (openPhish && ai) return dicts[l];
  const key = `${l}:${openPhish}:${ai}`;
  let d = trimmed.get(key);
  if (!d) {
    d = dicts[l];
    if (!openPhish) d = withoutOpenPhish(d, l);
    if (!ai) d = withoutAi(d, l);
    trimmed.set(key, d);
  }
  return d;
}

/** Fill {placeholders} in a template. */
export function fill(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : ""));
}
export type { Dict };
