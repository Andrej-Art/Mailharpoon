import { de } from "./de";
import { aiEnabled } from "@/lib/ai/enabled";
import { en, type Dict } from "./en";
import { withoutAi, withoutMessageAi } from "./without-ai";

export const locales = ["en", "de"] as const;
export type Locale = (typeof locales)[number];
export const isLocale = (v: string): v is Locale => (locales as readonly string[]).includes(v);

const dicts: Record<Locale, Dict> = { en, de };
const trimmed = new Map<string, Dict>();
/**
 * The texts of a language. They do not name a switched-off part as running: the AI layer (no
 * provider for pages and messages), or the AI check of messages (a provider for pages only).
 */
export function getDict(l: Locale): Dict {
  if (aiEnabled("message")) return dicts[l];
  const pages = aiEnabled("page");
  const key = `${l}:${pages}`;
  let d = trimmed.get(key);
  if (!d) {
    d = pages ? withoutMessageAi(dicts[l], l) : withoutAi(dicts[l], l);
    trimmed.set(key, d);
  }
  return d;
}

/** Fill {placeholders} in a template. */
export function fill(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : ""));
}
export type { Dict };
