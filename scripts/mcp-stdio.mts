// Mailharpoon as a local MCP server over stdio, e.g. for Claude Desktop or Claude Code:
//   npm --prefix /path/to/mailharpoon run -s mcp   (or: npx tsx scripts/mcp-stdio.mts inside the checkout)
// The AI analyst runs only with MCP_AI=1 and a configured provider (docs/ai-providers.md). Logs go to stderr, stdout carries the protocol.
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { aiEnabled } from "../src/lib/analyzers/ai";
import { createMailharpoonMcpServer } from "../src/lib/mcp/server";

console.log = console.error;
serveStdio(() => createMailharpoonMcpServer({ ai: aiEnabled() && process.env.MCP_AI === "1" }));
