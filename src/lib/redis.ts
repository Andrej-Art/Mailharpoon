// Upstash Redis over its REST API (Vercel Marketplace), without an extra package. Used by the
// trends counter and by the MCP server (shared rate limits, API keys, usage per key).

// The Vercel integration names the variables KV_REST_API_URL by default, or with a custom
// prefix (MY_KV_REST_API_URL); Upstash itself uses UPSTASH_REDIS_REST_URL.
export function redisConfig(): { url: string; token: string } | null {
  const env = process.env;
  for (const [u, t] of [["KV_REST_API_URL", "KV_REST_API_TOKEN"], ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]]) {
    const key = Object.keys(env).find((k) => (k === u || k.endsWith(`_${u}`)) && env[k] && env[k.slice(0, -u.length) + t]);
    if (key) return { url: env[key]!.replace(/\/$/, ""), token: env[key.slice(0, -u.length) + t]! };
  }
  return null;
}

export type RedisCmd = (string | number)[];

/** Sends commands in one round trip and returns their results in order (undefined for a failed command). Throws on transport errors. */
export type RedisPipeline = (cmds: RedisCmd[]) => Promise<unknown[]>;

export const redisPipeline: RedisPipeline = async (cmds) => {
  const c = redisConfig();
  if (!c || !cmds.length) return [];
  const res = await fetch(`${c.url}/pipeline`, {
    method: "POST",
    headers: { authorization: `Bearer ${c.token}`, "content-type": "application/json" },
    body: JSON.stringify(cmds),
    cache: "no-store",
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`redis ${res.status}`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  return out.map((r) => r.result);
};
