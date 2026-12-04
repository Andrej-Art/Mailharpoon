// Turns the lines Tesseract reads from a screenshot into message text for the scanner.
// Shared by the browser (src/lib/ocr-browser.ts) and the evaluation (scripts/eval-ocr.mts), so both
// judge exactly the same text.

export interface OcrLine {
  text: string;
  /** Tesseract's line confidence, 0..100. */
  confidence: number;
}

export interface OcrText {
  text: string;
  words: number;
  /** Mean confidence of the kept lines, weighted by their length, 0..100. */
  confidence: number;
}

// A phone's status bar: clock, network, battery ("9:41", "14:05 5G 87 %").
const STATUS_BAR = /^[\s\d:.%|<>()[\]{}+*'"°·•-]*\d{1,2}[:.]\d{2}(?:\s+\S{1,6}){0,5}\s*$/;
const NOISE = /^[^\p{L}\p{N}]*$/u;
// Header lines of a messaging app above the first message: the sender's number alone, or the kind of
// message with its date ("Textnachricht · Heute 10:12", "iMessage", "Today 9:41"). They are not part of
// the message, and a phone number would read as "call this number".
const APP_HEADER = [
  /^\+?[\d\s()/.-]{6,20}$/,
  /^(?:Textnachricht|Text Message|SMS|MMS|iMessage|RCS|Chat)\b.{0,40}$/i,
  /^(?:Heute|Gestern|Today|Yesterday|Mo|Di|Mi|Do|Fr|Sa|So|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\.?,?\s.{0,25}\d{1,2}[:.]\d{2}(?:\s?(?:Uhr|AM|PM))?$/i,
];

/** Repairs the ways OCR typically breaks web addresses, so link extraction still finds them. */
export function repairUrls(line: string): string {
  return (
    line
      // "hitps://", "htps;//", "https: //": the scheme in every misread form; defanged "hxxp" stays defanged
      .replace(/\bh([tx1il|]{1,3})p(s?)\s*[:;]\s*\/\s*\//gi, (_, mid: string, s: string) => `${/x/i.test(mid) ? "hxxp" : "http"}${s}://`)
      // "www. example.de", "example .de", "example. de" next to a common top-level domain
      .replace(/\b(www)\s*\.\s+(?=[a-z0-9])/gi, "$1.")
      .replace(/([a-z0-9-])\s+\.\s*(com|de|net|org|info|eu|at|ch|io|co|me|app|top|xyz|online|site|shop|link|click|live|cc)\b/gi, "$1.$2")
      .replace(/([a-z0-9-])\.\s+(com|de|net|org|info|eu|at|ch|io|co|me|app|top|xyz|online|site|shop|link|click|live|cc)\b(?=\/|\s|$)/gi, "$1.$2")
  );
}

// The last word of a line looks like the start of a web address.
const URL_START = /^(?:h[tx]{2}ps?:\/\/|www\.)\S*$|^[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*$/i;

/** Joins two wrapped lines of one paragraph; an address broken after - . / _ = ? & continues without a space. */
export function joinWrapped(a: string, b: string): string {
  const last = a.slice(a.lastIndexOf(" ") + 1);
  if (URL_START.test(last) && /[-./_=?&#~]$/.test(last) && /^[a-z0-9]/i.test(b)) return a + b;
  return `${a} ${b}`;
}

/**
 * Drops the status bar and noise lines, rejoins the lines of each paragraph (a screenshot wraps text
 * where the phone did, which would split phone numbers and links), repairs addresses and returns the
 * text with its confidence. An empty line marks the end of a paragraph and is kept as a blank line.
 */
export function cleanOcr(lines: OcrLine[]): OcrText {
  const kept: OcrLine[] = [];
  let seen = 0;
  const paragraphs: string[] = [];
  let current = "";
  const flush = () => {
    if (current) paragraphs.push(repairUrls(current));
    current = "";
  };
  for (const l of lines) {
    const text = l.text.replace(/[ \t]+/g, " ").trim();
    if (!text) {
      flush();
      continue;
    }
    seen++;
    if (NOISE.test(text)) continue;
    if (seen <= 3 && STATUS_BAR.test(text)) continue;
    if (!kept.length && seen <= 6 && APP_HEADER.some((re) => re.test(text))) continue;
    // Very unsure, very short fragments are icons and edges read as letters.
    if (l.confidence < 40 && text.replace(/\s/g, "").length < 4) continue;
    kept.push({ text, confidence: l.confidence });
    // Repaired per line first, so a misread scheme ("hitps://") does not hide a wrapped address.
    const fixed = repairUrls(text);
    current = current ? joinWrapped(current, fixed) : fixed;
  }
  flush();
  const text = paragraphs.join("\n\n").trim();
  const chars = kept.reduce((n, l) => n + l.text.length, 0);
  const confidence = chars ? kept.reduce((s, l) => s + l.confidence * l.text.length, 0) / chars : 0;
  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]{2,}/u.test(w)).length;
  return { text, words, confidence: Math.round(confidence) };
}

/**
 * Paragraph breaks from the layout. Tesseract's own paragraphs are unreliable on screenshots (in a chat
 * bubble every line can become one), and cleanOcr rejoins the lines of a paragraph. A break is a line
 * advance (top to top) clearly larger than the typical one, which works for any font and line height;
 * with too few lines for a typical advance, a gap of more than about half a line height.
 */
export function withBreaks(lines: (OcrLine & { top: number; bottom: number })[]): OcrLine[] {
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  const advances = lines.slice(1).map((l, i) => l.top - lines[i].top).filter((d) => d > 0);
  const advance = advances.length >= 3 ? median(advances) : 0;
  const height = median(lines.map((l) => l.bottom - l.top));
  const out: OcrLine[] = [];
  lines.forEach((l, i) => {
    const prev = lines[i - 1];
    const isBreak = prev && (advance ? l.top - prev.top > 1.35 * advance : l.top - prev.bottom > 0.6 * height);
    if (isBreak) out.push({ text: "", confidence: 100 });
    out.push({ text: l.text, confidence: l.confidence });
  });
  return out;
}

/** Whether the screenshot held enough readable text to be checked as a message. */
export function readable(r: OcrText): boolean {
  return r.words >= 3 && r.confidence >= 50;
}
