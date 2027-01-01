import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createKey, isManagedKey, keyUsage, listKeys, lookupKey, revokeKey, updateKey } from "@/lib/mcp/keys";
import { takeCheck, WINDOW_MS, type Caller } from "@/lib/mcp/limits";
import type { AgentVerdict } from "@/lib/mcp/agent-verdict";
import type { RedisCmd, RedisPipeline } from "@/lib/redis";

// These tests are about keys, quotas and limits, not about the checks. The real check pulls in the
// analyzers and several megabytes of model data, whose first import took 2 s alone and more than
// the 5 s test timeout under load. A fixed verdict keeps the route tests fast and deterministic; the
// checks themselves are tested in mcp.test.ts.
vi.mock("@/lib/mcp/check", () => {
  const verdict: AgentVerdict & { duration_ms: number; engine_version: string } = {
    decision: "deny", score: 97, verdict: "dangerous", confidence: "high", summary: "Stub verdict.", reasons: [], depth: "fast",
    complete: true, needs_deep_check: false, checked_url: "https://dhl-paket-zustellung.top/track", final_url: null,
    domain: "dhl-paket-zustellung.top", page_requests: [], intent_conflict: [], checks_skipped: [], lists_checked: [], duration_ms: 1, engine_version: "test",
  };
  return { ENGINE_VERSION: "test", checkUrl: async () => verdict, checkMessage: async () => { throw new Error("not used here"); } };
});
// Lets a test choose the random bytes of a new key's secret (24 bytes), to make edge cases certain.
const secretBytes = vi.hoisted(() => ({ next: null as Buffer | null }));
vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  const randomBytes = (size: number) => {
    const forced = secretBytes.next;
    if (forced && size === forced.length) {
      secretBytes.next = null;
      return Buffer.from(forced);
    }
    return actual.randomBytes(size);
  };
  return { ...actual, default: { ...actual, randomBytes }, randomBytes };
});
// after() works only inside a request that Next.js serves. The route's callback is kept, so a test can run it.
const afterResponse = vi.hoisted(() => [] as (() => Promise<void>)[]);
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<object>()), after: (f: () => Promise<void>) => void afterResponse.push(f) }));
const browser = vi.hoisted(() => ({ closed: () => Promise.resolve() }));
vi.mock("@/lib/analyzers/render", () => ({ browserChecksClosed: () => browser.closed() }));
vi.mock("@/lib/scan-message", () => ({ EmptyMessageError: class EmptyMessageError extends Error {} }));

/** Enough of Redis for keys and limits; expiries are accepted and ignored. */
function fakeRedis() {
  const kv = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const sets = new Map<string, Set<string>>();
  const hash = (k: string) => hashes.get(k) ?? hashes.set(k, new Map()).get(k)!;
  const set = (k: string) => sets.get(k) ?? sets.set(k, new Set()).get(k)!;
  let down = false;
  const run = ([cmd, ...a]: RedisCmd): unknown => {
    const [k, ...r] = a.map(String);
    switch (String(cmd).toUpperCase()) {
      case "INCR": {
        const n = Number(kv.get(k) ?? 0) + 1;
        kv.set(k, String(n));
        return n;
      }
      case "PEXPIRE":
      case "EXPIRE":
        return 1;
      case "HINCRBY": {
        const h = hash(k);
        const n = Number(h.get(r[0]) ?? 0) + Number(r[1]);
        h.set(r[0], String(n));
        return n;
      }
      case "HGET":
        return hashes.get(k)?.get(r[0]) ?? null;
      case "HGETALL":
        return [...(hashes.get(k) ?? [])].flat();
      case "HSET":
        for (let i = 0; i < r.length; i += 2) hash(k).set(r[i], r[i + 1]);
        return r.length / 2;
      case "SADD":
        r.forEach((v) => set(k).add(v));
        return r.length;
      case "SREM":
        r.forEach((v) => sets.get(k)?.delete(v));
        return 1;
      case "SMEMBERS":
        return [...(sets.get(k) ?? [])];
      case "EXISTS":
        return hashes.has(k) || kv.has(k) ? 1 : 0;
      case "DEL":
        return (hashes.delete(k) ? 1 : 0) + (kv.delete(k) ? 1 : 0);
      default:
        throw new Error(`fake redis: ${cmd}`);
    }
  };
  const pipeline: RedisPipeline = async (cmds) => {
    if (down) throw new Error("redis 503");
    return cmds.map(run);
  };
  return { pipeline, hashes, setDown: (v: boolean) => (down = v) };
}

const NOW = Date.UTC(2026, 11, 12, 10, 3);

describe("MCP API keys", () => {
  it("creates a key, stores only its hash and finds it again", async () => {
    const r = fakeRedis();
    const { record, key } = await createKey(r.pipeline, { name: "Acme", quota: { deep: 100 } }, NOW);
    expect(isManagedKey(key)).toBe(true);
    expect(key.startsWith(`mh_live_${record.id}_`)).toBe(true);
    const stored = [...r.hashes.get(`mh:mcp:key:${record.id}`)!.values()].join(" ");
    // The secret is base64url and can itself contain "_", so it is cut off by length, not split.
    const secret = key.slice(`mh_live_${record.id}_`.length);
    expect(secret).toHaveLength(32);
    expect(stored).not.toContain(secret);
    expect(await lookupKey(r.pipeline, key)).toMatchObject({ id: record.id, name: "Acme", quota: { deep: 100, fast: 0 } });
    expect((await listKeys(r.pipeline)).map((k) => k.id)).toEqual([record.id]);
  });

  it("handles a secret made only of underscores, the separator of the key format", async () => {
    const r = fakeRedis();
    secretBytes.next = Buffer.alloc(24, 0xff); // base64url of 0xff… is "_" throughout
    const { record, key } = await createKey(r.pipeline, { name: "Acme" }, NOW);
    expect(key).toBe(`mh_live_${record.id}_${"_".repeat(32)}`);
    expect(isManagedKey(key)).toBe(true);
    expect(await lookupKey(r.pipeline, key)).toMatchObject({ id: record.id });
    // One underscore more or less is another key.
    expect(await lookupKey(r.pipeline, `${key}_`)).toBeNull();
    expect(await lookupKey(r.pipeline, key.slice(0, -1))).toBeNull();
  });

  it("refuses wrong, disabled and revoked keys", async () => {
    const r = fakeRedis();
    const { record, key } = await createKey(r.pipeline, { name: "Acme" });
    expect(await lookupKey(r.pipeline, key.slice(0, -1) + (key.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(await lookupKey(r.pipeline, "mh_live_00000000_" + "x".repeat(32))).toBeNull();
    expect(await lookupKey(r.pipeline, "not-a-key")).toBeNull();
    await updateKey(r.pipeline, record.id, { disabled: true });
    expect(await lookupKey(r.pipeline, key)).toBeNull();
    await updateKey(r.pipeline, record.id, { disabled: false });
    expect(await lookupKey(r.pipeline, key)).not.toBeNull();
    expect(await updateKey(r.pipeline, "ffffffff", { disabled: true })).toBe(false);
    expect(await revokeKey(r.pipeline, record.id)).toBe(true);
    expect(await lookupKey(r.pipeline, key)).toBeNull();
    expect(await listKeys(r.pipeline)).toEqual([]);
  });
});

describe("MCP limits", () => {
  const anon: Caller = { id: "ip:203.0.113.7", limit: { deep: 2, fast: 5 } };

  it("shares a fixed window across instances through Redis and frees it in the next window", async () => {
    const r = fakeRedis();
    expect((await takeCheck(r.pipeline, anon, "deep", NOW)).ok).toBe(true);
    expect((await takeCheck(r.pipeline, anon, "message", NOW)).ok).toBe(true);
    const third = await takeCheck(r.pipeline, anon, "deep", NOW);
    expect(third).toMatchObject({ ok: false, reason: "rate" });
    expect(third.ok === false && third.retryAfter).toBe(7 * 60);
    // The fast bucket is separate, and a new window starts fresh.
    expect((await takeCheck(r.pipeline, anon, "fast", NOW)).ok).toBe(true);
    expect((await takeCheck(r.pipeline, anon, "deep", NOW + WINDOW_MS)).ok).toBe(true);
    // Only accepted checks count as usage.
    expect(await keyUsage(r.pipeline, "all", "2026-12")).toEqual({ deep: 2, message: 1, fast: 1 });
  });

  it("enforces a key's monthly quota over deep and message checks until the month ends", async () => {
    const r = fakeRedis();
    const caller: Caller = { id: "key:abc", keyId: "abc", limit: { deep: 100, fast: 100 }, quota: { deep: 3, fast: 0 } };
    for (const kind of ["deep", "message", "deep"] as const) expect((await takeCheck(r.pipeline, caller, kind, NOW)).ok).toBe(true);
    const over = await takeCheck(r.pipeline, caller, "message", NOW);
    expect(over).toMatchObject({ ok: false, reason: "quota" });
    expect(over.ok === false && over.retryAfter).toBe((Date.UTC(2027, 0, 1) - NOW) / 1000);
    expect((await takeCheck(r.pipeline, caller, "fast", NOW)).ok).toBe(true); // fast quota 0 = unlimited
    expect(await keyUsage(r.pipeline, "abc", "2026-12")).toEqual({ deep: 2, message: 1, fast: 1 });
    expect((await takeCheck(r.pipeline, caller, "deep", Date.UTC(2027, 0, 1, 0, 1))).ok).toBe(true);
  });

  it("falls back to the per-instance limiter when Redis fails", async () => {
    const r = fakeRedis();
    r.setDown(true);
    const caller: Caller = { id: "ip:198.51.100.9", limit: { deep: 1, fast: 1 } };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await takeCheck(r.pipeline, caller, "deep", NOW)).ok).toBe(true);
    expect(await takeCheck(r.pipeline, caller, "deep", NOW)).toMatchObject({ ok: false, reason: "rate" });
    expect((await takeCheck(null, { ...caller, id: "ip:198.51.100.10" }, "fast", NOW)).ok).toBe(true);
  });
});

describe("MCP route access", () => {
  // The first import of the route transforms the MCP SDK and the route's own modules. That is
  // setup, not part of any one test; afterwards each test re-imports from the transform cache.
  beforeAll(async () => {
    await import("@/app/api/mcp/route");
    // Each test loads the route afresh with its own environment.
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  /** Loads the route with the given env and the fake Redis behind the Upstash REST URL. */
  async function route(env: Record<string, string>, r = fakeRedis()) {
    for (const [k, v] of Object.entries({ KV_REST_API_URL: "https://redis.test", KV_REST_API_TOKEN: "t", ...env })) vi.stubEnv(k, v);
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === "https://redis.test/pipeline") {
        const out = await r.pipeline(JSON.parse(String(init?.body)));
        return Response.json(out.map((result) => ({ result })));
      }
      return realFetch(input, init);
    });
    const mod = await import("@/app/api/mcp/route");
    return { serve: mod.POST, redis: r };
  }

  async function connect(serve: (req: Request) => Promise<Response>, token?: string) {
    const client = new Client({ name: "test", version: "1" });
    const transport = new StreamableHTTPClientTransport(new URL("http://mcp.test/api/mcp"), {
      fetch: (input, init) => {
        const req = new Request(input, init);
        if (token) req.headers.set("authorization", `Bearer ${token}`);
        req.headers.set("x-real-ip", "203.0.113.50");
        return serve(req);
      },
    });
    await client.connect(transport);
    return client;
  }

  const fastCheck = (client: Client) =>
    client.callTool({ name: "check_url", arguments: { url: "https://dhl-paket-zustellung.top/track", depth: "fast", language: "de" } });

  it("serves a managed key, counts its usage and refuses it once the quota is used up", async () => {
    const r = fakeRedis();
    const { record, key } = await createKey(r.pipeline, { name: "Acme", quota: { fast: 1 } });
    const { serve } = await route({ MCP_REQUIRE_KEY: "1" }, r);
    const client = await connect(serve, key);
    const first = await fastCheck(client);
    expect(first.isError).toBeFalsy();
    expect((first.structuredContent as { decision: string }).decision).toBe("deny");
    const second = await fastCheck(client);
    expect(second.isError).toBe(true);
    expect(JSON.stringify(second.content)).toContain("Monatskontingent");
    expect((await keyUsage(r.pipeline, record.id, new Date().toISOString().slice(0, 7))).fast).toBe(1);
    await client.close();
  });

  it("refuses requests that carry an Origin header before it looks at the key, and serves those without one", async () => {
    const r = fakeRedis();
    const { key } = await createKey(r.pipeline, { name: "Acme" });
    const { serve } = await route({ MCP_REQUIRE_KEY: "1" }, r);
    const asked = vi.spyOn(r, "pipeline");
    const send = (origin: string | null, method = "POST") =>
      serve(
        new Request("https://mailharpoon.test/api/mcp", {
          method,
          headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${key}`, ...(origin === null ? {} : { origin }) },
          ...(method === "POST" ? { body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) } : {}),
        }),
      );
    for (const origin of ["https://other.example", "https://mailharpoon.test", "http://localhost:3000", "null", "not an origin"]) {
      expect((await send(origin)).status, origin).toBe(403);
      expect((await send(origin, "GET")).status, `GET ${origin}`).toBe(403);
    }
    expect(asked).not.toHaveBeenCalled();
    expect((await send(null)).status).toBe(200);
    expect(asked).toHaveBeenCalled();
  });

  it("keeps the function alive until the browser checks have closed", async () => {
    const { serve } = await route({});
    afterResponse.length = 0;
    let close = () => {};
    browser.closed = () => new Promise<void>((resolve) => (close = resolve));
    const client = await connect(serve);
    await client.close();
    expect(afterResponse.length).toBeGreaterThan(0);
    let over = false;
    const waiting = afterResponse[0]().then(() => (over = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(over).toBe(false);
    close();
    await waiting;
    browser.closed = () => Promise.resolve();
  });

  it("answers 401 without a key when one is required, and for unknown or disabled keys", async () => {
    const r = fakeRedis();
    const { record, key } = await createKey(r.pipeline, { name: "Acme" });
    const { serve } = await route({ MCP_REQUIRE_KEY: "1" }, r);
    await expect(connect(serve)).rejects.toThrow();
    await expect(connect(serve, "mh_live_00000000_" + "y".repeat(32))).rejects.toThrow();
    await updateKey(r.pipeline, record.id, { disabled: true });
    await expect(connect(serve, key)).rejects.toThrow();
  });

  it("stays open without keys, and accepts static keys from MCP_API_KEYS", async () => {
    const open = await route({});
    const client = await connect(open.serve);
    expect((await client.listTools()).tools.map((t) => t.name)).toContain("check_url");
    await client.close();
    vi.resetModules();
    const locked = await route({ MCP_API_KEYS: "s3cret-agent-key" });
    await expect(connect(locked.serve)).rejects.toThrow();
    const ok = await connect(locked.serve, "s3cret-agent-key");
    expect((await fastCheck(ok)).isError).toBeFalsy();
    await ok.close();
  });
});
