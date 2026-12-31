import { afterEach, describe, expect, it } from "vitest";
import type { RedisCmd } from "@/lib/redis";
import { DEFAULT_RDAP_DAILY_LIMIT, rdapDailyLimit, rdapMode, registration, resetRdapState, toRegistration, type RdapDeps } from "@/lib/rdap";

const BOOTSTRAP = { services: [[["com"], ["https://rdap.verisign.com/com/v1/"]], [["net"], ["https://rdap.verisign.com/net/v1/"]], [["org"], ["https://rdap.publicinterestregistry.org/rdap/"]]] };
const ANSWER: Parameters<typeof toRegistration>[0] & { notices: unknown[] } = {
  events: [{ eventAction: "registration", eventDate: "2020-01-01T00:00:00Z" }, { eventAction: "expiration", eventDate: "2030-01-01T00:00:00Z" }],
  status: ["client transfer prohibited"],
  entities: [{ roles: ["registrar"], vcardArray: ["vcard", [["fn", {}, "text", "Example Registrar"]]] }],
  notices: [{ title: "Terms of Use" }],
};

const DAY = new Date().toISOString().slice(0, 10);
/** The clock runs, from 18:00 UTC of today on: the whole limit is released. */
const started = Date.now();
const at = (time: string) => () => Date.parse(`${DAY}T${time}:00Z`) + (Date.now() - started);
const evening = at("18:00");

/** A fetch stand-in that records the URLs, and a Redis stand-in that keeps values and counters. */
function deps(over: Partial<RdapDeps> & { bootstrap?: unknown } = {}) {
  const urls: { url: string; at: number }[] = [];
  const inits: { url: string; redirect?: string }[] = [];
  const kv = new Map<string, string | number>();
  const redis = async (cmds: RedisCmd[]) =>
    cmds.map(([op, key, v, w]) => {
      const k = op === "HINCRBY" || op === "HSETNX" ? `${key} ${v}` : String(key);
      if (op === "INCR") kv.set(k, Number(kv.get(k) ?? 0) + 1);
      if (op === "DECR") kv.set(k, Number(kv.get(k) ?? 0) - 1);
      if (op === "HINCRBY") kv.set(k, Number(kv.get(k) ?? 0) + Number(w));
      if (op === "HSETNX" && !kv.has(k)) kv.set(k, String(w));
      if (op === "SET") kv.set(k, String(v));
      return op === "EXPIRE" ? 1 : kv.get(k) ?? null;
    });
  const d: RdapDeps = {
    fetchJson: async <T,>(url: string, init: RequestInit) => {
      urls.push({ url, at: Date.now() });
      inits.push({ url, redirect: init.redirect });
      return { status: 200, data: (url.includes("data.iana.org") ? ("bootstrap" in over ? over.bootstrap : BOOTSTRAP) : ANSWER) as T };
    },
    redis,
    now: evening,
    env: {},
    ...over,
  };
  const rdapUrls = () => urls.filter((u) => u.url.includes("/domain/"));
  return { d, urls, rdapUrls, kv, inits };
}

afterEach(() => resetRdapState());

describe("RDAP within the registries' terms", () => {
  it("reads MH_RDAP and RDAP_DAILY_LIMIT", () => {
    expect(rdapMode({})).toBe("comnet");
    expect(rdapMode({ MH_RDAP: "comnet" })).toBe("comnet");
    expect(rdapMode({ MH_RDAP: "off" })).toBe("off");
    expect(rdapMode({ MH_RDAP: "all" })).toBe("off");
    expect(rdapDailyLimit({})).toBe(DEFAULT_RDAP_DAILY_LIMIT);
    expect(rdapDailyLimit({ RDAP_DAILY_LIMIT: "50" })).toBe(50);
    expect(rdapDailyLimit({ RDAP_DAILY_LIMIT: "-1" })).toBe(0);
    expect(rdapDailyLimit({ RDAP_DAILY_LIMIT: "2OO" })).toBe(0);
  });

  it("keeps only derived values of an answer", () => {
    expect(toRegistration(ANSWER)).toEqual({ registeredAt: "2020-01-01T00:00:00Z", expiresAt: "2030-01-01T00:00:00Z", status: ["client transfer prohibited"], registrar: "Example Registrar" });
  });

  it("cuts long registrar names and status entries", () => {
    const r = toRegistration({ status: ["x".repeat(100)], entities: [{ roles: ["registrar"], vcardArray: ["vcard", [["fn", {}, "text", "y".repeat(300)]]] }] });
    expect(r.status[0]).toHaveLength(64);
    expect(r.registrar).toHaveLength(120);
  });

  it(".de: no query, not applicable", async () => {
    const t = deps();
    expect(await registration("beispiel.de", undefined, t.d)).toEqual({ note: "not_applicable", data: null });
    expect(t.urls).toHaveLength(0);
  });

  it("other endings: no query, no rdap.org, not queried", async () => {
    const t = deps();
    for (const d of ["beispiel.org", "beispiel.dev", "beispiel.casa", "beispiel.io"]) expect((await registration(d, undefined, t.d)).note).toBe("not_queried");
    expect(t.urls).toHaveLength(0);
  });

  it(".com: queries Verisign from the bootstrap and caches the derived values", async () => {
    const t = deps();
    const a = await registration("Example.com", undefined, t.d);
    expect(a.note).toBe("queried");
    expect(a.data?.registeredAt).toBe("2020-01-01T00:00:00Z");
    expect(t.rdapUrls().map((u) => u.url)).toEqual(["https://rdap.verisign.com/com/v1/domain/example.com"]);
    expect(JSON.parse(String(t.kv.get("mh:rdap:d:example.com")))).toEqual(toRegistration(ANSWER));
    const b = await registration("example.com", undefined, t.d);
    expect(b).toEqual(a);
    expect(t.rdapUrls()).toHaveLength(1);
  });

  it("no query when the bootstrap does not name Verisign, never rdap.org", async () => {
    const t = deps({ bootstrap: { services: [[["com"], ["https://rdap.example.org/"]]] } });
    expect((await registration("example.com", undefined, t.d)).note).toBe("not_queried");
    expect(t.rdapUrls()).toHaveLength(0);
    resetRdapState();
    const u = deps({ bootstrap: null });
    expect((await registration("example.com", undefined, u.d)).note).toBe("not_queried");
    expect(u.urls.some((x) => x.url.includes("rdap.org"))).toBe(false);
  });

  it("stops at the daily limit, counted in Redis", async () => {
    const t = deps({ env: { RDAP_DAILY_LIMIT: "2" } });
    const notes = [];
    for (const d of ["a1.com", "a2.com", "a3.com"]) notes.push((await registration(d, undefined, t.d)).note);
    expect(notes).toEqual(["queried", "queried", "not_queried"]);
    expect(t.rdapUrls()).toHaveLength(2);
  }, 10_000);

  it("on Vercel queries nothing while Redis is missing or fails; elsewhere the process counts for itself", async () => {
    const failing = async () => {
      throw new Error("down");
    };
    for (const redis of [null, failing]) {
      const t = deps({ redis, env: { VERCEL: "1" } });
      expect((await registration("b1.com", undefined, t.d)).note).toBe("not_queried");
      expect(t.rdapUrls()).toHaveLength(0);
      resetRdapState();
    }
    const t = deps({ redis: null, env: { RDAP_DAILY_LIMIT: "1" }, now: at("00:01") });
    expect((await registration("b1.com", undefined, t.d)).note).toBe("queried");
    expect((await registration("b2.com", undefined, t.d)).note).toBe("not_queried");
  });

  it("releases a quarter of the limit every six hours and keeps what is not used", async () => {
    let time = "05:59";
    const t = deps({ env: { RDAP_DAILY_LIMIT: "4" }, now: () => at(time)() });
    const ask = async (...domains: string[]) => {
      const out = [];
      for (const d of domains) out.push((await registration(d, undefined, t.d)).note === "queried");
      return out;
    };
    expect(await ask("e1.com", "e2.com", "e3.com", "e4.com")).toEqual([true, false, false, false]);
    // The refused ones used nothing up: the second quarter has its whole part.
    expect(t.kv.get(`mh:rdap:${DAY}`)).toBe(1);
    time = "06:00";
    expect(await ask("e5.com", "e6.com")).toEqual([true, false]);
    time = "18:00"; // the third quarter used nothing
    expect(await ask("e7.com", "e8.com", "e9.com")).toEqual([true, true, false]);
    expect(t.rdapUrls()).toHaveLength(4);
  }, 20_000);

  it("never makes more queries than the limit, also when many ask at once", async () => {
    const t = deps({ env: { RDAP_DAILY_LIMIT: "3" } });
    const notes = await Promise.all(Array.from({ length: 12 }, (_, i) => registration(`f${i}.com`, undefined, t.d)));
    expect(notes.filter((x) => x.note === "queried")).toHaveLength(3);
    expect(t.rdapUrls()).toHaveLength(3);
    expect(t.kv.get(`mh:rdap:${DAY}`)).toBe(3);
  }, 20_000);

  it("gives one caller a tenth of the limit and leaves the rest to others", async () => {
    const t = deps({ env: { RDAP_DAILY_LIMIT: "10" } });
    expect((await registration("g1.com", "one", t.d)).note).toBe("queried");
    expect((await registration("g2.com", "one", t.d)).note).toBe("not_queried");
    expect((await registration("g2.com", "two", t.d)).note).toBe("queried");
    const callers = [...t.kv.keys()].filter((k) => k.includes(":c:"));
    expect(callers).toHaveLength(2);
    for (const k of callers) expect(k).toMatch(/^mh:rdap:\d{4}-\d\d-\d\d:c:[0-9a-f]{16}$/);
  }, 10_000);

  it("keeps sums per day without a domain or a caller", async () => {
    const t = deps({ env: { RDAP_DAILY_LIMIT: "2" }, now: at("13:07") });
    for (const d of ["h1.com", "h1.com", "h2.com", "h3.com"]) await registration(d, `caller of ${d}`, t.d);
    const stats = Object.fromEntries([...t.kv].filter(([k]) => k.startsWith("mh:rdap:stats:")).map(([k, v]) => [k.slice(`mh:rdap:stats:${DAY} `.length), v]));
    expect(stats).toEqual({ "q3:asked": 2, "q3:cached": 1, "q3:day": 1, emptied: "13:07" });
  }, 10_000);

  it("counts apart why a link went without an answer", async () => {
    const sums = (t: ReturnType<typeof deps>) => [...t.kv].filter(([k]) => k.startsWith("mh:rdap:stats:")).map(([k, v]) => `${k.split(" ")[1]} ${v}`);
    const quarter = deps({ env: { RDAP_DAILY_LIMIT: "1" }, now: at("00:30") });
    quarter.kv.set(`mh:rdap:${DAY}`, 1);
    await registration("i1.com", undefined, quarter.d);
    expect(sums(quarter)).toEqual(["q1:day 1", "emptied 00:30"]);
    const early = deps({ env: { RDAP_DAILY_LIMIT: "4" }, now: at("00:30") });
    early.kv.set(`mh:rdap:${DAY}`, 1);
    await registration("i2.com", undefined, early.d);
    expect(sums(early)).toEqual(["q1:quarter 1", "emptied 00:30"]);
    const share = deps({ env: { RDAP_DAILY_LIMIT: "4" } });
    await registration("i3.com", "one", share.d);
    await registration("i4.com", "one", share.d);
    expect(sums(share)).toEqual(["q4:asked 1", "q4:share 1"]);
    for (const [status, sum] of [[500, ["q4:asked 1", "q4:failed 1"]], [null, ["q4:asked 1", "q4:failed 1"]], [404, ["q4:asked 1"]], [429, ["q4:asked 1", "q4:stopped 1"]]] as const) {
      resetRdapState();
      const t = deps();
      t.d.fetchJson = async <T,>(url: string) => (url.includes("data.iana.org") ? { status: 200, data: BOOTSTRAP as T } : { status, data: null });
      await registration("i5.com", undefined, t.d);
      if (status === 429) await registration("i6.com", undefined, t.d);
      expect(sums(t), String(status)).toEqual(sum);
    }
  }, 20_000);

  it("MH_RDAP=off and a limit of 0 query nothing", async () => {
    for (const env of [{ MH_RDAP: "off" }, { RDAP_DAILY_LIMIT: "0" }]) {
      const t = deps({ env });
      expect((await registration("example.net", undefined, t.d)).note).toBe("not_queried");
      expect(t.rdapUrls()).toHaveLength(0);
      resetRdapState();
    }
  });

  it("queries one at a time, at least two seconds apart, and refuses redirects", async () => {
    const t = deps();
    await Promise.all(["c1.com", "c2.net", "c3.com"].map((d) => registration(d, undefined, t.d)));
    const at = t.rdapUrls().map((u) => u.at);
    expect(at).toHaveLength(3);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(1990);
    expect(t.inits.filter((x) => x.url.includes("/domain/")).every((x) => x.redirect === "error")).toBe(true);
  }, 15_000);

  it("after a 429 or 403 from Verisign makes no further query that UTC day", async () => {
    for (const code of [429, 403]) {
      const t = deps();
      let domainCalls = 0;
      t.d.fetchJson = async <T,>(url: string) => {
        if (url.includes("data.iana.org")) return { status: 200, data: BOOTSTRAP as T };
        domainCalls++;
        return { status: code, data: null };
      };
      expect((await registration("d1.com", undefined, t.d)).note).toBe("not_queried");
      expect([...t.kv.keys()].some((k) => k.startsWith("mh:rdap:stop:"))).toBe(true);
      expect((await registration("d2.com", undefined, t.d)).note).toBe("not_queried");
      expect(domainCalls).toBe(1);
      // Another instance sees the stop through Redis.
      resetRdapState();
      expect((await registration("d3.net", undefined, t.d)).note).toBe("not_queried");
      expect(domainCalls).toBe(1);
      // The next UTC day queries again.
      resetRdapState();
      const t2 = deps({ redis: t.d.redis, now: () => evening() + 86_400_000 });
      expect((await registration("d4.com", undefined, t2.d)).note).toBe("queried");
      resetRdapState();
    }
  }, 15_000);
});
