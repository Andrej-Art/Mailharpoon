// Country and network of a destination server's IP address, from ipwho.is, within its terms (legal
// review hq#58: commercial use allowed, 1,000 requests a day per outgoing IP).
//
// - Each answer is kept for 7 days per IP address (Redis in the hosted service, otherwise in memory),
//   and only the derived values: country, country code, ASN and network name (cut to 120 characters).
// - On HTTP 429 there is no retry: no further request for the rest of the UTC day (Vercel and the
//   GitHub runners share outgoing addresses, so retrying would only hit the limit again).
//
// Keys, without personal data: mh:ip:<address> (7 days), mh:ipwho:stop:<YYYY-MM-DD> (2 days).
import { getJsonStatus } from "@/lib/net/safe-fetch";
import { redisConfig, redisPipeline, type RedisPipeline } from "@/lib/redis";

export interface IpOwner {
  org: string | null;
  asn: string | null;
  country: string | null;
  countryCode: string | null;
}

export interface IpInfoDeps {
  fetchJson: (url: string, ms: number) => Promise<{ status: number | null; data: unknown }>;
  redis: RedisPipeline | null;
  now: () => number;
}

const CACHE_TTL_S = 7 * 86_400;
const STOP_TTL_S = 2 * 86_400;
const MEMORY_MAX = 2000;

const defaultDeps = (): IpInfoDeps => ({
  fetchJson: (url, ms) => getJsonStatus(url, { redirect: "error" }, ms),
  redis: redisConfig() ? redisPipeline : null,
  now: Date.now,
});

const memory = new Map<string, { at: number; v: IpOwner | null }>();
let stoppedDay = "";
let gate: Promise<unknown> = Promise.resolve();

function oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  const run = gate.then(fn);
  gate = run.catch(() => undefined);
  return run;
}

function remember(ip: string, at: number, v: IpOwner) {
  memory.delete(ip);
  if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value!);
  memory.set(ip, { at, v });
}

const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

/** Only the derived values of an ipwho.is answer, or null when it reports no success. */
export function toIpOwner(a: unknown): IpOwner | null {
  const r = a as { success?: boolean; country?: unknown; country_code?: unknown; connection?: { asn?: unknown; org?: unknown; isp?: unknown } } | null;
  if (!r || r.success !== true) return null;
  const str = (v: unknown, n: number) => (typeof v === "string" && v ? v.slice(0, n) : null);
  const org = str(r.connection?.org, 120) ?? str(r.connection?.isp, 120);
  const asn = typeof r.connection?.asn === "number" && Number.isInteger(r.connection.asn) ? `AS${r.connection.asn}` : null;
  return { org, asn, country: str(r.country, 80), countryCode: str(r.country_code, 2) };
}

/** Country and network of a public IP address, or null (unknown, refused, or stopped for the day). */
export async function ipOwner(ip: string, partial: Partial<IpInfoDeps> = {}): Promise<IpOwner | null> {
  const deps = { ...defaultDeps(), ...partial };
  const now = deps.now();
  const day = dayOf(now);

  const mem = memory.get(ip);
  if (mem && now - mem.at < CACHE_TTL_S * 1000) return mem.v;
  if (stoppedDay === day) return null;

  if (deps.redis) {
    try {
      const [cached, stop] = await deps.redis([["GET", `mh:ip:${ip}`], ["GET", `mh:ipwho:stop:${day}`]]);
      if (stop) {
        stoppedDay = day;
        return null;
      }
      if (typeof cached === "string") {
        // The time of the lookup travels with the value, so a copy in memory never outlives the 7 days.
        const c = JSON.parse(cached) as { at?: number; v?: IpOwner };
        if (c.v && typeof c.at === "number" && now - c.at < CACHE_TTL_S * 1000) {
          remember(ip, c.at, c.v);
          return c.v;
        }
      }
    } catch {
      // Without Redis the memory cache and the in-process stop still apply.
    }
  }

  // One request at a time per process; one that waited behind a 429 is not sent.
  const { status, data } = await oneAtATime(() =>
    stoppedDay === day ? Promise.resolve({ status: null, data: null }) : deps.fetchJson(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country,country_code,connection`, 3000),
  );
  if (status === 429) {
    stoppedDay = day;
    console.warn("ipwho.is: limit reached, no further request today");
    if (deps.redis) await deps.redis([["SET", `mh:ipwho:stop:${day}`, 1, "EX", STOP_TTL_S]]).catch(() => undefined);
    return null;
  }
  const v = status === 200 ? toIpOwner(data) : null;
  if (v) {
    remember(ip, now, v);
    if (deps.redis) await deps.redis([["SET", `mh:ip:${ip}`, JSON.stringify({ at: now, v }), "EX", CACHE_TTL_S]]).catch(() => undefined);
  }
  return v;
}

/** For tests: forget the memory cache and the stop. */
export function resetIpInfoState() {
  memory.clear();
  stoppedDay = "";
  gate = Promise.resolve();
}
