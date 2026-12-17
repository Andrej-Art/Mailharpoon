// robots.txt for the measurement runs (RFC 9309). Only the comparison pages of the weekly test and of
// the page-model crawl respect it: an ordinary website that disallows a path is skipped and counted.
// Phishing links from feeds and checks in the hosted service do not use it.
import { safeFetch, type FetchResult } from "./safe-fetch";

/** "unreachable:<why>": robots.txt did not answer, which RFC 9309 treats as complete disallow. */
export type Unreachable = "unreachable:dns" | "unreachable:connection" | "unreachable:timeout" | "unreachable:5xx" | "unreachable:content";
export type RobotsVerdict = "allowed" | "disallowed" | Unreachable;
export const UNREACHABLE: Unreachable[] = ["unreachable:dns", "unreachable:connection", "unreachable:timeout", "unreachable:5xx", "unreachable:content"];

interface Rule {
  allow: boolean;
  pattern: string;
  /** A rule beyond the limits (MAX_PATTERN, MAX_STARS): its meaning is not checked, so the origin counts as disallowed. */
  oversized?: true;
}

/**
 * The rules that apply to `agent` (a product token such as "mailharpoon"): the groups that name it,
 * else the groups for "*". Matching is case-insensitive on the token, as RFC 9309 asks.
 */
export function robotsRules(txt: string, agent: string): Rule[] {
  const token = agent.toLowerCase();
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;
  let inAgents = false;
  for (const raw of txt.split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "user-agent") {
      if (!current || !inAgents) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      inAgents = true;
    } else if ((key === "allow" || key === "disallow") && current) {
      inAgents = false;
      // An empty "Disallow:" allows everything; it adds no rule.
      if (value && (value.length > MAX_PATTERN || (value.match(/\*/g)?.length ?? 0) > MAX_STARS)) {
        current.rules.push({ allow: false, pattern: "", oversized: true });
      } else if (value) {
        current.rules.push({ allow: key === "allow", pattern: normalizePath(value) });
      }
    } else {
      inAgents = false;
    }
  }
  const named = groups.filter((g) => g.agents.some((a) => a !== "*" && a === token));
  const chosen = named.length ? named : groups.filter((g) => g.agents.includes("*"));
  return chosen.flatMap((g) => g.rules);
}

// Limits for patterns from foreign robots.txt files. A rule beyond them is not matched; the whole
// origin then counts as disallowed, so a rule we did not read can never let us in.
export const MAX_PATTERN = 512;
export const MAX_STARS = 16;

const UNRESERVED = /[A-Za-z0-9\-._~]/;
/**
 * RFC 9309 2.2.2: compare in one percent-encoding. Escapes of unreserved characters are decoded,
 * other escapes get upper-case hex, and characters outside ASCII are encoded as UTF-8.
 */
export function normalizePath(s: string): string {
  const escaped = s.replace(/%([0-9a-fA-F]{2})/g, (_, h: string) => {
    const c = String.fromCharCode(parseInt(h, 16));
    return UNRESERVED.test(c) ? c : `%${h.toUpperCase()}`;
  });
  return escaped.replace(/[^\x00-\x7f]+/g, (m) => encodeURIComponent(m));
}

/**
 * Wildcard match without RegExp, in time linear in the path for each "*" (two pointers with one
 * back-track point), so a hostile pattern cannot stall the run. "$" at the end anchors.
 */
export function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const p = anchored ? pattern.slice(0, -1) : pattern;
  let i = 0; // path
  let j = 0; // pattern
  let star = -1;
  let mark = 0;
  while (i < path.length) {
    if (j < p.length && p[j] !== "*" && p[j] === path[i]) {
      i++;
      j++;
    } else if (j < p.length && p[j] === "*") {
      star = j++;
      mark = i;
    } else if (j === p.length && !anchored) {
      return true; // the pattern is a prefix of the path
    } else if (star >= 0) {
      j = star + 1;
      i = ++mark;
    } else {
      return false;
    }
  }
  while (j < p.length && p[j] === "*") j++;
  return j === p.length;
}

/** Longest matching pattern wins; on a tie, allow wins. No matching rule: allowed. */
export function robotsAllows(rules: Rule[], rawPath: string): boolean {
  const path = normalizePath(rawPath);
  if (path === "/robots.txt") return true;
  if (rules.some((r) => r.oversized)) return false;
  let best: Rule | null = null;
  for (const r of rules) {
    if (!matches(r.pattern, path)) continue;
    if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

type Fetcher = (url: string) => Promise<Pick<FetchResult, "ok" | "status" | "body" | "error"> & { contentType?: string }>;

/** Why a robots.txt did not answer, from the error of the safe fetch. */
export function unreachableReason(r: Pick<FetchResult, "ok" | "status" | "error">): Unreachable {
  if (r.ok && r.status !== null && r.status >= 500) return "unreachable:5xx";
  const e = r.error ?? "";
  if (e === "timeout") return "unreachable:timeout";
  if (e === "dns_failed" || e === "no_address" || e.startsWith("non_public_address")) return "unreachable:dns";
  return "unreachable:connection";
}

/**
 * Whether `url` may be opened. robots.txt is read once per origin through the safe fetch, at most
 * `concurrency` at a time, with one retry after a timeout:
 * - 2xx: its rules apply;
 * - 4xx: there is no robots.txt, everything is allowed;
 * - 5xx, other status, a body that is not text, or no answer: unreachable, with the reason
 *   (RFC 9309: complete disallow).
 */
export function robotsChecker(agent: string, fetcher: Fetcher = (u) => safeFetch(u, { timeoutMs: 8000 }), concurrency = 6) {
  const cache = new Map<string, Promise<Rule[] | "none" | Unreachable>>();
  let running = 0;
  const waiting: (() => void)[] = [];
  const limited = async <T,>(fn: () => Promise<T>): Promise<T> => {
    if (running >= concurrency) await new Promise<void>((r) => waiting.push(r));
    running++;
    try {
      return await fn();
    } finally {
      running--;
      waiting.shift()?.();
    }
  };
  const read = async (robotsUrl: string): Promise<Rule[] | "none" | Unreachable> => {
    let r = await limited(() => fetcher(robotsUrl));
    if (!r.ok && r.error === "timeout") r = await limited(() => fetcher(robotsUrl));
    if (r.ok && r.status !== null && r.status >= 200 && r.status < 300) {
      // A body that is not text (an image, a download) is no robots.txt: not answered, not "allow all".
      if (r.contentType && !/^text\//i.test(r.contentType)) return "unreachable:content";
      return robotsRules(r.body, agent);
    }
    if (r.ok && r.status !== null && r.status >= 400 && r.status < 500) return "none";
    return unreachableReason(r);
  };
  return async function check(url: string): Promise<RobotsVerdict> {
    const u = new URL(url);
    let rules = cache.get(u.origin);
    if (!rules) {
      rules = read(`${u.origin}/robots.txt`).catch(() => "unreachable:connection" as const);
      cache.set(u.origin, rules);
    }
    const got = await rules;
    if (got === "none") return "allowed";
    if (typeof got === "string") return got;
    return robotsAllows(got, `${u.pathname}${u.search}`) ? "allowed" : "disallowed";
  };
}
