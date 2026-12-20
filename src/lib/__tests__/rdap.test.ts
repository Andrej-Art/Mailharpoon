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

/** A fetch stand-in that records the URLs, and a Redis stand-in that keeps values and counters. */
function deps(over: Partial<RdapDeps> & { bootstrap?: unknown } = {}) {
  const urls: { url: string; at: number }[] = [];
  const inits: { url: string; redirect?: string }[] = [];
  const kv = new Map<string, string | number>();
  const redis = async (cmds: RedisCmd[]) =>
    cmds.map(([op, key, v]) => {
      const k = String(key);
      if (op === "INCR") kv.set(k, Number(kv.get(k) ?? 0) + 1);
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
    now: Date.now,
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
    expect(rdapDailyLimit({ RDAP_DAILY_LIMIT: "-1" })).toBe(DEFAULT_RDAP_DAILY_LIMIT);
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
    expect(await registration("beispiel.de", t.d)).toEqual({ note: "not_applicable", data: null });
    expect(t.urls).toHaveLength(0);
  });

  it("other endings: no query, no rdap.org, not queried", async () => {
    const t = deps();
    for (const d of ["beispiel.org", "beispiel.dev", "beispiel.casa", "beispiel.io"]) expect((await registration(d, t.d)).note).toBe("not_queried");
    expect(t.urls).toHaveLength(0);
  });

  it(".com: queries Verisign from the bootstrap and caches the derived values", async () => {
    const t = deps();
    const a = await registration("Example.com", t.d);
    expect(a.note).toBe("queried");
    expect(a.data?.registeredAt).toBe("2020-01-01T00:00:00Z");
    expect(t.rdapUrls().map((u) => u.url)).toEqual(["https://rdap.verisign.com/com/v1/domain/example.com"]);
    expect(JSON.parse(String(t.kv.get("mh:rdap:d:example.com")))).toEqual(toRegistration(ANSWER));
    const b = await registration("example.com", t.d);
    expect(b).toEqual(a);
    expect(t.rdapUrls()).toHaveLength(1);
  });

  it("no query when the bootstrap does not name Verisign, never rdap.org", async () => {
    const t = deps({ bootstrap: { services: [[["com"], ["https://rdap.example.org/"]]] } });
    expect((await registration("example.com", t.d)).note).toBe("not_queried");
    expect(t.rdapUrls()).toHaveLength(0);
    resetRdapState();
    const u = deps({ bootstrap: null });
    expect((await registration("example.com", u.d)).note).toBe("not_queried");
    expect(u.urls.some((x) => x.url.includes("rdap.org"))).toBe(false);
  });

  it("stops at the daily limit, counted in Redis", async () => {
    const t = deps({ env: { RDAP_DAILY_LIMIT: "2" } });
    const notes = [];
    for (const d of ["a1.com", "a2.com", "a3.com"]) notes.push((await registration(d, t.d)).note);
    expect(notes).toEqual(["queried", "queried", "not_queried"]);
    expect(t.rdapUrls()).toHaveLength(2);
  }, 10_000);

  it("without Redis on Vercel an instance gets a twentieth of the limit", async () => {
    const t = deps({ redis: null, env: { RDAP_DAILY_LIMIT: "20", VERCEL: "1" } });
    expect((await registration("b1.com", t.d)).note).toBe("queried");
    expect((await registration("b2.com", t.d)).note).toBe("not_queried");
  });

  it("MH_RDAP=off and a limit of 0 query nothing", async () => {
    for (const env of [{ MH_RDAP: "off" }, { RDAP_DAILY_LIMIT: "0" }]) {
      const t = deps({ env });
      expect((await registration("example.net", t.d)).note).toBe("not_queried");
      expect(t.rdapUrls()).toHaveLength(0);
      resetRdapState();
    }
  });

  it("queries one at a time, at least two seconds apart, and refuses redirects", async () => {
    const t = deps();
    await Promise.all(["c1.com", "c2.net", "c3.com"].map((d) => registration(d, t.d)));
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
      expect((await registration("d1.com", t.d)).note).toBe("not_queried");
      expect([...t.kv.keys()].some((k) => k.startsWith("mh:rdap:stop:"))).toBe(true);
      expect((await registration("d2.com", t.d)).note).toBe("not_queried");
      expect(domainCalls).toBe(1);
      // Another instance sees the stop through Redis.
      resetRdapState();
      expect((await registration("d3.net", t.d)).note).toBe("not_queried");
      expect(domainCalls).toBe(1);
      // The next UTC day queries again.
      resetRdapState();
      const t2 = deps({ redis: t.d.redis, now: () => Date.now() + 86_400_000 });
      expect((await registration("d4.com", t2.d)).note).toBe("queried");
      resetRdapState();
    }
  }, 15_000);
});
