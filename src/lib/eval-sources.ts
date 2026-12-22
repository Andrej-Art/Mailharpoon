// Sources of the weekly evaluation (scripts/eval-weekly.mts) that can be tested without a network.
import { parse } from "tldts";

/**
 * Origins of one rank bucket of a CrUX top list (columns "origin" and "rank", as published by
 * github.com/zakird/crux-top-lists), one per registrable domain, without domains `skip` names (the
 * bundled popularity list).
 */
export function cruxOrigins(csv: string, bucket: string, skip: (domain: string) => boolean): string[] {
  const [head, ...lines] = csv.split("\n");
  const cols = (head ?? "").split(",").map((c) => c.trim().toLowerCase());
  const oi = cols.indexOf("origin");
  const ri = cols.indexOf("rank");
  if (oi < 0 || ri < 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of lines) {
    const f = line.split(",");
    const origin = f[oi]?.trim() ?? "";
    if (f[ri]?.trim() !== bucket || !/^https?:\/\/[^/]+$/i.test(origin)) continue;
    const d = parse(origin).domain;
    if (!d || seen.has(d) || skip(d)) continue;
    seen.add(d);
    out.push(origin);
  }
  return out;
}

/** One link of a ready list (the data repository's selection, after its exclusion module). */
export interface ListedLink {
  set: "phish" | "legit" | "platform";
  url: string;
}
const LIST_MAX = 5000;

/**
 * A ready link list, one JSON object per line with "set" (phish, legit or platform) and "url" (http or https).
 * Anything else stops the run: the list decides what is measured, so a broken line must not be skipped silently.
 * The error names the line number only, never its content.
 */
export function parseLinkList(text: string): ListedLink[] {
  const out: ListedLink[] = [];
  const lines = text.split("\n").filter((l) => l.trim());
  if (lines.length > LIST_MAX) throw new Error(`link list longer than ${LIST_MAX}`);
  lines.forEach((line, i) => {
    let o: unknown;
    try {
      o = JSON.parse(line);
    } catch {
      throw new Error(`link list, line ${i + 1}: not JSON`);
    }
    const { set, url } = (o ?? {}) as Record<string, unknown>;
    if ((set !== "phish" && set !== "legit" && set !== "platform") || typeof url !== "string" || !/^https?:\/\/[^\s]+$/i.test(url)) {
      throw new Error(`link list, line ${i + 1}: needs set (phish, legit or platform) and an http(s) url`);
    }
    out.push({ set, url });
  });
  if (!out.length) throw new Error("link list is empty");
  return out;
}

/** Host of the address a scan ended on (the browser's, else the plain fetch's), for the read step after a run. */
export function landedHost(layers: { layer: string; data?: unknown }[]): string | null {
  const final = (name: string) => (layers.find((l) => l.layer === name)?.data as { finalUrl?: string } | undefined)?.finalUrl;
  const url = final("render") ?? final("page");
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}
