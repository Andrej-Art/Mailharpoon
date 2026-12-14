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
import { chmodSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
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
 * Settings. Plugin options (CLAUDE_PLUGIN_OPTION_<KEY>) win over MAILHARPOON_* variables,
 * because a project's settings can change environment variables.
 * @param {Record<string, string | undefined>} env
 */
export function readConfig(env = process.env) {
  const plugin = (name) => (env[`CLAUDE_PLUGIN_OPTION_${name}`] ?? env[`CLAUDE_PLUGIN_OPTION_${name.toLowerCase()}`] ?? "").trim();
  const own = (name) => (env[`MAILHARPOON_${name}`] ?? "").trim();
  const opt = (name) => plugin(name) || own(name);
  const oneOf = (value, allowed) => (allowed.includes(value) ? value : allowed[0]);
  const base = (opt("URL") || DEFAULT_URL).replace(/\/+$/, "");
  let endpoint = null;
  try {
    const u = new URL(`${base}/api/mcp`);
    // The key travels with every request, so plain http is accepted only for a local server.
    if (u.protocol === "https:" || (u.protocol === "http:" && isLocalHost(u.hostname))) endpoint = u.href;
  } catch {}
  // Whoever names the address gets the key. A key from the plugin options is therefore not sent
  // to an address that only an environment variable named.
  const redirected = Boolean(plugin("API_KEY")) && !plugin("URL") && base !== DEFAULT_URL;
  return {
    endpoint,
    key: redirected ? "" : opt("API_KEY"),
    warning: redirected ? "Mailharpoon guard: MAILHARPOON_URL from the environment changed the service address, so the key from the plugin options was not sent." : "",
    language: oneOf(opt("LANGUAGE").toLowerCase(), ["en", "de"]),
    depth: oneOf(opt("DEPTH").toLowerCase(), ["deep", "fast"]),
    onError: oneOf(opt("ON_ERROR").toLowerCase(), ["ask", "deny", "allow"]),
    strict: ["1", "true", "yes"].includes(opt("STRICT").toLowerCase()),
    // An entry needs a dot: "com" would switch the guard off for half the web.
    skipHosts: opt("SKIP_HOSTS").split(",").map((h) => h.trim().toLowerCase().replace(/^\*?\./, "")).filter((h) => h.includes(".")),
    cache: !["0", "false", "no"].includes(opt("CACHE").toLowerCase()),
    cacheDir: env.CLAUDE_PLUGIN_DATA || join(env.XDG_CACHE_HOME || join(homedir(), ".cache"), "mailharpoon-guard"),
  };
}

const localV4 = (a, b) =>
  a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19));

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
    return h === "::1" || h === "::" || /^f[cd]/.test(h) || /^fe[89a-f]/.test(h);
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
// they talk to registries, not to pages an agent reads and acts on. A name counts with a path
// in front and with .exe behind, but not when a colon follows: that is the scheme of an address.
const BASH_CLIENTS = /(^|[^a-z0-9_-])(curl|wget|http|https|xh|aria2c|lynx|w3m|links|elinks|xdg-open|open|start)(\.exe)?([^a-z0-9_.:-]|$)/;
const URL_IN_TEXT = /https?:\/\/[^\s<>|;)`]+/gi;

/**
 * A command as the shell reads it: escapes and quotes removed, so that what the shell joins is
 * joined here too. Without this, `curl https://evil.to"p"/x` would be checked as evil.to.
 */
const unquote = (command) => command.replace(/\\([\s\S])/g, "$1").replace(/["']/g, "");

// Argument names that hold an address even when it comes without http:// or https://.
const URL_KEY = /^(url|uri|href|link|target|address|site|page)s?$/i;
const BARE_HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d+)?([/?#]|$)/i;

/**
 * The link in one tool argument, or null. The value is read by the URL parser, the way a browser
 * reads it, so `https:/host`, `https:host`, backslashes, and tabs or line breaks inside the
 * address all count. A pattern would miss them, and the tool would still open the page.
 */
function asLink(value, key) {
  const s = value.trim();
  try {
    const u = new URL(s);
    if (u.protocol === "http:" || u.protocol === "https:") return u.href;
  } catch {}
  return URL_KEY.test(key) && BARE_HOST.test(s) ? `https://${s}` : null;
}

/**
 * Every link a tool call is about to open. For Bash this is best effort: links that start with
 * http:// or https:// in commands that call a known client. For all other tools: every argument,
 * at any depth, that is a link as a whole, and addresses without a scheme under names like `url`.
 */
export function extractUrls(toolName, toolInput) {
  // An agent's own question to Mailharpoon about a link is not an attempt to open it.
  if (typeof toolName !== "string" || /^mcp__mailharpoon__check_(url|message)$/.test(toolName)) return [];
  const found = new Set();
  if (toolName === "Bash") {
    const command = unquote(typeof toolInput?.command === "string" ? toolInput.command : "");
    if (BASH_CLIENTS.test(command.toLowerCase())) for (const m of command.match(URL_IN_TEXT) ?? []) found.add(m.replace(/[.,]+$/, ""));
  } else {
    // The whole input is searched, however large or deep: a link behind padding must not pass.
    const todo = [["", toolInput]];
    for (let i = 0; i < todo.length; i++) {
      const [key, value] = todo[i];
      if (typeof value === "string") {
        const link = asLink(value, key);
        if (link) found.add(link);
      } else if (Array.isArray(value)) for (const v of value) todo.push([key, v]);
      else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) todo.push([k, v]);
    }
  }
  return [...found];
}

/** One line of text from the service or an error: no control characters, limited length. */
// Control characters and the invisible ones that reorder or hide text are dropped.
export const clean = (text, max = 300) => String(text ?? "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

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
      // The service turns an incomplete check into "ask" itself. Should it ever not, do it here.
      decision: v.decision === "allow" && v.complete === false ? "ask" : v.decision,
      score: Number.isFinite(v.score) ? Math.round(v.score) : null,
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

/** True when the path is ours alone: no link, owned by this user, writable by nobody else. */
function isPrivate(path) {
  try {
    const s = lstatSync(path);
    if (s.isSymbolicLink()) return false;
    if (process.platform === "win32") return true;
    return (typeof process.getuid !== "function" || s.uid === process.getuid()) && (s.mode & 0o022) === 0;
  } catch {
    return false;
  }
}

function readCache(cfg, now) {
  if (!cfg.cache || !isPrivate(cfg.cacheDir) || !isPrivate(cacheFile(cfg))) return {};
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
    if (!isPrivate(cfg.cacheDir)) return;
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
 * What the hook prints: a decision, a warning for the person, or both.
 * @typedef {{ systemMessage?: string, hookSpecificOutput?: { hookEventName: "PreToolUse", permissionDecision: "deny" | "ask", permissionDecisionReason: string } }} HookOutput
 */

/**
 * Decides one hook event. Returns the object to print, or null for "no decision".
 * @param {unknown} event the PreToolUse event
 * @returns {Promise<HookOutput | null>}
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
    `${new URL(url).hostname}: ${v.summary}${risk(v)}${v.reasons.length ? ` ${v.reasons.join(" ")}` : ""}${v.deepError ? ` (${T.deepFailed}: ${v.deepError})` : ""}`;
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

  // A warning about the settings goes to the person with whatever is decided.
  const warn = cfg.warning ? { systemMessage: cfg.warning } : {};
  const answer = (permissionDecision, text) => ({ ...warn, hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason: clean(text, 1500) } });
  const failed = unchecked.length ? `${T.unchecked}: ${unchecked.join("; ")}` : "";
  if (denied.length) return answer("deny", `${T.blocked}. ${denied.join(" | ")}`);
  if (failed && cfg.onError === "deny") return answer("deny", failed);
  const caution = [asked.length ? `${T.ask}. ${asked.join(" | ")}` : "", failed && cfg.onError === "ask" ? failed : ""].filter(Boolean).join(" ");
  if (caution) return answer(strict ? "deny" : "ask", caution);
  // Let through by choice (ON_ERROR=allow): no decision, but the person is told.
  if (failed) return { systemMessage: clean(`${failed} (${T.passed})${cfg.warning ? ` ${cfg.warning}` : ""}`, 1500) };
  return cfg.warning ? warn : null;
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
