// MCP endpoint (Streamable HTTP, stateless): https://<host>/api/mcp
// Each request gets a fresh server instance, so it runs on serverless functions without sessions.
// Access: open, or restricted to bearer tokens listed in MCP_API_KEYS (comma-separated).
// Limits per caller (API key, else client IP) and 10 minutes: MCP_LIMIT_DEEP (default 20),
// MCP_LIMIT_FAST (default 300); message checks count as deep checks.
import { createHash, timingSafeEqual } from "node:crypto";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { aiEnabled } from "@/lib/analyzers/ai";
import { clientIp } from "@/lib/client-ip";
import { createMailharpoonMcpServer } from "@/lib/mcp/server";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const WINDOW_MS = 10 * 60_000;
const LIMIT = { deep: Number(process.env.MCP_LIMIT_DEEP ?? 20), fast: Number(process.env.MCP_LIMIT_FAST ?? 300) };
const KEYS = (process.env.MCP_API_KEYS ?? "").split(",").map((k) => k.trim()).filter(Boolean);
const digest = (s: string) => createHash("sha256").update(s).digest();

/** The API key the request carries, if it is one of MCP_API_KEYS. Compared in constant time. */
function validKey(req: Request): string | null {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return null;
  const d = digest(token);
  return KEYS.some((k) => timingSafeEqual(digest(k), d)) ? token : null;
}

const handler = createMcpHandler(({ requestInfo }) => {
  // The caller is known per request: the key when keys are configured, else the client address.
  const key = requestInfo ? validKey(requestInfo) : null;
  const who = key ? `key:${digest(key).toString("hex").slice(0, 16)}` : `ip:${requestInfo ? clientIp(requestInfo) : "anon"}`;
  return createMailharpoonMcpServer({
    ai: aiEnabled() && process.env.MCP_AI === "1",
    limit: (kind) => {
      const bucket = kind === "fast" ? "fast" : "deep";
      const r = rateLimit(`mcp:${bucket}:${who}`, LIMIT[bucket], WINDOW_MS);
      return r.ok ? { ok: true } : { ok: false, retryAfter: r.retryAfter };
    },
  });
});

async function serve(req: Request): Promise<Response> {
  if (KEYS.length && !validKey(req)) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized: send Authorization: Bearer <API key>" } },
      { status: 401, headers: { "www-authenticate": 'Bearer realm="mailharpoon-mcp"' } },
    );
  }
  return handler.fetch(req);
}

export const POST = serve;
export const GET = serve;
export const DELETE = serve;
