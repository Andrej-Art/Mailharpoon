"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import type { Dict } from "@/i18n";
import type { TOPICS } from "@/lib/news/summarize";

type Topic = (typeof TOPICS)[number];

/** One news item, prepared on the server so dates render the same on server and client. */
export interface NewsCard {
  id: string;
  link: string;
  headline: string;
  summary: string | null;
  topic: Topic | null;
  source: string;
  /** Language note when the source is in the other language, e.g. "auf Englisch". */
  foreign: string | null;
  warning: boolean;
  published: string;
  month: string;
  day: string;
}

const FEATURED = 3;
const PAGE = 8;

/** One row: date column, headline, summary and source. Warnings get the accent frame. */
function Row({ item, n, featured }: { item: NewsCard; n: Dict["news"]; featured?: boolean }) {
  return (
    <a href={item.link} target="_blank" rel="noopener noreferrer" className={clsx("news", featured && "warn")}>
      <time dateTime={item.published} className="when">
        {item.month}
        <b>{item.day}</b>
      </time>
      <div className="min-w-0">
        <h3>{item.headline}</h3>
        {item.summary && <p>{item.summary}</p>}
        <span className="row-meta whitespace-normal">
          {[item.source, item.topic ? n.topics[item.topic] : null, item.foreign].filter(Boolean).join(" · ")} ↗
        </span>
      </div>
    </a>
  );
}

export function NewsFeed({ items, n }: { items: NewsCard[]; n: Dict["news"] }) {
  const [topic, setTopic] = useState<Topic | null>(null);
  const [shown, setShown] = useState(PAGE);

  // The newest warnings lead the page; everything else follows newest first.
  const featured = items.filter((i) => i.warning).slice(0, FEATURED);
  const rest = topic ? items.filter((i) => i.topic === topic) : items.filter((i) => !featured.includes(i));
  const counts = new Map<Topic, number>();
  for (const i of items) if (i.topic) counts.set(i.topic, (counts.get(i.topic) ?? 0) + 1);
  const topics = [...counts.entries()].sort((a, b) => b[1] - a[1]);

  const pick = (t: Topic | null) => {
    setTopic(t);
    setShown(PAGE);
    picked.current = true;
  };

  // The list gets shorter when filtered, so after the render the reader is taken back to its start.
  const picked = useRef(false);
  useEffect(() => {
    if (!picked.current) return;
    picked.current = false;
    const heading = document.getElementById("news-all");
    if (heading && heading.getBoundingClientRect().top < 0) heading.scrollIntoView({ block: "start" });
  }, [topic]);

  return (
    <div>
      {!topic && featured.length > 0 && (
        <section aria-labelledby="news-featured">
          <p id="news-featured" className="crumb">
            {n.groupWarnings}
          </p>
          <p className="small sr-only">{n.groupWarningsLead}</p>
          {featured.map((item) => (
            <Row key={item.id} item={item} n={n} featured />
          ))}
        </section>
      )}

      <section aria-labelledby="news-all" className="mt-9">
        <p id="news-all" className="crumb scroll-mt-20">
          {n.allNews}
        </p>
        <p className="small sr-only">{n.allNewsLead}</p>
        {topics.length > 1 && (
          <div className="choices" role="group" aria-label={n.filterLabel}>
            <button type="button" aria-pressed={!topic} onClick={() => pick(null)}>
              {n.filterAll} {items.length}
            </button>
            {topics.map(([t, c]) => (
              <button key={t} type="button" aria-pressed={topic === t} onClick={() => pick(t)}>
                {n.topics[t]} {c}
              </button>
            ))}
          </div>
        )}
        <div>
          {rest.slice(0, shown).map((item) => (
            <Row key={item.id} item={item} n={n} />
          ))}
        </div>
        {rest.length > shown && (
          <p className="mt-6">
            <button type="button" className="btn ghost" onClick={() => setShown((s) => s + PAGE)}>
              {n.loadMore} ({rest.length - shown})
            </button>
          </p>
        )}
      </section>
    </div>
  );
}
