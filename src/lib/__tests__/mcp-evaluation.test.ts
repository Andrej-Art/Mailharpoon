import { readFileSync } from "node:fs";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { createMailharpoonMcpServer } from "@/lib/mcp/server";

/** The answers in evals/mcp/evaluation.xml, derived by calling the tools as the questions ask. No model is involved. */
const xml = readFileSync(new URL("../../../evals/mcp/evaluation.xml", import.meta.url), "utf8");
const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const pairs = [...xml.matchAll(/<question>([\s\S]*?)<\/question>\s*<answer>([\s\S]*?)<\/answer>/g)].map((m) => ({ question: unescape(m[1]), answer: unescape(m[2]) }));

type Result = { decision: string; score: number; domain: string; checked_url: string; reasons: { id: string }[] };
const handler = createMcpHandler(() => createMailharpoonMcpServer({ ai: false }));
async function call(name: string, args: Record<string, unknown>): Promise<Result> {
  const client = new Client({ name: "evaluation", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://mailharpoon.test/api/mcp"), { fetch: (input, init) => handler.fetch(new Request(input, init)) }));
  const r = await client.callTool({ name, arguments: args });
  await client.close();
  expect(r.isError, JSON.stringify(r.content)).toBeFalsy();
  return r.structuredContent as unknown as Result;
}
const link = (url: string) => call("check_url", { url, depth: "fast" });
const message = (text: string) => call("check_message", { text });
const linksIn = (q: string) => [...q.matchAll(/h(?:tt|xx)ps?:\/\/[^\s,]+/g)].map((m) => m[0].replace(/\.$/, ""));
const quoted = (q: string) => [...q.matchAll(/"([^"]+)"/g)].map((m) => m[1]);

const solve: ((q: string) => Promise<string>)[] = [
  async (q) => {
    const domains = (await Promise.all(linksIn(q).map(link))).map((r) => r.domain);
    return domains.filter((d) => domains.filter((x) => x === d).length === 1).join();
  },
  async (q) => (await link(linksIn(q)[0])).domain,
  async (q) => String(new Set((await Promise.all(linksIn(q).map(link))).map((r) => r.domain)).size),
  async (q) => (await link(linksIn(q)[0])).checked_url,
  async (q) => (await Promise.all(linksIn(q).map(link))).map((r) => r.domain).filter((d) => d.startsWith("xn--")).join(),
  async (q) => (await Promise.all(linksIn(q).map(link))).filter((r) => r.reasons.some((x) => x.id === "executable_download")).map((r) => r.checked_url.split("/").pop()).join(),
  async (q) => ((await link(linksIn(q)[0])).decision === "allow" ? "True" : "False"),
  async (q) => String((await Promise.all(quoted(q).filter((x) => x.length > 20).map(message))).filter((r) => r.decision === "deny").length),
  async (q) => (await message(quoted(q)[0])).reasons[0].id,
  async (q) => {
    const [text, from, to, subject, a, b] = quoted(q);
    const [ra, rb] = await Promise.all([a, b].map((auth) => message(`${from}\n${to}\n${subject}\n${auth}\n\n${text}`)));
    return ra.score === rb.score ? "equal" : ra.score > rb.score ? "A" : "B";
  },
];

describe("MCP evaluation file", () => {
  it("has ten questions", () => {
    expect(pairs).toHaveLength(10);
    expect(solve).toHaveLength(10);
  });

  it("names only reserved domains and documentation addresses", () => {
    const hosts = pairs.flatMap(({ question }) => [
      ...linksIn(question).map((u) => new URL(u.replace(/^hxxp/, "http").replace(/\[\.\]/g, ".")).hostname),
      ...[...question.matchAll(/[\w.-]+@([\w.-]+\w)/g)].map((m) => m[1]),
    ]);
    expect(hosts.length).toBeGreaterThan(15);
    for (const h of hosts) expect(h).toMatch(/(^|\.)(example|test|example\.com)$|^192\.0\.2\.\d+$/);
  });

  it.each(pairs.map((p, i) => [i + 1, p] as const))("question %i has the right answer", async (i, { question, answer }) => {
    expect(await solve[i - 1](question)).toBe(answer);
  });
});
