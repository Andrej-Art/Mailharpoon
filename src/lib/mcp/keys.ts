// API keys for the hosted MCP endpoint, kept in Redis. A key looks like
//   mh_live_<id: 8 hex>_<secret: 32 base64url chars>
// Only the SHA-256 of the whole key is stored, so a leaked Redis copy reveals no usable key. The
// plaintext is shown once, when the key is created (scripts/mcp-keys.mts).
//
// Redis layout (Upstash):
//   mh:mcp:key:<id>               hash: hash, name, created, disabled, quota_deep, quota_fast,
//                                       limit_deep, limit_fast (0 or missing = server default)
//   mh:mcp:keys                   set of ids
//   mh:mcp:usage:<id>:<YYYY-MM>   hash: fast, deep, message (accepted checks)
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { RedisPipeline } from "@/lib/redis";

export const KEY_PREFIX = "mh_live_";
const KEY_RE = /^mh_live_([0-9a-f]{8})_([A-Za-z0-9_-]{32})$/;
const keyHash = (id: string) => `mh:mcp:key:${id}`;
const KEY_SET = "mh:mcp:keys";
export const usageHash = (id: string, month: string) => `mh:mcp:usage:${id}:${month}`;

export interface KeyRecord {
  id: string;
  name: string;
  created: string;
  disabled: boolean;
  /** Checks per calendar month (UTC); 0 = unlimited. Message checks count as deep. */
  quota: { deep: number; fast: number };
  /** Checks per 10 minutes; 0 = the server default. */
  limit: { deep: number; fast: number };
}

export interface KeyUsage {
  fast: number;
  deep: number;
  message: number;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Redis returns HGETALL as a flat [field, value, ...] list. */
function fields(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(raw)) for (let i = 0; i + 1 < raw.length; i += 2) out[String(raw[i])] = String(raw[i + 1]);
  return out;
}

function toRecord(id: string, f: Record<string, string>): KeyRecord {
  return {
    id,
    name: f.name ?? "",
    created: f.created ?? "",
    disabled: f.disabled === "1",
    quota: { deep: num(f.quota_deep), fast: num(f.quota_fast) },
    limit: { deep: num(f.limit_deep), fast: num(f.limit_fast) },
  };
}

export const monthOf = (now: number) => new Date(now).toISOString().slice(0, 7);

/** Whether a bearer token has the shape of a managed key (it may still be unknown or disabled). */
export const isManagedKey = (token: string) => KEY_RE.test(token);

export interface NewKey {
  name: string;
  quota?: Partial<KeyRecord["quota"]>;
  limit?: Partial<KeyRecord["limit"]>;
}

/** Creates a key and returns its record and the plaintext key, which is not stored anywhere. */
export async function createKey(redis: RedisPipeline, opts: NewKey, now = Date.now()): Promise<{ record: KeyRecord; key: string }> {
  const id = randomBytes(4).toString("hex");
  const key = `${KEY_PREFIX}${id}_${randomBytes(24).toString("base64url")}`;
  const f: Record<string, string> = {
    hash: sha256(key),
    name: opts.name,
    created: new Date(now).toISOString(),
    disabled: "0",
    quota_deep: String(opts.quota?.deep ?? 0),
    quota_fast: String(opts.quota?.fast ?? 0),
    limit_deep: String(opts.limit?.deep ?? 0),
    limit_fast: String(opts.limit?.fast ?? 0),
  };
  await redis([["HSET", keyHash(id), ...Object.entries(f).flat()], ["SADD", KEY_SET, id]]);
  return { record: toRecord(id, f), key };
}

/** The record for a managed key, or null if it is malformed, unknown, revoked or disabled. */
export async function lookupKey(redis: RedisPipeline, token: string): Promise<KeyRecord | null> {
  const m = token.match(KEY_RE);
  if (!m) return null;
  const [raw] = await redis([["HGETALL", keyHash(m[1])]]);
  const f = fields(raw);
  if (!f.hash) return null;
  const a = Buffer.from(f.hash, "hex");
  const b = Buffer.from(sha256(token), "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const record = toRecord(m[1], f);
  return record.disabled ? null : record;
}

export async function listKeys(redis: RedisPipeline): Promise<KeyRecord[]> {
  const [ids] = await redis([["SMEMBERS", KEY_SET]]);
  const list = Array.isArray(ids) ? ids.map(String).sort() : [];
  if (!list.length) return [];
  const raws = await redis(list.map((id) => ["HGETALL", keyHash(id)]));
  return list.map((id, i) => ({ id, f: fields(raws[i]) })).filter((x) => x.f.hash).map((x) => toRecord(x.id, x.f));
}

/** Sets fields of an existing key; false if the id is unknown. */
export async function updateKey(
  redis: RedisPipeline,
  id: string,
  change: { disabled?: boolean; name?: string; quota?: Partial<KeyRecord["quota"]>; limit?: Partial<KeyRecord["limit"]> },
): Promise<boolean> {
  const [exists] = await redis([["EXISTS", keyHash(id)]]);
  if (!num(exists)) return false;
  const f: Record<string, string> = {};
  if (change.disabled !== undefined) f.disabled = change.disabled ? "1" : "0";
  if (change.name !== undefined) f.name = change.name;
  for (const k of ["deep", "fast"] as const) {
    if (change.quota?.[k] !== undefined) f[`quota_${k}`] = String(change.quota[k]);
    if (change.limit?.[k] !== undefined) f[`limit_${k}`] = String(change.limit[k]);
  }
  if (Object.keys(f).length) await redis([["HSET", keyHash(id), ...Object.entries(f).flat()]]);
  return true;
}

/** Deletes a key for good (its usage history stays until it expires). */
export async function revokeKey(redis: RedisPipeline, id: string): Promise<boolean> {
  const [n] = await redis([["DEL", keyHash(id)], ["SREM", KEY_SET, id]]);
  return num(n) > 0;
}

export async function keyUsage(redis: RedisPipeline, id: string, month: string): Promise<KeyUsage> {
  const [raw] = await redis([["HGETALL", usageHash(id, month)]]);
  const f = fields(raw);
  return { fast: num(f.fast), deep: num(f.deep), message: num(f.message) };
}
