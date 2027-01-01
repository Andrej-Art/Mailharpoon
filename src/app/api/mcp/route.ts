// MCP endpoint (Streamable HTTP, stateless): https://<host>/api/mcp
// Each request gets a fresh server instance, so it runs on serverless functions without sessions.
//
// Access:
//   - managed keys (mh_live_…), created with `npm run mcp:keys -- create`, kept in Redis with
//     their own monthly quota and optional limits;
//   - static keys in MCP_API_KEYS (comma-separated), e.g. for your own agents;
//   - without a key only while neither MCP_REQUIRE_KEY=1 nor MCP_API_KEYS is set.
// A request that sends an unknown or disabled key is always refused with 401.
//
// The MCP specification asks servers to check the Origin header. Agents and servers send none; no web
// page needs this endpoint, the own website included, so a request that carries one gets 403.
//
// Limits per caller and 10 minutes, shared across instances through Redis when it is configured:
// MCP_LIMIT_DEEP (default 20) and MCP_LIMIT_FAST (default 300) for anonymous callers and static
// keys; managed keys can set their own. Message checks count as deep checks. Without a key the
// caller is a shortened hash of the IP address (see the privacy policy, section 8).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createMcpHandler, originValidationResponse } from "@modelcontextprotocol/server";
import { after } from "next/server";
import { aiEnabled } from "@/lib/analyzers/ai";
import { browserChecksClosed } from "@/lib/analyzers/render";
import { clientIp, limitKey } from "@/lib/client-ip";
import { isManagedKey, lookupKey } from "@/lib/mcp/keys";
import { takeCheck, type Caller } from "@/lib/mcp/limits";
import { createMailharpoonMcpServer } from "@/lib/mcp/server";
import { redisConfig, redisPipeline } from "@/lib/redis";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const LIMIT = { deep: Number(process.env.MCP_LIMIT_DEEP ?? 20), fast: Number(process.env.MCP_LIMIT_FAST ?? 300) };
const STATIC_KEYS = (process.env.MCP_API_KEYS ?? "").split(",").map((k) => k.trim()).filter(Boolean);
const KEY_REQUIRED = process.env.MCP_REQUIRE_KEY === "1" || STATIC_KEYS.length > 0;
const digest = (s: string) => createHash("sha256").update(s).digest();

/** Salt for the hash of a caller's address while there is no Redis token: random, and only in the memory of this instance. */
const INSTANCE_SALT = randomBytes(32).toString("hex");

const bearer = (req: Request) => req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || null;

/** The caller behind a request; null when the request must be refused. */
async function identify(req: Request): Promise<Caller | null> {
  const token = bearer(req);
  // Anonymous callers are counted under a shortened hash of their address, never the address itself.
  // The Redis token is the salt (without one a random value of this instance), so the hash cannot be recomputed from a list of IP addresses.
  if (!token) return KEY_REQUIRED ? null : { id: `ip:${digest(`${limitKey(clientIp(req))}|${redisConfig()?.token ?? INSTANCE_SALT}`).toString("hex").slice(0, 16)}`, limit: LIMIT };
  if (isManagedKey(token) && redisConfig()) {
    const record = await lookupKey(redisPipeline, token).catch((e) => {
      console.error("mcp: key lookup failed", e);
      return null;
    });
    if (!record) return null;
    return {
      id: `key:${record.id}`,
      keyId: record.id,
      limit: { deep: record.limit.deep || LIMIT.deep, fast: record.limit.fast || LIMIT.fast },
      quota: record.quota,
    };
  }
  const d = digest(token);
  if (STATIC_KEYS.some((k) => timingSafeEqual(digest(k), d))) return { id: `static:${d.toString("hex").slice(0, 16)}`, limit: LIMIT };
  return null;
}

// The caller travels from serve() to the server factory as pass-through auth info.
const handler = createMcpHandler(({ authInfo }) => {
  const caller = authInfo?.extra?.caller as Caller;
  return createMailharpoonMcpServer({
    ai: aiEnabled() && process.env.MCP_AI === "1",
    limit: (kind) => takeCheck(redisConfig() ? redisPipeline : null, caller, kind),
    caller: caller?.id,
  });
});

/** Host names of web pages that may call the endpoint from a visitor's browser. */
const ALLOWED_ORIGINS: string[] = [];

const unauthorized = () =>
  Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized: send Authorization: Bearer <API key>" } },
    { status: 401, headers: { "www-authenticate": 'Bearer realm="mailharpoon-mcp"' } },
  );

async function serve(req: Request): Promise<Response> {
  const refused = originValidationResponse(req, ALLOWED_ORIGINS);
  if (refused) return refused;
  const caller = await identify(req);
  if (!caller) return unauthorized();
  // When the caller hangs up, the platform reports it on req.signal (vercel.json, supportsCancellation) and may end the
  // function. The check closes its browser and proxy on that signal; this keeps the function alive until they are closed.
  after(async () => {
    await browserChecksClosed();
    if (req.signal.aborted) console.info("mcp: call cancelled, browser closed");
  });
  return handler.fetch(req, { authInfo: { token: bearer(req) ?? "", clientId: caller.id, scopes: [], extra: { caller } } });
}

export const POST = serve;
export const GET = serve;
export const DELETE = serve;
