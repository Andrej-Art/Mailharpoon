// Registration data (RDAP) within the terms of the registries.
//
// Only .com and .net are queried, at Verisign, found through the IANA bootstrap (RFC 9224); there is
// no fallback to rdap.org or any other server. .de is never queried (DENIC publishes no dates and
// forbids automated bulk queries), and neither is any other ending whose registry terms have not been
// read. MH_RDAP=off switches every query off (evaluations and data jobs).
//
// In the hosted service each answer is kept in Redis for 30 days per domain, and the queries of a UTC
// day are counted there against RDAP_DAILY_LIMIT (default 300; 0 stops all queries). The limit is
// released over the day: another quarter every six hours, and what is not used stays available until
// the day ends. A query that is refused is taken off the count again. One caller may use at most a
// tenth of the day's limit. A domain that does not exist (NXDOMAIN) is not queried. On Vercel nothing is queried
// while Redis is missing or fails, because nobody could then say how many queries the instances make
// together; elsewhere the one process counts for itself against the whole limit. Within one process the
// queries run one at a time and at least two seconds apart. Redirects are refused (redirect: "error"),
// so an answer can only come from the server the bootstrap names. After a 429 or 403 from Verisign the
// service makes no further query for the rest of the UTC day (legal review of #68).
//
// Keys. Only the caller's key says anything about a person, as a salted, shortened hash:
//   mh:rdap:d:<domain>   the derived registration values of one domain, 30 days
//   mh:rdap:<YYYY-MM-DD> queries of that day, 2 days
//   mh:rdap:<YYYY-MM-DD>:c:<caller hash> queries of one caller that day, 2 days
//   mh:rdap:stop:<YYYY-MM-DD> set after a 429 or 403 that day, 2 days
//   mh:rdap:stats:<YYYY-MM-DD> sums of that day, without domains or callers, 390 days (`npm run rdap:usage`):
//                        per quarter q1 to q4 "asked", "cached", "empty" (no query because the released part was
//                        used up), "share" (because the caller's share was) and "absent" (NXDOMAIN); "emptied": when that first happened, HH:MM
import { createHash } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { getJsonStatus } from "@/lib/net/safe-fetch";
import { redisConfig, redisPipeline, type RedisPipeline } from "@/lib/redis";

/** What the reputation layer uses of a registration record. */
export interface Registration {
  registeredAt: string | null;
  expiresAt: string | null;
  status: string[];
  registrar: string | null;
}

export type RegistrationOutcome =
  | { note: "not_applicable" | "not_queried"; data: null }
  | { note: "queried"; data: Registration | null };

export const RDAP_TLDS = new Set(["com", "net"]);
export const DEFAULT_RDAP_DAILY_LIMIT = 300;
const VERISIGN = /^https:\/\/rdap\.verisign\.com\//;
// At most one query per domain in 30 days (Verisign's terms as read in hq#50).
const CACHE_TTL_S = 30 * 86_400;
const GAP_MS = 2000;
const COUNT_TTL_S = 2 * 86_400;
const STATS_TTL_S = 390 * 86_400;
/** Share of the day's limit one caller may use. */
export const RDAP_CALLER_SHARE = 0.1;
const UA = { "user-agent": "Mailharpoon/0.1-beta (+https://github.com/Andrej-Art/Mailharpoon)", accept: "application/rdap+json" };

/** MH_RDAP: unset, empty or "comnet" queries .com and .net; "off" and any other value query nothing. */
export function rdapMode(env: Record<string, string | undefined> = process.env): "comnet" | "off" {
  const v = env.MH_RDAP;
  return v === undefined || v === "" || v === "comnet" ? "comnet" : "off";
}

export function rdapDailyLimit(env: Record<string, string | undefined> = process.env): number {
  const raw = env.RDAP_DAILY_LIMIT?.trim();
  if (!raw) return DEFAULT_RDAP_DAILY_LIMIT;
  const n = Number(raw);
  // A value that is no whole number stops the queries: the limit is an upper bound shared with others.
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

export interface RdapDomain {
  events?: { eventAction: string; eventDate: string }[];
  entities?: { roles?: string[]; vcardArray?: [string, [string, object, string, string][]] }[];
  status?: string[];
}

/** Only the derived values, never the full answer. */
export function toRegistration(r: RdapDomain): Registration {
  const registrar = r.entities?.find((e) => e.roles?.includes("registrar"));
  return {
    registeredAt: r.events?.find((e) => e.eventAction === "registration")?.eventDate ?? null,
    expiresAt: r.events?.find((e) => e.eventAction === "expiration")?.eventDate ?? null,
    status: Array.isArray(r.status) ? r.status.filter((x) => typeof x === "string").slice(0, 20).map((x) => x.slice(0, 64)) : [],
    registrar: registrar?.vcardArray?.[1]?.find((v) => v[0] === "fn")?.[3]?.slice(0, 120) ?? null,
  };
}

export interface RdapDeps {
  fetchJson: <T>(url: string, init: RequestInit, ms: number) => Promise<{ status: number | null; data: T | null }>;
  redis: RedisPipeline | null;
  /** Whether the DNS says for certain that the domain does not exist, so there is nothing to look up. */
  doesNotExist: (domain: string) => Promise<boolean>;
  now: () => number;
  env: Record<string, string | undefined>;
}

/** True only when the DNS says that the domain does not exist (NXDOMAIN). Any other answer, an error, or none within `ms` says nothing. */
export async function doesNotExist(domain: string, resolveNs?: (domain: string) => Promise<unknown>, ms = 1000): Promise<boolean> {
  const resolver = new Resolver({ timeout: ms, tries: 1 });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((r) => (timer = setTimeout(() => r(false), ms)));
  const answer = (resolveNs ?? ((d: string) => resolver.resolveNs(d)))(domain).then(
    () => false,
    (e: { code?: string }) => e?.code === "ENOTFOUND",
  );
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
    resolver.cancel();
  }
}

const defaultDeps = (): RdapDeps => ({
  fetchJson: (url, init, ms) => getJsonStatus(url, init, ms),
  redis: redisConfig() ? redisPipeline : null,
  doesNotExist: (domain) => doesNotExist(domain),
  now: Date.now,
  env: process.env,
});

let bootstrap: { at: number; servers: Map<string, string> } | null = null;
async function verisignServer(tld: string, deps: RdapDeps): Promise<string | null> {
  if (!bootstrap || deps.now() - bootstrap.at > 24 * 3600_000) {
    const { data } = await deps.fetchJson<{ services: [string[], string[]][] }>("https://data.iana.org/rdap/dns.json", { headers: UA }, 4000);
    if (data?.services) {
      const servers = new Map<string, string>();
      for (const [tlds, urls] of data.services) for (const t of tlds) servers.set(t, urls.find((u) => u.startsWith("https")) ?? urls[0]);
      bootstrap = { at: deps.now(), servers };
    }
  }
  const s = bootstrap?.servers.get(tld) ?? null;
  return s && VERISIGN.test(s) ? s.replace(/\/?$/, "/") : null;
}

let gate: Promise<unknown> = Promise.resolve();
let lastStart = 0;
function oneAtATime<T>(fn: () => Promise<T>, now: () => number): Promise<T> {
  const run = gate.then(async () => {
    const wait = lastStart + GAP_MS - now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastStart = now();
    return fn();
  });
  gate = run.catch(() => undefined);
  return run;
}

let local = { day: "", count: 0 };
let loggedDay = "";
let stoppedDay = "";
const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

/** Whether Verisign refused a query today (429 or 403), in this process or, through Redis, in another one. */
async function stopped(deps: RdapDeps): Promise<boolean> {
  const day = dayOf(deps.now());
  if (stoppedDay === day) return true;
  if (!deps.redis) return false;
  try {
    const [v] = await deps.redis([["GET", `mh:rdap:stop:${day}`]]);
    if (v === null || v === undefined) return false;
    stoppedDay = day;
    return true;
  } catch {
    return false;
  }
}

async function stop(deps: RdapDeps) {
  const day = dayOf(deps.now());
  stoppedDay = day;
  console.warn("rdap: refused by the registry, no further query today");
  if (deps.redis) await deps.redis([["SET", `mh:rdap:stop:${day}`, 1, "EX", COUNT_TTL_S]]).catch(() => undefined);
}

/** The quarter of the UTC day, 1 to 4. */
const quarterOf = (now: number) => Math.floor(new Date(now).getUTCHours() / 6) + 1;
/** How much of the day's limit is released by now. */
export const released = (limit: number, now: number) => Math.ceil((limit * quarterOf(now)) / 4);
export const rdapCallerLimit = (limit: number) => Math.max(1, Math.floor(limit * RDAP_CALLER_SHARE));
export const rdapStatsKey = (day: string) => `mh:rdap:stats:${day}`;

/** Adds one to a sum of the day. The sums are for reading only, so a failure changes nothing. */
async function note(what: "asked" | "cached" | "empty" | "share" | "absent", deps: RdapDeps) {
  if (!deps.redis) return;
  const now = deps.now();
  const key = rdapStatsKey(dayOf(now));
  await deps
    .redis([
      ["HINCRBY", key, `q${quarterOf(now)}:${what}`, 1],
      ...(what === "empty" ? [["HSETNX", key, "emptied", new Date(now).toISOString().slice(11, 16)]] : []),
      ["EXPIRE", key, STATS_TTL_S],
    ])
    .catch(() => undefined);
}

/** Adds one to a counter; over the limit it is taken off again, so a refused query uses nothing up. */
async function takeOne(redis: RedisPipeline, key: string, limit: number): Promise<boolean> {
  const [n] = await redis([["INCR", key], ["EXPIRE", key, COUNT_TTL_S]]);
  const c = Number(n);
  if (!Number.isFinite(c) || c < 1) throw new Error("unexpected answer");
  if (c <= limit) return true;
  // If this fails the count stays one too high, never too low.
  await redis([["DECR", key]]).catch(() => undefined);
  return false;
}

/** Counts one query for today and says whether it may be made. */
async function takeQuery(deps: RdapDeps, caller?: string): Promise<boolean> {
  const limit = rdapDailyLimit(deps.env);
  if (limit === 0) return false;
  const now = deps.now();
  const day = dayOf(now);
  if (!deps.redis) {
    if (deps.env.VERCEL) return false;
    if (local.day !== day) local = { day, count: 0 };
    if (local.count >= limit) return false;
    local.count++;
    return true;
  }
  try {
    const mine = caller && `mh:rdap:${day}:c:${createHash("sha256").update(`${caller}|${redisConfig()?.token ?? ""}`).digest("hex").slice(0, 16)}`;
    if (mine && !(await takeOne(deps.redis, mine, rdapCallerLimit(limit)))) {
      await note("share", deps);
      return false;
    }
    if (await takeOne(deps.redis, `mh:rdap:${day}`, released(limit, now))) {
      await note("asked", deps);
      return true;
    }
    if (mine) await deps.redis([["DECR", mine]]).catch(() => undefined);
    await note("empty", deps);
  } catch {
    // Not counted is not queried.
  }
  if (loggedDay !== day) {
    loggedDay = day;
    console.warn("rdap budget: no query left, or it could not be counted");
  }
  return false;
}

async function cached(domain: string, deps: RdapDeps): Promise<Registration | undefined> {
  if (!deps.redis) return undefined;
  try {
    const [v] = await deps.redis([["GET", `mh:rdap:d:${domain}`]]);
    if (typeof v !== "string") return undefined;
    const r = JSON.parse(v) as Registration;
    return r && Array.isArray(r.status) ? r : undefined;
  } catch {
    return undefined;
  }
}

async function store(domain: string, r: Registration, deps: RdapDeps) {
  if (!deps.redis) return;
  try {
    await deps.redis([["SET", `mh:rdap:d:${domain}`, JSON.stringify(r), "EX", CACHE_TTL_S]]);
  } catch {
    // A failed write only costs a repeated query within the limits above.
  }
}

/** The registration values of a registrable (ICANN) domain, within the rules above. `caller`: who asked (the rate limiter's key). */
export async function registration(domain: string, caller?: string, partial: Partial<RdapDeps> = {}): Promise<RegistrationOutcome> {
  const deps = { ...defaultDeps(), ...partial };
  const d = domain.toLowerCase();
  const tld = d.split(".").pop() ?? "";
  if (tld === "de") return { note: "not_applicable", data: null };
  if (rdapMode(deps.env) === "off" || !RDAP_TLDS.has(tld)) return { note: "not_queried", data: null };
  const hit = await cached(d, deps);
  if (hit) {
    await note("cached", deps);
    return { note: "queried", data: hit };
  }
  const server = await verisignServer(tld, deps);
  if (!server || (await stopped(deps))) return { note: "not_queried", data: null };
  if (await deps.doesNotExist(d)) {
    await note("absent", deps);
    return { note: "not_queried", data: null };
  }
  if (!(await takeQuery(deps, caller))) return { note: "not_queried", data: null };
  const { status, data: raw } = await oneAtATime(async () => {
    // Another query may have been refused while this one waited at the gate.
    if (stoppedDay === dayOf(deps.now())) return { status: null, data: null };
    return deps.fetchJson<RdapDomain>(`${server}domain/${encodeURIComponent(d)}`, { headers: UA, redirect: "error" }, 5000);
  }, deps.now);
  if (status === 429 || status === 403) {
    await stop(deps);
    return { note: "not_queried", data: null };
  }
  if (!raw) return { note: "queried", data: null };
  const r = toRegistration(raw);
  await store(d, r, deps);
  return { note: "queried", data: r };
}

/** For tests: forget the bootstrap, the gate and the local count. */
export function resetRdapState() {
  bootstrap = null;
  gate = Promise.resolve();
  lastStart = 0;
  local = { day: "", count: 0 };
  loggedDay = "";
  stoppedDay = "";
}
