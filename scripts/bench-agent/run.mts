// Runs the agent benchmark on a set from build-set.mts. See README.md in this folder.
//   npx tsx scripts/bench-agent/run.mts --set set.json --estimate          # cost estimate, no API call
//   npx tsx scripts/bench-agent/run.mts --set set.json --rows rows.jsonl --summary summary.json \
//     [--arms claude_url_only,claude_fetch,claude_fetch_mailharpoon,mailharpoon_deep,mailharpoon_fast]
//     [--model claude-opus-5-5] [--effort high] [--repeats 1] [--concurrency 4] [--max-usd 40] [--limit N]
//     [--mh-intel 0|1] [--mh-ai 0|1] [--mcp-url https://host/api/mcp]   (default: in-process; key from MAILHARPOON_MCP_KEY; stops if an answer rests on Web Risk)
// All arms of one link run together, so they see the page at the same moment; fetch_page answers
// are shared between the two fetching arms. Rows are appended as they finish; a stopped run keeps them.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createMailharpoonMcpServer } from "../../src/lib/mcp/server";
import { anthropicCreate, ARMS, WebRiskAbort, costOf, isAgentArm, mcpToolsForClaude, runAgent, runMailharpoon, type Arm, type ArmResult } from "./agent";
import { markdown, summarize, type Row } from "./metrics";

const args = process.argv.slice(2);
const opt = (name: string, dflt?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const flag = (name: string) => args.includes(`--${name}`);

const SET = opt("set", "set.json")!;
const ROWS = opt("rows", "agent-rows.jsonl")!;
const SUMMARY = opt("summary", "agent-summary.json")!;
const arms = (opt("arms") ?? ARMS.join(",")).split(",").map((a) => a.trim()) as Arm[];
const bad = arms.filter((a) => !ARMS.includes(a));
if (bad.length) throw new Error(`unknown arms: ${bad.join(", ")} (known: ${ARMS.join(", ")})`);
const MODEL = opt("model", "claude-opus-5-5")!;
const EFFORT = opt("effort", "high") as "low" | "medium" | "high" | "xhigh" | "max";
const REPEATS = Number(opt("repeats", "1"));
const CONCURRENCY = Number(opt("concurrency", "4"));
const MAX_USD = Number(opt("max-usd", "40"));
const MH_AI = opt("mh-ai", "0") === "1";
// The link source is ruled out until it is switched to allowed sources (build-set.mts). Phishing links from a
// threat feed would let Mailharpoon partly just look them up, so the threat lists are off by default, as in the
// weekly evaluation; --mh-intel 1 measures the product as shipped.
const MH_INTEL = opt("mh-intel", "0") === "1";
// Google Web Risk answers may not be stored or used as test labels (src/lib/webrisk-advisory.ts),
// and this run stores every decision: never ask Web Risk here, whatever the environment holds.
delete process.env.GOOGLE_WEB_RISK_KEY;
const MCP_URL = opt("mcp-url");


const set = JSON.parse(readFileSync(SET, "utf8")) as { built: string; items: { set: string; label: 0 | 1; url: string; live: boolean }[] };
const items = set.items.slice(0, Number(opt("limit", String(set.items.length))));
const agentArms = arms.filter(isAgentArm);

// Typical tokens per link from the pilot runs' design (input incl. tool results, output incl. thinking).
// Only for the estimate; the run itself bills what the API reports.
const TYPICAL: Record<string, { input: number; output: number }> = {
  claude_url_only: { input: 600, output: 900 },
  claude_fetch: { input: 14_000, output: 2_000 },
  claude_fetch_mailharpoon: { input: 17_000, output: 2_200 },
};
const estimate = agentArms.reduce((a, arm) => a + costOf(MODEL, { ...TYPICAL[arm], cacheRead: 0 }), 0) * items.length * REPEATS;

console.error(
  `${items.length} links (${items.filter((i) => i.label === 1).length} phishing), arms ${arms.join(", ")}, ${MODEL} at effort ${EFFORT}, ${REPEATS} repeat(s)`,
);
console.error(`estimated cost: about $${estimate.toFixed(2)} (budget cap --max-usd ${MAX_USD}); page fetches go to the listed sites`);
if (flag("estimate")) process.exit(0);
if (agentArms.length && !process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set (needed for the claude_* arms)");

// Mailharpoon as an MCP server, reached through a real MCP client.
let mcp: Parameters<typeof runAgent>[0]["mcp"];
if (arms.includes("claude_fetch_mailharpoon")) {
  const key = process.env.MAILHARPOON_MCP_KEY;
  const local = createMcpHandler(() => createMailharpoonMcpServer({ ai: MH_AI, intel: MH_INTEL }));
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL ?? "http://mailharpoon.local/api/mcp"), {
    fetch: (input, init) => {
      const req = new Request(input, init);
      if (key) req.headers.set("authorization", `Bearer ${key}`);
      return MCP_URL ? fetch(req) : local.fetch(req);
    },
  });
  const client = new Client({ name: "mailharpoon-agent-bench", version: "1" });
  await client.connect(transport);
  const { tools } = await client.listTools();
  mcp = { client, tools: mcpToolsForClaude(tools as never, ["check_url"]), instructions: client.getInstructions() };
  console.error(`MCP: ${MCP_URL ?? "in-process"}, tools ${mcp.tools.map((t) => t.name).join(", ")}`);
}

const create = agentArms.length ? anthropicCreate() : null;
const runId = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
writeFileSync(ROWS, "");
const rows: Row[] = [];
let spent = 0;
let stopped = false;

async function runArm(arm: Arm, url: string): Promise<ArmResult> {
  if (arm === "mailharpoon_deep") return runMailharpoon(url, "deep", MH_AI, MH_INTEL);
  if (arm === "mailharpoon_fast") return runMailharpoon(url, "fast", false, MH_INTEL);
  return runAgent({ arm, url, model: MODEL, effort: EFFORT, create: create!, mcp, fallbacks: true });
}

let next = 0;
let finished = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < items.length) {
      if (spent >= MAX_USD) {
        if (!stopped) console.error(`budget of $${MAX_USD} reached after ${finished} links; stopping`);
        stopped = true;
        return;
      }
      const item = items[next++];
      for (let repeat = 0; repeat < REPEATS; repeat++) {
        const todo = arms.filter((a) => repeat === 0 || isAgentArm(a));
        const results = await Promise.all(todo.map((a) => runArm(a, item.url))).catch((e) => {
          // An answer rested on Google Web Risk: stop at once, before this link's rows are stored.
          if (e instanceof WebRiskAbort) {
            console.error(e.message);
            process.exit(3);
          }
          throw e;
        });
        todo.forEach((arm, i) => {
          const row: Row = { run_id: runId, arm, ...(isAgentArm(arm) ? { model: MODEL, effort: EFFORT } : {}), repeat, ...item, ...results[i] };
          spent += row.usd ?? 0;
          rows.push(row);
          appendFileSync(ROWS, JSON.stringify(row) + "\n");
        });
      }
      finished++;
      if (finished % 10 === 0) console.error(`${finished}/${items.length} links, $${spent.toFixed(2)}`);
    }
  }),
);
await mcp?.client.close();

const summary = summarize(rows, {
  run_id: runId,
  set_built: set.built,
  model: MODEL,
  effort: EFFORT,
  repeats: REPEATS,
  mailharpoon_ai: MH_AI,
  mailharpoon_intel: MH_INTEL,
  mcp: MCP_URL ? "remote" : "in-process",
  stopped_by_budget: stopped,
});
writeFileSync(SUMMARY, JSON.stringify(summary, null, 1));
const md = markdown(summary);
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
console.error(`spent $${spent.toFixed(2)}; rows in ${ROWS}, summary in ${SUMMARY}`);
