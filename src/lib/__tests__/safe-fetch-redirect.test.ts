// safeFetch: the allowRedirect option stops before a redirect target is contacted. No network: DNS and undici are mocked.
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
const answers = new Map<string, { status: number; location?: string; body?: string }>();

vi.mock("node:dns/promises", () => ({
  default: { lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]) },
}));

vi.mock("undici", () => {
  class Agent {
    close() {
      return Promise.resolve();
    }
  }
  const request = vi.fn(async (url: string) => {
    calls.push(url);
    const a = answers.get(url) ?? { status: 404 };
    const chunks = [Buffer.from(a.body ?? "")];
    return {
      statusCode: a.status,
      headers: { ...(a.location ? { location: a.location } : {}), "content-type": "text/html" },
      body: Object.assign(
        (async function* () {
          yield* chunks;
        })(),
        { dump: async () => {}, destroy: () => {} },
      ),
    };
  });
  return { Agent, request };
});

const { safeFetch } = await import("@/lib/net/safe-fetch");

describe("safeFetch: allowRedirect", () => {
  beforeEach(() => {
    calls.length = 0;
    answers.clear();
    answers.set("https://start.example/", { status: 301, location: "https://www.start.example/" });
    answers.set("https://www.start.example/", { status: 302, location: "https://other.example/landing" });
    answers.set("https://other.example/landing", { status: 200, body: "<html>other</html>" });
  });

  it("follows every redirect without the option, as before", async () => {
    const r = await safeFetch("https://start.example/");
    expect(r.ok).toBe(true);
    expect(r.finalUrl).toBe("https://other.example/landing");
    expect(calls).toEqual(["https://start.example/", "https://www.start.example/", "https://other.example/landing"]);
  });

  it("stops before a refused target and never contacts it", async () => {
    const asked: [string, string][] = [];
    const r = await safeFetch("https://start.example/", {
      allowRedirect: (next, from) => {
        asked.push([next, from]);
        return new URL(next).hostname.endsWith("start.example");
      },
    });
    expect(r.ok).toBe(false);
    expect(r.error).toBe("redirect_refused");
    expect(r.finalUrl).toBe("https://www.start.example/");
    expect(r.hops.map((h) => h.status)).toEqual([301, 302]);
    expect(calls).toEqual(["https://start.example/", "https://www.start.example/"]);
    expect(asked).toEqual([
      ["https://www.start.example/", "https://start.example/"],
      ["https://other.example/landing", "https://www.start.example/"],
    ]);
  });

  it("waits for an asynchronous answer", async () => {
    const r = await safeFetch("https://start.example/", { allowRedirect: async () => false });
    expect(r.error).toBe("redirect_refused");
    expect(calls).toEqual(["https://start.example/"]);
  });
});
