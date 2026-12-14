#!/usr/bin/env node
// Mailharpoon link guard: a Claude Code PreToolUse hook.
//
// Before an agent opens a link (WebFetch, a browser or fetch tool of an MCP server, curl or wget
// in Bash), this hook asks Mailharpoon and
//   - blocks the call when Mailharpoon says "deny",
//   - hands the decision to the person when it says "ask" or could not check,
//   - stays silent when it says "allow", so the normal permission flow continues. It never
//     approves a call on its own.
//
// It reads the hook event from stdin and answers on stdout as the hooks reference describes
// (https://code.claude.com/docs/en/hooks). No dependencies, Node 18 or newer.
//
// Settings, as environment variables (MAILHARPOON_*) or as options of the plugin:
//   MAILHARPOON_URL         base address of the service, default https://mailharpoon.vercel.app
//   MAILHARPOON_API_KEY     personal key (mh_live_…), sent as a bearer token
//   MAILHARPOON_LANGUAGE    de | en (default en): language of the reasons
//   MAILHARPOON_DEPTH       deep (default) | fast: fast reads only the address
//   MAILHARPOON_ON_ERROR    ask (default) | deny | allow: what to do when no check was possible
//   MAILHARPOON_STRICT      1 = treat "ask" as "deny" (for agents that run unattended)
//   MAILHARPOON_SKIP_HOSTS  comma-separated hosts that are not checked (subdomains included)
//   MAILHARPOON_CACHE       0 = do not remember verdicts for 15 minutes
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { isIP } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_URL = "https://mailharpoon.vercel.app";
/** Links checked per tool call. More than that and the person decides. */
export const MAX_URLS = 8;
const CACHE_TTL_MS = 15 * 60_000;
const CACHE_MAX = 500;
const FAST_TIMEOUT_MS = 8_000;
const DEEP_TIMEOUT_MS = 70_000;

const TEXT = {
  en: {
    blocked: "Mailharpoon blocked this link",
    ask: "Mailharpoon advises caution with this link",
    unchecked: "Mailharpoon could not check this link",
    tooMany: (n) => `${n} links in one call, only the first ${MAX_URLS} were checked`,
    risk: "risk",
    deepFailed: "the full check failed",
    passed: "let through unchecked",
  },
  de: {
    blocked: "Mailharpoon hat diesen Link blockiert",
    ask: "Mailharpoon rät bei diesem Link zur Vorsicht",
    unchecked: "Mailharpoon konnte diesen Link nicht prüfen",
    tooMany: (n) => `${n} Links in einem Aufruf, nur die ersten ${MAX_URLS} wurden geprüft`,
    risk: "Risiko",
    deepFailed: "die gründliche Prüfung ist gescheitert",
    passed: "ungeprüft durchgelassen",
  },
};

/**
 * Settings from the environment; plugin options arrive as CLAUDE_PLUGIN_OPTION_<KEY>.
 * @param {Record<string, string | undefined>} env
 */
export function readConfig(env = process.env) {
  const opt = (name) => (env[`MAILHARPOON_${name}`] ?? env[`CLAUDE_PLUGIN_OPTION_${name}`] ?? env[`CLAUDE_PLUGIN_OPTION_${name.toLowerCase()}`] ?? "").trim();
  const oneOf = (value, allowed) => (allowed.includes(value) ? value : allowed[0]);
  const base = (opt("URL") || DEFAULT_URL).replace(/\/+$/, "");
  let endpoint = null;
  try {
    const u = new URL(`${base}/api/mcp`);
    // The key travels with every request, so plain http is accepted only for a local server.
    if (u.protocol === "https:" || (u.protocol === "http:" && isLocalHost(u.hostname))) endpoint = u.href;
  } catch {}
  return {
    endpoint,
    key: opt("API_KEY"),
    language: oneOf(opt("LANGUAGE").toLowerCase(), ["en", "de"]),
    depth: oneOf(opt("DEPTH").toLowerCase(), ["deep", "fast"]),
    onError: oneOf(opt("ON_ERROR").toLowerCase(), ["ask", "deny", "allow"]),
    strict: ["1", "true", "yes"].includes(opt("STRICT").toLowerCase()),
    skipHosts: opt("SKIP_HOSTS").split(",").map((h) => h.trim().toLowerCase().replace(/^\*?\./, "")).filter(Boolean),
    cache: !["0", "false", "no"].includes(opt("CACHE").toLowerCase()),
    cacheDir: env.CLAUDE_PLUGIN_DATA || join(env.XDG_CACHE_HOME || join(homedir(), ".cache"), "mailharpoon-guard"),
  };
}

const localV4 = (a, b) => a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);

/** Hosts that only exist on this machine or network. They are never sent to the service. */
export function isLocalHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!h) return true;
  const v = isIP(h);
  if (v === 4) {
    const [a, b] = h.split(".").map(Number);
    return localV4(a, b);
  }
  if (v === 6) {
    // An IPv4 address written as IPv6 (::ffff:203.0.113.5, which URL turns into ::ffff:cb00:7105)
    // is as public or as private as the IPv4 address inside it.
    const mapped = h.match(/^::ffff:(?:(\d+)\.(\d+)\.\d+\.\d+|([0-9a-f]{1,4}):[0-9a-f]{1,4})$/);
    if (mapped) return mapped[3] ? localV4(parseInt(mapped[3], 16) >> 8, parseInt(mapped[3], 16) & 255) : localV4(Number(mapped[1]), Number(mapped[2]));
    return h === "::1" || h === "::" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h);
  }
  if (!h.includes(".")) return true;
  return /(^|\.)(localhost|local|internal|intranet|lan|home|corp|home\.arpa|test|example|invalid)$/.test(h);
}

const onList = (hostname, hosts) => hosts.some((h) => hostname === h || hostname.endsWith(`.${h}`));

/** The address as the service gets it: without credentials and fragment. null if it is no http(s) link. */
export function forCheck(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.username = "";
    u.password = "";
    u.hash = "";
    return u;
  } catch {
    return null;
  }
}

// Programs that fetch or open an address. Package managers and git are left out on purpose:
// they talk to registries, not to pages an agent reads and acts on.
// A client counts with a path in front of it (/usr/bin/curl) and in quotes ("curl").
const BASH_CLIENTS = /(^|[\s;&|(`$"'\/\\])(curl|wget|http|https|xh|aria2c|lynx|w3m|links|elinks|xdg-open|open|start)["']?(\s|$)/;
const URL_IN_TEXT = /https?:\/\/[^\s"'`<>|;\\)]+/gi;
const WHOLE_URL = /^https?:\/\/\S+$/i;

/**
 * Every link a tool call is about to open. For Bash this is best effort: links in commands that
 * call a known client and that start with http:// or https://. For all other tools: every
 * argument, at any depth, that is a link as a whole.
 */
export function extractUrls(toolName, toolInput) {
  // The guard's own questions to Mailharpoon must not be guarded, or they would loop.
  if (typeof toolName !== "string" || /mailharpoon/i.test(toolName)) return [];
  const found = new Set();
  if (toolName === "Bash") {
    const command = typeof toolInput?.command === "string" ? toolInput.command : "";
    if (BASH_CLIENTS.test(command)) for (const m of command.match(URL_IN_TEXT) ?? []) found.add(m.replace(/[.,]+$/, ""));
  } else {
    // The whole input is searched, however large or deep: a link behind padding must not pass.
    const todo = [toolInput];
    for (let i = 0; i < todo.length; i++) {
      const value = todo[i];
      if (typeof value === "string") {
        const s = value.trim();
        if (WHOLE_URL.test(s)) found.add(s);
      } else if (value && typeof value === "object") for (const v of Object.values(value)) todo.push(v);
    }
  }
  return [...found];
}

/** One line of text from the service or an error: no control characters, limited length. */
export const clean = (text, max = 300) => String(text ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** Calls check_url on the MCP endpoint. Resolves to the verdict or to { error }. */
export async function checkUrl(cfg, url, depth, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(cfg.endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(depth === "deep" ? DEEP_TIMEOUT_MS : FAST_TIMEOUT_MS),
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(cfg.key ? { authorization: `Bearer ${cfg.key}` } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_url", arguments: { url, depth, language: cfg.language } } }),
    });
    const body = await res.text();
    if (!res.ok) return { error: res.status === 401 ? "the API key was refused (401)" : `the service answered ${res.status}` };
    const message = parseRpc(body, res.headers.get("content-type") ?? "");
    if (!message) return { error: "the service sent an answer this hook does not understand" };
    if (message.error) return { error: clean(message.error.message ?? "the service reported an error") };
    const result = message.result;
    if (result?.isError) return { error: clean(result.content?.[0]?.text ?? "the check failed") };
    const v = result?.structuredContent;
    if (!v || !["allow", "ask", "deny"].includes(v.decision)) return { error: "the service sent no decision" };
    return {
      decision: v.decision,
      score: Number.isFinite(v.score) ? Math.round(v.score) : null,
      domain: clean(v.domain, 120),
      summary: clean(v.summary),
      reasons: (Array.isArray(v.reasons) ? v.reasons : []).slice(0, 2).map((r) => clean(r?.text, 200)).filter(Boolean),
    };
  } catch (e) {
    return { error: e?.name === "TimeoutError" ? "the service did not answer in time" : "the service could not be reached" };
  }
}

/** The JSON-RPC response from a plain JSON body or from a server-sent event stream. */
export function parseRpc(body, contentType) {
  // In a stream, events are separated by a blank line and the data lines of one event belong together.
  const candidates = contentType.includes("text/event-stream")
    ? body.split(/\r?\n\r?\n/).map((event) => event.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).replace(/^ /, "")).join("\n")).filter(Boolean)
    : [body];
  // The response is the last message; anything before it is a notification.
  for (const c of candidates.reverse()) {
    try {
      const m = JSON.parse(c);
      if (m && typeof m === "object" && ("result" in m || "error" in m)) return m;
    } catch {}
  }
  return null;
}

// A clean verdict is remembered for a short time, as nothing but a hash of the address and the
// time. The directory belongs to the user: a shared temp directory would let another local user
// plant an entry. Doubtful and denied links are asked again every time.
const cacheFile = (cfg) => join(cfg.cacheDir, "verdicts.json");
const cacheKey = (cfg, url) => createHash("sha256").update(`${cfg.endpoint}\n${cfg.depth}\n${url}`).digest("hex");

function readCache(cfg, now) {
  if (!cfg.cache) return {};
  try {
    const data = JSON.parse(readFileSync(cacheFile(cfg), "utf8"));
    return Object.fromEntries(Object.entries(data ?? {}).filter(([k, at]) => /^[0-9a-f]{64}$/.test(k) && typeof at === "number" && now >= at && now - at < CACHE_TTL_MS));
  } catch {
    return {};
  }
}

function writeCache(cfg, entries) {
  if (!cfg.cache) return;
  try {
    mkdirSync(cfg.cacheDir, { recursive: true, mode: 0o700 });
    chmodSync(cfg.cacheDir, 0o700);
    const kept = Object.fromEntries(Object.entries(entries).sort((a, b) => b[1] - a[1]).slice(0, CACHE_MAX));
    const tmp = `${cacheFile(cfg)}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(kept), { mode: 0o600 });
    renameSync(tmp, cacheFile(cfg));
  } catch {}
}

/** The verdict for one link: the address first, then the full check unless the address settles it. */
async function verdictFor(cfg, url, fetchImpl) {
  const fast = await checkUrl(cfg, url, "fast", fetchImpl);
  if (fast.error || fast.decision !== "ask" || cfg.depth === "fast") return fast;
  const deep = await checkUrl(cfg, url, "deep", fetchImpl);
  // The address alone was already doubtful. A failed full check must not turn that into "unchecked".
  return deep.error ? { ...fast, deepError: deep.error } : deep;
}

/**
 * Decides one hook event. Returns the object to print, or null for "no decision".
 * @param {unknown} event the PreToolUse event
 */
export async function decide(event, cfg, { fetchImpl = fetch, now = Date.now() } = {}) {
  const T = TEXT[cfg.language];
  if (!event || typeof event !== "object" || event.hook_event_name !== "PreToolUse") return null;
  const all = extractUrls(event.tool_name, event.tool_input).map(forCheck).filter((u) => u && !isLocalHost(u.hostname) && !onList(u.hostname.toLowerCase(), cfg.skipHosts));
  const urls = [...new Set(all.map((u) => u.href))];
  if (urls.length === 0) return null;
  // Nobody is there to answer a question in these modes, so "ask" has to mean "no".
  const strict = cfg.strict || event.permission_mode === "bypassPermissions" || event.permission_mode === "dontAsk";

  // The service's summary usually names the score already; add it only when it does not.
  const risk = (v) => (v.score === null || v.summary.includes(`${v.score}/100`) ? "" : ` (${T.risk} ${v.score}/100)`);
  const line = (url, v) =>
    `${v.domain || new URL(url).hostname}: ${v.summary}${risk(v)}${v.reasons.length ? ` ${v.reasons.join(" ")}` : ""}${v.deepError ? ` (${T.deepFailed}: ${v.deepError})` : ""}`;
  const denied = [], asked = [], unchecked = [];
  if (!cfg.endpoint) unchecked.push("MAILHARPOON_URL must be an https address");
  else {
    const cache = readCache(cfg, now);
    const checked = urls.slice(0, MAX_URLS);
    const verdicts = await Promise.all(checked.map((url) => (cache[cacheKey(cfg, url)] ? { decision: "allow", cached: true } : verdictFor(cfg, url, fetchImpl))));
    let dirty = false;
    // In the order of the call, so that the same call always gives the same text.
    verdicts.forEach((v, i) => {
      const url = checked[i];
      if (v.error) unchecked.push(`${new URL(url).hostname}: ${v.error}`);
      else if (v.decision === "deny") denied.push(line(url, v));
      else if (v.decision === "ask") asked.push(line(url, v));
      else if (!v.cached) {
        cache[cacheKey(cfg, url)] = now;
        dirty = true;
      }
    });
    if (dirty) writeCache(cfg, cache);
    if (urls.length > MAX_URLS) asked.push(T.tooMany(urls.length));
  }

  const answer = (permissionDecision, text) => ({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason: clean(text, 1500) } });
  const failed = unchecked.length ? `${T.unchecked}: ${unchecked.join("; ")}` : "";
  if (denied.length) return answer("deny", `${T.blocked}. ${denied.join(" | ")}`);
  if (failed && cfg.onError === "deny") return answer("deny", failed);
  const caution = [asked.length ? `${T.ask}. ${asked.join(" | ")}` : "", failed && cfg.onError === "ask" ? failed : ""].filter(Boolean).join(" ");
  if (caution) return answer(strict ? "deny" : "ask", caution);
  // Let through by choice (ON_ERROR=allow): no decision, but the person is told.
  if (failed) return { systemMessage: clean(`${failed} (${T.passed})`, 1500) };
  return null;
}

async function main() {
  const cfg = readConfig();
  let out;
  try {
    const chunks = [];
    for await (const c of process.stdin) chunks.push(c);
    out = await decide(JSON.parse(Buffer.concat(chunks).toString("utf8")), cfg);
  } catch {
    // A hook that crashes would let the call through unchecked. Fall back to the error policy.
    const reason = `${TEXT[cfg.language].unchecked}: the hook failed on this event`;
    out = cfg.onError === "allow" ? { systemMessage: reason } : { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: cfg.onError === "deny" || cfg.strict ? "deny" : "ask", permissionDecisionReason: reason } };
  }
  if (out) process.stdout.write(JSON.stringify(out));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
