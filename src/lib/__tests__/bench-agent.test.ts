import type Anthropic from "@anthropic-ai/sdk";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { createMailharpoonMcpServer } from "@/lib/mcp/server";
import { costOf, depthOf, mcpToolsForClaude, runAgent, webRiskInAnswer, WebRiskAbort, stripHtml, systemPrompt, type CreateMessage } from "../../../scripts/bench-agent/agent";
import { auc, mcnemarP, summarize, tprAtFpr, type Row } from "../../../scripts/bench-agent/metrics";

type Block = Anthropic.Beta.BetaContentBlock;
const msg = (content: Block[], stop: Anthropic.Beta.BetaMessage["stop_reason"], usage = { input_tokens: 1000, output_tokens: 200 }) =>
  ({ id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content, stop_reason: stop, usage }) as unknown as Anthropic.Beta.BetaMessage;
const toolUse = (id: string, name: string, input: unknown) => ({ type: "tool_use", id, name, input }) as unknown as Block;
const text = (t: string) => ({ type: "text", text: t }) as unknown as Block;

/** A scripted model: answers the given responses in order and records every request. */
function scripted(responses: Anthropic.Beta.BetaMessage[]) {
  const requests: Record<string, unknown>[] = [];
  const create: CreateMessage = async (p) => {
    requests.push(structuredClone(p));
    const r = responses.shift();
    if (!r) throw new Error("no more responses");
    return r;
  };
  return { create, requests };
}

async function mailharpoonClient() {
  const handler = createMcpHandler(() => createMailharpoonMcpServer({ ai: false }));
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://mh.test/api/mcp"), { fetch: (i, init) => handler.fetch(new Request(i, init)) }));
  const { tools } = await client.listTools();
  return { client, tools: mcpToolsForClaude(tools as never, ["check_url"]), instructions: client.getInstructions() };
}

describe("agent benchmark loop", () => {
  it("answers from the address alone without tools", async () => {
    const m = scripted([msg([text('{"decision":"deny","phishing_probability":93,"reason":"Parcel brand on a .top domain."}')], "end_turn")]);
    const r = await runAgent({ arm: "claude_url_only", url: "https://dhl-paket-zustellung.top/track", model: "claude-opus-5-5", effort: "high", create: m.create, fallbacks: true });
    expect(r).toMatchObject({ decision: "deny", probability: 93, turns: 1, tool_calls: [] });
    expect(m.requests[0].tools).toBeUndefined();
    expect(m.requests[0]).toMatchObject({ fallbacks: "default", output_config: { effort: "high" } });
    expect(r.usd).toBeCloseTo(costOf("claude-opus-5-5", { input: 1000, output: 200, cacheRead: 0 }), 6);
  });

  it("runs fetch_page and Mailharpoon's check_url over MCP, and logs what Mailharpoon said", async () => {
    const mcp = await mailharpoonClient();
    const m = scripted([
      msg(
        [
          toolUse("t1", "fetch_page", { url: "https://dhl-paket-zustellung.top/track" }),
          toolUse("t2", "check_url", { url: "https://dhl-paket-zustellung.top/track", depth: "fast", language: "en" }),
        ],
        "tool_use",
      ),
      msg([text('{"decision":"deny","phishing_probability":97,"reason":"Mailharpoon denies it."}')], "end_turn"),
    ]);
    const r = await runAgent({
      arm: "claude_fetch_mailharpoon",
      url: "https://dhl-paket-zustellung.top/track",
      model: "claude-opus-5-5",
      effort: "high",
      create: m.create,
      mcp,
      fetcher: async () => '{"ok":false,"error":"dns_failed"}',
    });
    expect(r.decision).toBe("deny");
    expect(r.tool_calls.map((c) => c.name)).toEqual(["fetch_page", "check_url"]);
    expect(r.tool_calls[1]).toMatchObject({ depth: "fast", decision: "deny", ok: true });
    // Both tool results go back in one user message, and the MCP instructions reach the system prompt.
    const second = m.requests[1].messages as { role: string; content: { type: string; content: string }[] }[];
    expect(second.at(-1)!.content.map((c) => c.type)).toEqual(["tool_result", "tool_result"]);
    expect(second.at(-1)!.content[1].content).toContain('"decision":"deny"');
    expect(String(m.requests[0].system)).toContain("check_url before you open");
    expect((m.requests[0].tools as { name: string }[]).map((t) => t.name)).toEqual(["fetch_page", "check_url"]);
    await mcp.client.close();
  });

  it("records refusals and unparsable answers as errors, not as decisions", async () => {
    const refused = await runAgent({ arm: "claude_fetch", url: "https://x.example", model: "claude-opus-5-5", effort: "low", create: scripted([msg([], "refusal")]).create });
    expect(refused).toMatchObject({ decision: null, error: "refusal" });
    const garbled = await runAgent({ arm: "claude_fetch", url: "https://x.example", model: "claude-opus-5-5", effort: "low", create: scripted([msg([text("looks fine")], "end_turn")]).create });
    expect(garbled).toMatchObject({ decision: null, error: "bad_output" });
  });

  it("gives the agents the same task and differs only in the tools", () => {
    const base = systemPrompt("claude_url_only").split("\n").slice(0, 6).join("\n");
    expect(systemPrompt("claude_fetch").startsWith(base)).toBe(true);
    expect(systemPrompt("claude_fetch_mailharpoon", "INSTR").startsWith(base)).toBe(true);
    expect(systemPrompt("claude_fetch_mailharpoon", "INSTR")).toContain("INSTR");
  });

  it("strips script and style bodies but keeps the tags", () => {
    expect(stripHtml('<head><style>a{}</style><script src="x.js"></script><script>steal()</script></head><!-- c --><form action="/p">')).toBe(
      '<head><style></style><script src="x.js"></script><script></script></head><form action="/p">',
    );
  });
});

describe("agent benchmark metrics", () => {
  it("computes AUC with ties and the best recall at a false-alarm cap", () => {
    expect(auc([90, 80, 70], [10, 20, 30])).toBe(1);
    expect(auc([50], [50])).toBe(0.5);
    const neg = Array.from({ length: 100 }, (_, i) => i); // 0..99
    expect(tprAtFpr([99, 98, 50, 10], neg, 0.01)).toBe(0.25); // threshold 99: 1 false alarm in 100
    expect(tprAtFpr([99, 98, 50, 10], neg, 0.02)).toBe(0.5); // threshold 98: 2 in 100
    expect(mcnemarP(5, 5)).toBe(1);
    expect(mcnemarP(10, 0)).toBeCloseTo(2 / 1024, 6);
    expect(mcnemarP(12, 3)).toBeCloseTo(0.0352, 3);
  });

  it("summarizes arms, pairs and overrides of Mailharpoon", () => {
    const row = (arm: Row["arm"], url: string, label: 0 | 1, decision: Row["decision"], extra: Partial<Row> = {}): Row => ({
      run_id: "r", arm, repeat: 0, set: label ? "phish" : "legit", label, url, live: true, decision, probability: decision === "deny" ? 90 : decision === "ask" ? 50 : 5, ms: 1000, tool_calls: [], usd: 0.1, ...extra,
    });
    const mh = (decision: Row["decision"]) => ({ tool_calls: [{ name: "check_url", ms: 5, ok: true, depth: "deep" as const, decision: decision! }] });
    const rows = [
      row("claude_fetch", "p1", 1, "allow"),
      row("claude_fetch", "p2", 1, "deny"),
      row("claude_fetch", "l1", 0, "allow"),
      row("claude_fetch_mailharpoon", "p1", 1, "deny", mh("deny")),
      row("claude_fetch_mailharpoon", "p2", 1, "allow", mh("deny")),
      row("claude_fetch_mailharpoon", "l1", 0, "allow", mh("allow")),
    ];
    const s = summarize(rows, { run_id: "r", model: "m", effort: "high" });
    expect(s.live.claude_fetch.phish_denied.rate).toBe(0.5);
    expect(s.live.claude_fetch_mailharpoon.used_check_url).toBe(1);
    expect(s.live.claude_fetch_mailharpoon.overrides).toMatchObject({ compared: 3, phish_allowed_after_mh_flag: 1 });
    expect(s.paired[0]).toMatchObject({ a: "claude_fetch_mailharpoon", b: "claude_fetch", links: 3, phish_only_a_flags: 1, phish_only_b_flags: 1 });
  });
});

describe("bench-agent and Google Web Risk", () => {
  it("stores an answer only when it names its threat lists and none of them is Web Risk", () => {
    expect(webRiskInAnswer({ decision: "ask", lists_checked: ["URLhaus", "Quad9"] })).toBeNull();
    expect(webRiskInAnswer({ decision: "ask", lists_checked: [] })).toBeNull();
    expect(webRiskInAnswer({ decision: "ask" })).toMatch(/lists_checked missing/);
    expect(webRiskInAnswer(undefined)).toMatch(/lists_checked missing/);
    expect(webRiskInAnswer({ decision: "ask", lists_checked: ["Quad9", "Google Web Risk"] })).toMatch(/Google Web Risk/);
    expect(webRiskInAnswer({ decision: "deny", lists_checked: [], advisory: { type: "SOCIAL_ENGINEERING" } })).toMatch(/advisory/);
  });

  it("stops an agent run when an MCP answer rests on Web Risk, instead of treating it as a tool error", async () => {
    const create: CreateMessage = async () => msg([toolUse("t1", "check_url", { url: "https://x.test/" })], "tool_use");
    const mcp = {
      client: { callTool: async () => ({ content: [{ type: "text", text: "Likely dangerous" }], structuredContent: { decision: "deny", lists_checked: ["Google Web Risk"] } }) },
      tools: [{ name: "check_url", inputSchema: { type: "object" } }],
      instructions: "",
    } as unknown as Parameters<typeof runAgent>[0]["mcp"];
    await expect(
      runAgent({ arm: "claude_fetch_mailharpoon", url: "https://x.test/", model: "claude-opus-5-5", effort: "low", create, mcp, fetcher: async () => "" } as unknown as Parameters<typeof runAgent>[0]),
    ).rejects.toBeInstanceOf(WebRiskAbort);
  });
});

describe("depthOf", () => {
  it("records only fast, deep or other", () => {
    expect(depthOf(undefined)).toBe("deep");
    expect(depthOf("deep")).toBe("deep");
    expect(depthOf("fast")).toBe("fast");
    expect(depthOf("https://example.com/")).toBe("other");
    expect(depthOf(3)).toBe("other");
  });
});
