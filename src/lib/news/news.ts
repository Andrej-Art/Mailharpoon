// The news page's data: recent items from all sources, filtered and summarised by a local open model.
// The summaries are written ahead of time by a scheduled GitHub Action (scripts/news-summarize.mts)
// and read here, so rendering the page calls no AI service.
import { fetchFeed, type FeedItem } from "./feeds";
import { NEWS_SOURCES } from "./sources";
import { loadSummaries, type Summary } from "./summarize";
import { anyOf, either, isSpace, stripEdges } from "@/lib/text/linear";

const SPACE_OR_COLON = either(isSpace, anyOf(":"));

export interface NewsItem extends FeedItem {
  sourceName: string;
  sourceLang: "de" | "en";
  /** From a consumer warning service, shown under "Warnungen". */
  warning: boolean;
  summary: Summary | null;
}

const MAX_AGE_DAYS = 14;
// The model reads the newest items of every source; general feeds need more, most of it is IT news.
const CANDIDATES = { warnings: 6, general: 10 };
const PER_SOURCE = 4;
export const NEWS_LIMIT = 24;

const byName = new Map(NEWS_SOURCES.map((s) => [s.id, s]));

export async function pool<T, R>(xs: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, xs.length) }, async () => {
      while (next < xs.length) {
        const i = next++;
        out[i] = await f(xs[i]);
      }
    }),
  );
  return out;
}

/** The newest items of every source, newest first overall. */
export function pickCandidates(items: FeedItem[], now = Date.now()): FeedItem[] {
  const cutoff = now - MAX_AGE_DAYS * 86_400_000;
  const seen = new Set<string>();
  const fresh = items
    .filter((i) => Date.parse(i.published) >= cutoff && Date.parse(i.published) <= now + 3_600_000)
    .sort((a, b) => b.published.localeCompare(a.published))
    .filter((i) => !seen.has(i.id) && seen.add(i.id));
  const taken = new Map<string, number>();
  return fresh.filter((i) => {
    const n = taken.get(i.source) ?? 0;
    const cap = byName.get(i.source)?.warnings ? CANDIDATES.warnings : CANDIDATES.general;
    taken.set(i.source, n + 1);
    return n < cap;
  });
}

/** Mastodon posts have no title: the text up to the first link or sentence end stands in for one. */
export function shortTitle(text: string, max = 120): string {
  const t = stripEdges(text.split(/\s*https?:\/\//)[0].replace(/#(\p{L}+)/gu, "$1"), null, SPACE_OR_COLON).trim();
  const first = t.match(/^.+?[.!?](?=\s|$)/u)?.[0] ?? t;
  return first.length <= max ? first : `${first.slice(0, max).replace(/\s+\S*$/, "")} …`;
}

const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);

/** Two sources reporting the same story share many headline words in both languages. */
export function sameStory(a: Summary, b: Summary): boolean {
  const x = words(`${a.headline_en} ${a.headline_de}`);
  const y = words(`${b.headline_en} ${b.headline_de}`);
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared >= 3 && shared / Math.min(x.size, y.size) >= 0.35;
}

export async function getNews(): Promise<NewsItem[]> {
  const [feeds, stored] = await Promise.all([Promise.all(NEWS_SOURCES.map(fetchFeed)), loadSummaries()]);
  const candidates = pickCandidates(feeds.flat());
  const summaries = candidates.map((item) => stored.get(item.id) ?? null);

  const count = new Map<string, number>();
  const out: NewsItem[] = [];
  candidates.forEach((item, i) => {
    const source = byName.get(item.source)!;
    const summary = summaries[i];
    // Without a summary (not summarised yet, or the model failed) the warning services still show,
    // under their own title; general security news needs the model's relevance filter.
    const title = item.title || shortTitle(item.text);
    const keep = summary ? summary.relevant || source.warnings : source.warnings && title;
    if (!keep || (count.get(source.id) ?? 0) >= PER_SOURCE) return;
    if (summary && out.some((o) => o.summary && sameStory(o.summary, summary))) return;
    count.set(source.id, (count.get(source.id) ?? 0) + 1);
    out.push({ ...item, title, sourceName: source.name, sourceLang: source.lang, warning: source.warnings, summary });
  });
  return out.slice(0, NEWS_LIMIT);
}
