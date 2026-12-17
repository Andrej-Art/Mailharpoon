import { describe, expect, it } from "vitest";
import { robotsAllows, robotsChecker, robotsRules } from "@/lib/net/robots";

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

describe("robotsChecker", () => {
  const fetcher = (answers: Record<string, { ok: boolean; status: number | null; body: string }>) => {
    const asked: string[] = [];
    return {
      asked,
      fn: async (url: string) => {
        asked.push(url);
        return answers[url] ?? { ok: false, status: null, body: "" };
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

  it("treats a server error or no answer as unreachable (complete disallow)", async () => {
    const check = robotsChecker("mailharpoon", fetcher({ "https://c.test/robots.txt": { ok: true, status: 503, body: "" } }).fn);
    expect(await check("https://c.test/")).toBe("unreachable");
    expect(await check("https://d.test/")).toBe("unreachable");
  });
});
