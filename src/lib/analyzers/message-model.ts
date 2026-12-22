// Inference for the German message classifier (TF-IDF word and character n-grams, logistic
// regression), exported by the training pipeline as src/lib/model/message-model.json.
// Every step mirrors the Python side (textprep.normalize, scikit-learn's TfidfVectorizer with
// sublinear tf and l2 norm, char_wb n-grams); message-parity.json and the parity test keep the two
// identical. The model judges wording only and is meant as one capped signal among others.
// Switched off since 2026-12-22: no check calls analyzeWording. Kept for the parity tests.
// Model file: CC BY-NC 4.0, sources and attribution in ml/message-model-card.json.
import model from "@/lib/model/message-model.json";
import type { ParsedMessage } from "@/lib/text/parse";
import { signal, type LayerResult } from "./types";

interface Part {
  ngram: [number, number];
  terms: string[];
  idf: number[];
  coef: number[];
}

interface MessageModel {
  format: number;
  intercept: number;
  preprocess: { placeholders: string[]; max_chars: number };
  language: { stopwords: Record<string, string[]>; min_words?: number };
  word: Part;
  char: Part;
}

const M = model as unknown as MessageModel;

// Python's \w and \b are Unicode-aware; JavaScript's \b is not, so word boundaries are spelled out.
const W = "[\\p{L}\\p{N}_]";
const NOT_BEFORE = `(?<!${W})`;
const NOT_AFTER = `(?!${W})`;

const ZERO_WIDTH_RE = /[​-‏⁠﻿­͏]/gu;
const SIGNATURE_RE = /^-- ?$[\s\S]*/m;
const POT_RE = new RegExp(`phishing\\s*@\\s*pot[\\p{L}\\p{N}_.-]*|${NOT_BEFORE}phishing[-_. ]?pot${NOT_AFTER}`, "giu");
const URL_RE = new RegExp(`${NOT_BEFORE}(?:https?:\\/\\/|www\\.)\\S+`, "giu");
const MAIL_RE = new RegExp(`${NOT_BEFORE}[\\p{L}\\p{N}_.+-]+@[\\p{L}\\p{N}_-]+(?:\\.[\\p{L}\\p{N}_-]+)+${NOT_AFTER}`, "giu");
const LONGNUM_RE = new RegExp(`${NOT_BEFORE}\\p{Nd}[\\p{Nd} .-]{7,}\\p{Nd}${NOT_AFTER}`, "gu");
const CURRENCY_RE = new RegExp(`€|${NOT_BEFORE}Euro${NOT_AFTER}|${NOT_BEFORE}EUR${NOT_AFTER}`, "giu");
const PLACEHOLDERS_RE = new RegExp(`${NOT_BEFORE}(?:${M.preprocess.placeholders.join("|")})${NOT_AFTER}`, "gu");
// scikit-learn's token pattern (?u)\b[^\W\d_]{2,}\b: runs of letters (and non-decimal numerals).
const WORD_TOKEN_RE = new RegExp(`${NOT_BEFORE}[\\p{L}\\p{Nl}\\p{No}]{2,}${NOT_AFTER}`, "gu");

/** Same steps as textprep.normalize on the Python side. */
export function normalizeMessage(text: string): string {
  let t = text.replace(ZERO_WIDTH_RE, "");
  t = t.replace(SIGNATURE_RE, "");
  t = t.replace(POT_RE, " ");
  t = t.replace(URL_RE, " LINK ");
  t = t.replace(MAIL_RE, " EMAIL ");
  t = t.replace(LONGNUM_RE, " NUMMER ");
  t = t.replaceAll("ß", "ss").replaceAll("ẞ", "SS");
  t = t.replace(CURRENCY_RE, " EUR ");
  t = t.replace(/\s+/gu, " ").trim();
  const chars = Array.from(t);
  return chars.length > M.preprocess.max_chars ? chars.slice(0, M.preprocess.max_chars).join("") : t;
}

const STOP = Object.fromEntries(Object.entries(M.language.stopwords).map(([k, v]) => [k, new Set(v)]));
const TOKEN_STRIP = new Set(Array.from(".,;:!?\"'()[]{}«»„“”‚‘’*-–—/…"));
const PLAIN_WORD_RE = /^[a-zäöüßàâçéèêëîïôûùãõñ]+$/u;

function stripChars(token: string): string {
  const c = Array.from(token);
  let a = 0;
  let b = c.length;
  while (a < b && TOKEN_STRIP.has(c[a])) a++;
  while (b > a && TOKEN_STRIP.has(c[b - 1])) b--;
  return c.slice(a, b).join("");
}

/** Language of a normalized text, as textprep.language decides it: "de", another code, "short" or "unsure". */
export function detectLanguage(normalized: string): string {
  const words: string[] = [];
  for (const raw of normalized.toLowerCase().split(/\s+/u)) {
    const tok = stripChars(raw);
    const len = Array.from(tok).length;
    if (len > 1 && len <= 20 && PLAIN_WORD_RE.test(tok)) words.push(tok);
  }
  if (words.length < (M.language.min_words ?? 12)) return "short";
  const scores = Object.entries(STOP).map(([lang, set]) => [lang, words.filter((w) => set.has(w)).length / words.length] as const);
  let best = scores[0];
  for (const s of scores) if (s[1] > best[1]) best = s;
  const ranked = scores.map((s) => s[1]).sort((x, y) => y - x);
  const clear = (ranked[0] >= 0.06 && ranked[0] >= 1.5 * ranked[1]) || (ranked[0] >= 0.03 && ranked[0] >= 2.5 * ranked[1]);
  return clear ? best[0] : "unsure";
}

const languageOnly = (normalized: string) => normalized.replace(PLACEHOLDERS_RE, " ").toLowerCase();

function wordTerms(text: string, [lo, hi]: [number, number]): string[] {
  const tokens = text.match(WORD_TOKEN_RE) ?? [];
  const out = lo === 1 ? [...tokens] : [];
  for (let n = Math.max(2, lo); n <= Math.min(hi, tokens.length); n++) {
    for (let i = 0; i + n <= tokens.length; i++) out.push(tokens.slice(i, i + n).join(" "));
  }
  return out;
}

function charWbTerms(text: string, [lo, hi]: [number, number]): string[] {
  const out: string[] = [];
  for (const word of text.replace(/\s\s+/gu, " ").split(/\s+/u)) {
    if (!word) continue;
    const w = Array.from(` ${word} `);
    for (let n = lo; n <= hi; n++) {
      let offset = 0;
      out.push(w.slice(offset, offset + n).join(""));
      while (offset + n < w.length) {
        offset++;
        out.push(w.slice(offset, offset + n).join(""));
      }
      if (offset === 0) break;
    }
  }
  return out;
}

const indexOf = (p: Part) => new Map(p.terms.map((t, i) => [t, i]));
const WORD_INDEX = indexOf(M.word);
const CHAR_INDEX = indexOf(M.char);

/** Contribution of one vectorizer: l2-normalised sublinear TF-IDF dotted with the weights. */
function partScore(terms: string[], index: Map<string, number>, part: Part): { score: number; contributions: Map<number, number> } {
  const counts = new Map<number, number>();
  for (const t of terms) {
    const i = index.get(t);
    if (i !== undefined) counts.set(i, (counts.get(i) ?? 0) + 1);
  }
  const values = new Map<number, number>();
  let sq = 0;
  for (const [i, c] of counts) {
    const v = (1 + Math.log(c)) * part.idf[i];
    values.set(i, v);
    sq += v * v;
  }
  const norm = Math.sqrt(sq);
  const contributions = new Map<number, number>();
  let score = 0;
  if (norm > 0) {
    for (const [i, v] of values) {
      const c = (v / norm) * part.coef[i];
      contributions.set(i, c);
      score += c;
    }
  }
  return { score, contributions };
}

export interface WordingResult {
  language: string;
  probability: number;
  logit: number;
  /** Words and word pairs that pushed most towards phishing, for the explanation in the report. */
  topTerms: string[];
}

/** Probability that a normalized German text is phishing or fraud, judged by its wording only. */
export function scoreNormalized(normalized: string): WordingResult {
  const text = languageOnly(normalized);
  const w = partScore(wordTerms(text, M.word.ngram), WORD_INDEX, M.word);
  const c = partScore(charWbTerms(text, M.char.ngram), CHAR_INDEX, M.char);
  const logit = M.intercept + w.score + c.score;
  const topTerms = [...w.contributions]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([i]) => M.word.terms[i]);
  return { language: detectLanguage(normalized), probability: 1 / (1 + Math.exp(-logit)), logit, topTerms };
}

export const scoreMessage = (subject: string | null, body: string): WordingResult => scoreNormalized(normalizeMessage(`${subject ?? ""}\n${body}`));

// ---------------------------------------------------------------- layer

/** Weight of the model's log-odds in the fusion; with the cap in fusion.ts it can raise a message to "suspicious" on its own, never to "dangerous". */
export const WORDING_WEIGHT = 1.0;
const MAX_LOGIT = 3;

export interface WordingData {
  language: string;
  probability: number;
  topTerms: string[];
}

/**
 * The wording layer: only for German messages, and it may only raise the score. A text that sounds
 * harmless never cancels other evidence, because fraud by SMS and chat often reads like a private note.
 */
export function analyzeWording(m: ParsedMessage): LayerResult<WordingData> {
  const start = Date.now();
  const r = scoreMessage(m.subject, m.body);
  const data: WordingData = { language: r.language, probability: Number(r.probability.toFixed(4)), topTerms: r.topTerms };
  if (r.language !== "de") return { layer: "wording", status: "skipped", ms: Date.now() - start, signals: [], data, note: "not_german" };
  const weight = Number((WORDING_WEIGHT * Math.min(Math.max(r.logit, 0), MAX_LOGIT)).toFixed(2));
  const signals = weight >= 0.1 ? [signal("wording", "msg_wording", weight, { words: r.topTerms.join(", ") })] : [];
  return { layer: "wording", status: "ok", ms: Date.now() - start, signals, data };
}
