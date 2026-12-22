// Text searches in time linear in the text, for patterns whose regular expression would read the same stretch again from
// every start in it (a run of spaces in the middle for /[ \t]+$/, a line without "b" for /a.*b/), which grows with the
// square of the stretch. Each gives the same result as the expression in its comment.

/** One UTF-16 code unit is in the set (the way a character class without the u flag reads text). */
export type CharTest = (c: string) => boolean;

export const anyOf = (chars: string): CharTest => {
  const set = new Set(chars);
  return (c) => set.has(c);
};
/** \s of a regular expression without the u flag. */
export const isSpace: CharTest = (c) => /\s/.test(c);
export const either = (a: CharTest, b: CharTest): CharTest => (c) => a(c) || b(c);

/**
 * s without its leading run of characters that pass atStart and its trailing run of characters that pass atEnd:
 * what s.replace(/^[start]+|[end]+$/g, "") returns. Pass null to leave that end as it is.
 */
export function stripEdges(s: string, atStart: CharTest | null, atEnd: CharTest | null): string {
  let i = 0;
  if (atStart) while (i < s.length && atStart(s[i])) i++;
  let j = s.length;
  if (atEnd) while (j > i && atEnd(s[j - 1])) j--;
  return i === 0 && j === s.length ? s : s.slice(i, j);
}

const LINE_END = /[\n\r\u2028\u2029]/g; // where "." of a regular expression stops
/** /first.*then/.test(s): first (a global expression), and then later on the same line. */
export function onOneLine(s: string, first: RegExp, then: RegExp): boolean {
  for (let pos = 0; ; ) {
    first.lastIndex = pos;
    const m = first.exec(s);
    if (!m) return false;
    const from = m.index + m[0].length;
    LINE_END.lastIndex = from;
    const e = LINE_END.exec(s);
    if (then.test(s.slice(from, e ? e.index : s.length))) return true;
    if (!e) return false;
    pos = e.index + 1;
  }
}

/** /first[^stop]*then/.test(s): first (a global expression), and then after it but before the next stop character. */
export function before(s: string, first: RegExp, stop: string, then: RegExp): boolean {
  for (let pos = 0; ; ) {
    first.lastIndex = pos;
    const m = first.exec(s);
    if (!m) return false;
    const from = m.index + m[0].length;
    const end = s.indexOf(stop, from);
    if (then.test(s.slice(from, end < 0 ? s.length : end))) return true;
    if (end < 0) return false;
    pos = end + 1;
  }
}

/** /^(.*?)<\s*([^>\s]+@[^>\s]+)\s*>/ as [name, address]: "Name <user@host>". */
export function angleAddress(s: string): [string, string] | null {
  const line = s.search(/[\n\r\u2028\u2029]/);
  const lastStart = line < 0 ? s.length : line;
  const tokenEnd = /[>\s]/g;
  let end = -1; // the first ">" or space at or after the address start
  let next = -1; // the first character after the spaces that follow it
  let at = -1; // the first "@" after the address start
  for (let i = s.indexOf("<"); i >= 0 && i <= lastStart; i = s.indexOf("<", i + 1)) {
    let j = i + 1;
    while (j < s.length && isSpace(s[j])) j++;
    if (end < j) {
      tokenEnd.lastIndex = j;
      const m = tokenEnd.exec(s);
      if (!m) return null; // no ">" further on
      end = next = m.index;
      while (next < s.length && isSpace(s[next])) next++;
    }
    if (at <= j) at = s.indexOf("@", j + 1);
    if (at < 0) return null;
    if (s[next] === ">" && at < end - 1) return [s.slice(0, i), s.slice(j, end)];
  }
  return null;
}

/**
 * s with each of the domains, and every host name that ends with one, replaced by a space:
 * s.replace(/\b(?:[a-z0-9-]+\.)*(?:domains)\b/gi, " "), up to separators left between two names in one run.
 */
export function withoutHosts(s: string, domains: readonly string[]): string {
  const names = domains.filter(Boolean).map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!names.length) return s;
  const label = /[a-z0-9-]/i;
  const word = /\w/;
  // From the end: the last domain in a run takes in everything before it that belongs to the same host name.
  const found = [...s.matchAll(new RegExp(`\\b(?:${names.join("|")})\\b`, "gi"))].map((m) => [m.index, m.index + m[0].length]);
  const kept: string[] = [];
  let next = s.length; // where the text already handled begins
  for (let k = found.length - 1; k >= 0; k--) {
    const [at, end] = found[k];
    if (end > next) continue;
    // The labels before the domain, each at least one character and ended by a dot.
    let start = at;
    while (start >= 2 && s[start - 1] === "." && label.test(s[start - 2])) {
      start -= 2;
      while (start > 0 && label.test(s[start - 1])) start--;
    }
    // The name starts at a word boundary ("_a.example" keeps its first label).
    while (start > 0 && start < at && word.test(s[start]) === word.test(s[start - 1])) start++;
    kept.push(s.slice(end, next));
    next = start;
  }
  kept.push(s.slice(0, next));
  return kept.reverse().join(" ");
}
