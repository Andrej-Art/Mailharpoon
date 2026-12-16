import { de } from "./de";
import { openPhishEnabled } from "@/lib/feeds";
import { en, type Dict } from "./en";
import { withoutOpenPhish } from "./without-openphish";

export const locales = ["en", "de"] as const;
export type Locale = (typeof locales)[number];
export const isLocale = (v: string): v is Locale => (locales as readonly string[]).includes(v);

const dicts: Record<Locale, Dict> = { en, de };
const trimmed: Partial<Record<Locale, Dict>> = {};
/** The texts of a language. With the OpenPhish feed switched off, they do not name it as a running source. */
export const getDict = (l: Locale): Dict => (openPhishEnabled() ? dicts[l] : (trimmed[l] ??= withoutOpenPhish(dicts[l], l)));

/** Fill {placeholders} in a template. */
export function fill(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : ""));
}
export type { Dict };
