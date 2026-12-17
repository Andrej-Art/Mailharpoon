// robots.txt for the measurement runs (RFC 9309). Only the comparison pages of the weekly test and of
// the page-model crawl respect it: an ordinary website that disallows a path is skipped and counted.
// Phishing links from feeds and checks in the hosted service do not use it.
import { safeFetch, type FetchResult } from "./safe-fetch";

export type RobotsVerdict = "allowed" | "disallowed" | "unreachable";

interface Rule {
  allow: boolean;
  pattern: string;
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
      if (value) current.rules.push({ allow: key === "allow", pattern: value });
    } else {
      inAgents = false;
    }
  }
  const named = groups.filter((g) => g.agents.some((a) => a !== "*" && a === token));
  const chosen = named.length ? named : groups.filter((g) => g.agents.includes("*"));
  return chosen.flatMap((g) => g.rules);
}

function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = body
    .split("*")
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${re}${anchored ? "$" : ""}`).test(path);
}

/** Longest matching pattern wins; on a tie, allow wins. No matching rule: allowed. */
export function robotsAllows(rules: Rule[], path: string): boolean {
  if (path === "/robots.txt") return true;
  let best: Rule | null = null;
  for (const r of rules) {
    if (!matches(r.pattern, path)) continue;
    if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

type Fetcher = (url: string) => Promise<Pick<FetchResult, "ok" | "status" | "body">>;

/**
 * Whether `url` may be opened. robots.txt is read once per origin through the safe fetch:
 * - 2xx: its rules apply;
 * - 4xx: there is no robots.txt, everything is allowed;
 * - 5xx or no answer: "unreachable", which RFC 9309 treats as complete disallow.
 */
export function robotsChecker(agent: string, fetcher: Fetcher = (u) => safeFetch(u, { timeoutMs: 8000 })) {
  const cache = new Map<string, Promise<Rule[] | "none" | "unreachable">>();
  return async function check(url: string): Promise<RobotsVerdict> {
    const u = new URL(url);
    let rules = cache.get(u.origin);
    if (!rules) {
      rules = fetcher(`${u.origin}/robots.txt`).then(
        (r) => {
          if (!r.ok || r.status === null || r.status >= 500) return "unreachable" as const;
          if (r.status >= 400) return "none" as const;
          if (r.status >= 200 && r.status < 300) return robotsRules(r.body, agent);
          return "unreachable" as const;
        },
        () => "unreachable" as const,
      );
      cache.set(u.origin, rules);
    }
    const got = await rules;
    if (got === "unreachable") return "unreachable";
    if (got === "none") return "allowed";
    return robotsAllows(got, `${u.pathname}${u.search}`) ? "allowed" : "disallowed";
  };
}
