// Finding words and comparing where they stand, for rules in which only the combination counts. German and English.
// Each search is a pass over the text; positions are compared afterwards, so no expression has to span the text.

export interface Span {
  at: number;
  end: number;
}

/** Whole words, with German letters: \b treats "ü" as a word boundary. */
export const words = (alternatives: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`, "giu");
export const find = (text: string, re: RegExp): Span[] => [...text.matchAll(re)].map((m) => ({ at: m.index, end: m.index + m[0].length }));
export const inside = (spans: Span[], part: Span) => spans.filter((s) => s.at >= part.at && s.end <= part.end);
/** At most `max` characters between the two. */
export const near = (a: Span, b: Span, max: number) => (a.at >= b.end ? a.at - b.end : b.at - a.end) <= max;
/** Typographic apostrophes as plain ones. */
export const plainQuotes = (s: string) => s.replace(/[’‘]/g, "'");

/** The text cut at every match of the separator. */
function parts(text: string, separator: RegExp): Span[] {
  const out: Span[] = [];
  let at = 0;
  for (const m of text.matchAll(separator)) {
    out.push({ at, end: m.index });
    at = m.index + m[0].length;
  }
  out.push({ at, end: text.length });
  return out;
}
export const sentences = (text: string) => parts(text, /[.!?…]+(?=\s|$)|\n+/g);
export const clauses = (text: string) => parts(text, /[.!?…]+(?=\s|$)|\n+|[,;:()]|\s[-–—]\s|\s(?:und|aber|sondern|and|but)\s/gi);
export const partOf = (list: Span[], s: Span): Span => list.find((p) => s.at >= p.at && s.at <= p.end) ?? s;

export const NEGATION = words("not|never|don't|dont|doesn't|didn't|won't|cannot|can't|nobody|no one|nicht|nie|niemals|niemand(?:em|en)?|kein(?:e|en|em|er|es)?");
