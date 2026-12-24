import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";

const ids: string[] = [];
vi.mock("@/lib/mcp/limits", async (original) => ({
  ...(await original<typeof import("@/lib/mcp/limits")>()),
  takeCheck: async (_: unknown, caller: { id: string }) => {
    ids.push(caller.id);
    return { ok: false, retryAfter: 1, reason: "rate" };
  },
}));

const IP = "203.0.113.7";
async function call(route: typeof import("@/app/api/mcp/route")) {
  const body = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_url", arguments: { url: "https://example.com/" } } };
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", "x-forwarded-for": IP, "x-real-ip": IP };
  await (await route.POST(new Request("https://mailharpoon.example/api/mcp", { method: "POST", headers, body: JSON.stringify(body) }))).text();
}

afterEach(() => vi.unstubAllEnvs());

it("counts a caller without a key under a salted hash, also without Redis", async () => {
  const first = await import("@/app/api/mcp/route");
  await call(first);
  await call(first);
  vi.resetModules(); // another instance
  await call(await import("@/app/api/mcp/route"));
  expect(ids).toHaveLength(3);
  expect(ids[0]).toMatch(/^ip:[0-9a-f]{16}$/);
  expect(ids[1]).toBe(ids[0]);
  expect(ids[2]).not.toBe(ids[0]);
  expect(ids).not.toContain(`ip:${createHash("sha256").update(`${IP}|`).digest("hex").slice(0, 16)}`);
});
