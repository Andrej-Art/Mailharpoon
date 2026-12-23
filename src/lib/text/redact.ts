// Removes personal data from a message before it leaves our server (AI layer).
// Links and the sender domain are kept because they are evidence, not personal data.

// Each rule reads a stretch of text in one way only: a run of digits is not split into groups in every possible way, and
// a word without "@" is not tried again from each of its letters.
type Label = string | ((match: string) => string);
const RULES: [RegExp, Label][] = [
  [/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g, "[IBAN]"],
  [/\b(?:\d[ -]?){13,19}\b/g, "[KARTENNUMMER]"],
  [/[\w.+-]+(?:@[\w-]+(?:\.[\w-]+)+)?/g, (m) => (m.includes("@") ? "[E-MAIL]" : m)],
  // At most five groups of five digits and the last one: from 27 digits on, the number can only end where they end. If
  // a letter or a slash follows there, no way of grouping them helps.
  [/(?<![\w/.])(?:\+|00)\d{1,3}[\s/-]?(?:(?!\d{27,}[a-z_/])\(?\d{1,5}\)?[\s/-]?){2,5}\d{2,}(?![\w/])/gi, "[TELEFON]"],
  [/(?<![\w/.])0\d{2,5}[\s/-]?\d{3,}(?:[\s/-]\d{2,})*(?![\w/])/g, "[TELEFON]"],
  [/\b\d{3}[ ]?\d{2}[ ]?\d{3}[ ]?\d{3}\b/g, "[ID]"],
];

/** The rules, for the test that compares them with their first form. */
export const redactRules = () => RULES;

export function redact(text: string): string {
  let out = text;
  for (const [re, label] of RULES) out = typeof label === "string" ? out.replace(re, label) : out.replace(re, label);
  return out;
}

/** The model reads this many characters of the redacted message (ai.ts). */
export const MODEL_CHARS = 6_000;
// More is redacted, so no number is cut before it is recognised.
const MAX_FOR_MODEL = 8_000;
const CUT_EDGE = 200;

/** The redacted start of a message for the AI layer. The end of a cut text is left out: a number may be cut there. */
export function redactForModel(text: string): string {
  if (text.length <= MAX_FOR_MODEL) return redact(text);
  return redact(text.slice(0, MAX_FOR_MODEL)).slice(0, -CUT_EDGE);
}

/** Whether the model sees all of the message, given its text before redaction. */
export const seenInFull = (text: string): boolean => text.length <= MAX_FOR_MODEL && redact(text).length <= MODEL_CHARS;
