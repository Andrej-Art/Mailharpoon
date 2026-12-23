// Self-check of the MCP server: starts it over stdio as a client would, calls both tools and exits non-zero on any
// failure. Needs no network and no key: a fast check reads only the address, and the message holds no link.
//   npm run mcp:smoke
import { strict as assert } from "node:assert";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const root = fileURLToPath(new URL("..", import.meta.url));
const client = new Client({ name: "mailharpoon-smoke", version: "1.0.0" });
// The server gets a bare environment, so no key of this machine reaches it and the AI analysis stays off.
await client.connect(new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", "scripts/mcp-stdio.mts"], cwd: root, env: getDefaultEnvironment() }));

type Result = Awaited<ReturnType<typeof client.callTool>>;
const texts = (r: Result) => ((r.content ?? []) as { type: string; text?: string }[]).map((c) => c.text ?? "");

try {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["check_message", "check_url"]);

  const url = await client.callTool({ name: "check_url", arguments: { url: "https://example.com/", depth: "fast" } });
  assert.ok(!url.isError, `check_url failed: ${texts(url)}`);
  const link = url.structuredContent as { decision: string; depth: string; domain: string };
  assert.ok(["allow", "ask", "deny"].includes(link.decision));
  assert.deepEqual([link.depth, link.domain], ["fast", "example.com"]);
  assert.deepEqual(JSON.parse(texts(url)[1]), url.structuredContent, "the second text block should carry the same data as JSON");

  const message = await client.callTool({ name: "check_message", arguments: { text: "Hi Anna, are we still on for lunch on Friday? See you, Ben" } });
  assert.ok(!message.isError, `check_message failed: ${texts(message)}`);
  assert.deepEqual((message.structuredContent as { links: unknown[] }).links, []);

  // Invalid input must come back as a tool error that the model can read.
  for (const args of [{ url: "ftp://example.com/file", depth: "fast" }, { url: "https://example.com/", depth: "fast", unknown_argument: 1 }]) {
    const invalid = await client.callTool({ name: "check_url", arguments: args });
    assert.equal(invalid.isError, true, `should be refused: ${JSON.stringify(args)}`);
    assert.ok(texts(invalid)[0], "an error should say what went wrong");
  }
  console.error("MCP self-check passed");
} finally {
  await client.close();
}
