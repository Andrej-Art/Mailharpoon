// Manages API keys of the hosted MCP endpoint in Redis (same variables as the app:
// KV_REST_API_URL/KV_REST_API_TOKEN or UPSTASH_REDIS_REST_URL/_TOKEN).
//
//   npm run mcp:keys -- create --name "Acme agent" [--deep 2000] [--fast 50000] [--limit-deep 60] [--limit-fast 600]
//   npm run mcp:keys -- list [--month 2026-12]
//   npm run mcp:keys -- usage <id> [--month 2026-12]
//   npm run mcp:keys -- set <id> [--name …] [--deep N] [--fast N] [--limit-deep N] [--limit-fast N]
//   npm run mcp:keys -- disable <id> | enable <id> | revoke <id>
//
// --deep/--fast are monthly quotas (0 = unlimited; message checks count as deep), --limit-* are
// checks per 10 minutes (0 = server default). The plaintext key is printed once, on create.
import { createKey, keyUsage, listKeys, monthOf, revokeKey, updateKey, type KeyRecord } from "../src/lib/mcp/keys";
import { redisConfig, redisPipeline } from "../src/lib/redis";

function flags(args: string[]): { pos: string[]; opt: Record<string, string> } {
  const pos: string[] = [];
  const opt: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) opt[args[i].slice(2)] = args[++i] ?? "";
    else pos.push(args[i]);
  }
  return { pos, opt };
}

const int = (v: string | undefined, name: string): number | undefined => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`--${name} needs a whole number ≥ 0`);
  return n;
};

const shown = (n: number, unit = "") => (n ? `${n}${unit}` : "–");

function settings(opt: Record<string, string>) {
  return {
    quota: { deep: int(opt.deep, "deep"), fast: int(opt.fast, "fast") },
    limit: { deep: int(opt["limit-deep"], "limit-deep"), fast: int(opt["limit-fast"], "limit-fast") },
  };
}

const strip = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, opt } = flags(rest);
  if (!redisConfig()) throw new Error("Redis is not configured (KV_REST_API_URL / UPSTASH_REDIS_REST_URL and token)");
  const month = opt.month ?? monthOf(Date.now());

  switch (cmd) {
    case "create": {
      if (!opt.name) throw new Error('create needs --name "…"');
      const s = settings(opt);
      const { record, key } = await createKey(redisPipeline, { name: opt.name, quota: strip(s.quota), limit: strip(s.limit) });
      console.log(`id:    ${record.id}\nname:  ${record.name}\nquota: deep ${shown(record.quota.deep, "/month")}, fast ${shown(record.quota.fast, "/month")}`);
      console.log(`\nkey (shown only now, store it safely):\n${key}`);
      return;
    }
    case "list": {
      const keys = await listKeys(redisPipeline);
      if (!keys.length) return console.log("no keys");
      const usage = await Promise.all(keys.map((k) => keyUsage(redisPipeline, k.id, month)));
      console.log(`usage in ${month}`);
      console.log(["id", "name", "state", "deep+msg / quota", "fast / quota", "created"].join("\t"));
      keys.forEach((k: KeyRecord, i) => {
        const u = usage[i];
        console.log([k.id, k.name, k.disabled ? "disabled" : "active", `${u.deep + u.message} / ${shown(k.quota.deep)}`, `${u.fast} / ${shown(k.quota.fast)}`, k.created.slice(0, 10)].join("\t"));
      });
      return;
    }
    case "usage": {
      if (!pos[0]) throw new Error("usage needs a key id");
      console.log(JSON.stringify({ id: pos[0], month, ...(await keyUsage(redisPipeline, pos[0], month)) }));
      return;
    }
    case "set":
    case "disable":
    case "enable": {
      if (!pos[0]) throw new Error(`${cmd} needs a key id`);
      const s = settings(opt);
      const change =
        cmd === "set" ? { name: opt.name, quota: strip(s.quota), limit: strip(s.limit) } : { disabled: cmd === "disable" };
      if (!(await updateKey(redisPipeline, pos[0], change))) throw new Error(`unknown key id ${pos[0]}`);
      console.log(`${pos[0]}: ${cmd === "set" ? "updated" : `${cmd}d`}`);
      return;
    }
    case "revoke": {
      if (!pos[0]) throw new Error("revoke needs a key id");
      if (!(await revokeKey(redisPipeline, pos[0]))) throw new Error(`unknown key id ${pos[0]}`);
      console.log(`${pos[0]}: revoked`);
      return;
    }
    default:
      console.log("usage: npm run mcp:keys -- create|list|usage|set|disable|enable|revoke … (see scripts/mcp-keys.mts)");
      process.exitCode = cmd ? 1 : 0;
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
