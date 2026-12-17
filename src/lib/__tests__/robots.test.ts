import { describe, expect, it } from "vitest";
import { matches, MAX_STARS, normalizePath, robotsAllows, robotsChecker, robotsRules } from "@/lib/net/robots";

const TXT = `# comment
User-agent: *
Disallow: /private/
Allow: /private/open
Disallow: /*.pdf$

User-agent: OtherBot
Disallow: /

Sitemap: https://example.test/sitemap.xml
`;

describe("robots.txt rules (RFC 9309)", () => {
  const rules = robotsRules(TXT, "mailharpoon");

  it("applies the * group when no group names the agent", () => {
    expect(robotsAllows(rules, "/")).toBe(true);
    expect(robotsAllows(rules, "/private/x")).toBe(false);
  });

  it("lets the longest match win and allow win a tie", () => {
    expect(robotsAllows(rules, "/private/open/page")).toBe(true);
    expect(robotsAllows(robotsRules("User-agent: *\nDisallow: /a\nAllow: /a", "x"), "/a")).toBe(true);
  });

  it("supports * and $ in patterns", () => {
    expect(robotsAllows(rules, "/docs/file.pdf")).toBe(false);
    expect(robotsAllows(rules, "/docs/file.pdf?x=1")).toBe(true);
  });

  it("uses the group that names the agent, case-insensitively, instead of *", () => {
    const named = robotsRules("User-agent: *\nDisallow:\n\nUser-agent: Mailharpoon\nUser-agent: Other\nDisallow: /", "mailharpoon");
    expect(robotsAllows(named, "/")).toBe(false);
    expect(robotsAllows(robotsRules("User-agent: *\nDisallow:", "mailharpoon"), "/anything")).toBe(true);
  });

  it("always allows /robots.txt itself", () => {
    expect(robotsAllows(robotsRules("User-agent: *\nDisallow: /", "x"), "/robots.txt")).toBe(true);
  });
});

describe("pattern matching", () => {
  it.each([
    ["/", "/anything", true],
    ["/a", "/abc", true],
    ["/a$", "/abc", false],
    ["/a$", "/a", true],
    ["/*.php", "/x/y.php?q", true],
    ["/*.php$", "/x/y.php?q", false],
    ["/a*b*c", "/aXXbYYc/z", true],
    ["/a*b*c", "/aXXbYY", false],
    ["*", "/", true],
    ["/x", "/", false],
  ] as const)("%s against %s: %s", (pattern, path, want) => expect(matches(pattern, path)).toBe(want));

  it("stays fast on hostile patterns and disallows an origin with rules beyond the limits", () => {
    const hostile = "/" + "*a".repeat(MAX_STARS - 1) + "b";
    const path = "/" + "a".repeat(20_000);
    const t = performance.now();
    expect(matches(hostile, path)).toBe(false);
    expect(robotsAllows(robotsRules(`User-agent: *\nDisallow: ${hostile}`, "x"), path)).toBe(true);
    expect(robotsAllows(robotsRules(`User-agent: *\nDisallow: ${hostile}`, "x"), "/" + "a".repeat(15) + "b")).toBe(false);
    expect(performance.now() - t).toBeLessThan(500);
    const tooMany = "/" + "*a".repeat(MAX_STARS + 1);
    // Beyond the limits, even an "Allow" rule: the origin is disallowed, also for other paths.
    expect(robotsAllows(robotsRules(`User-agent: *\nAllow: ${tooMany}`, "x"), "/")).toBe(false);
    expect(robotsAllows(robotsRules(`User-agent: *\nDisallow: /${"a".repeat(600)}`, "x"), "/other")).toBe(false);
    // Only the group that applies to us counts.
    expect(robotsAllows(robotsRules(`User-agent: other\nDisallow: ${tooMany}\n\nUser-agent: *\nDisallow:`, "x"), "/")).toBe(true);
  });

  it("compares in one percent-encoding (RFC 9309 2.2.2)", () => {
    expect(normalizePath("/%7Euser/%2f")).toBe("/~user/%2F");
    expect(normalizePath("/über")).toBe("/%C3%BCber");
    expect(robotsAllows(robotsRules("User-agent: *\nDisallow: /%7euser", "x"), "/~user/page")).toBe(false);
    expect(robotsAllows(robotsRules("User-agent: *\nDisallow: /über", "x"), "/%C3%BCber")).toBe(false);
  });
});

describe("robotsChecker", () => {
  type Answer = { ok: boolean; status: number | null; body: string; error?: string };
  const fetcher = (answers: Record<string, Answer | Answer[]>) => {
    const asked: string[] = [];
    return {
      asked,
      fn: async (url: string): Promise<Answer> => {
        asked.push(url);
        const a = answers[url];
        if (Array.isArray(a)) return a.shift() ?? { ok: false, status: null, body: "", error: "fetch_failed" };
        return a ?? { ok: false, status: null, body: "", error: "fetch_failed" };
      },
    };
  };

  it("reads robots.txt once per origin and judges the path with its query", async () => {
    const f = fetcher({ "https://a.test/robots.txt": { ok: true, status: 200, body: "User-agent: *\nDisallow: /x?y" } });
    const check = robotsChecker("mailharpoon", f.fn);
    expect(await check("https://a.test/")).toBe("allowed");
    expect(await check("https://a.test/x?y=1")).toBe("disallowed");
    expect(f.asked).toEqual(["https://a.test/robots.txt"]);
  });

  it("allows everything without a robots.txt (4xx)", async () => {
    const check = robotsChecker("mailharpoon", fetcher({ "https://b.test/robots.txt": { ok: true, status: 404, body: "" } }).fn);
    expect(await check("https://b.test/any")).toBe("allowed");
  });

  it("names why robots.txt did not answer (complete disallow)", async () => {
    const check = robotsChecker(
      "mailharpoon",
      fetcher({
        "https://c.test/robots.txt": { ok: true, status: 503, body: "" },
        "https://dns.test/robots.txt": { ok: false, status: null, body: "", error: "dns_failed" },
        "https://local.test/robots.txt": { ok: false, status: null, body: "", error: "non_public_address:10.0.0.1" },
        "https://tls.test/robots.txt": { ok: false, status: null, body: "", error: "unable to verify the first certificate" },
        "https://slow.test/robots.txt": { ok: false, status: null, body: "", error: "timeout" },
      }).fn,
    );
    expect(await check("https://c.test/")).toBe("unreachable:5xx");
    expect(await check("https://dns.test/")).toBe("unreachable:dns");
    expect(await check("https://local.test/")).toBe("unreachable:dns");
    expect(await check("https://tls.test/")).toBe("unreachable:connection");
    expect(await check("https://slow.test/")).toBe("unreachable:timeout");
  });

  it("does not read a body that is not text as robots.txt", async () => {
    const check = robotsChecker("mailharpoon", async () => ({ ok: true, status: 200, body: "", contentType: "image/png" }));
    expect(await check("https://img.test/")).toBe("unreachable:content");
  });

  it("retries once after a timeout", async () => {
    const f = fetcher({
      "https://e.test/robots.txt": [
        { ok: false, status: null, body: "", error: "timeout" },
        { ok: true, status: 200, body: "User-agent: *\nDisallow: /no" },
      ],
    });
    const check = robotsChecker("mailharpoon", f.fn);
    expect(await check("https://e.test/no")).toBe("disallowed");
    expect(f.asked).toHaveLength(2);
  });

  it("asks at most `concurrency` robots.txt at a time", async () => {
    let now = 0;
    let peak = 0;
    const slow = async () => {
      now++;
      peak = Math.max(peak, now);
      await new Promise((r) => setTimeout(r, 5));
      now--;
      return { ok: true, status: 404, body: "" };
    };
    const check = robotsChecker("mailharpoon", slow, 6);
    await Promise.all(Array.from({ length: 20 }, (_, i) => check(`https://h${i}.test/`)));
    expect(peak).toBe(6);
  });
});
