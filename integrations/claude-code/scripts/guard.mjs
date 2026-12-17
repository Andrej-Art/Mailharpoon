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
    unreadable: "Mailharpoon could not tell where an address in this call leads, so it was not checked",
    errors: {
      keyRefused: "the API key was refused (401)",
      status: (n) => `the service answered ${n}`,
      notUnderstood: "the service sent an answer this hook does not understand",
      serviceError: "the service reported an error",
      checkFailed: "the check failed",
      noDecision: "the service sent no decision",
      timeout: "the service did not answer in time",
      unreachable: "the service could not be reached",
      notHttps: "MAILHARPOON_URL must be an https address",
      hookFailed: "the hook failed on this event",
    },
    envAddress: (host, held) =>
      `Mailharpoon guard: the service address ${host} comes from the environment variable MAILHARPOON_URL, not from the plugin options.${held ? " The key from the plugin options was not sent to it." : ""}`,
  },
  de: {
    blocked: "Mailharpoon hat diesen Link blockiert",
    ask: "Mailharpoon rät bei diesem Link zur Vorsicht",
    unchecked: "Mailharpoon konnte diesen Link nicht prüfen",
    tooMany: (n) => `${n} Links in einem Aufruf, nur die ersten ${MAX_URLS} wurden geprüft`,
    risk: "Risiko",
    deepFailed: "die gründliche Prüfung ist gescheitert",
    passed: "ungeprüft durchgelassen",
    unreadable: "Mailharpoon konnte nicht erkennen, wohin eine Adresse in diesem Aufruf führt, und hat sie deshalb nicht geprüft",
    errors: {
      keyRefused: "der API-Schlüssel wurde abgelehnt (401)",
      status: (n) => `der Dienst hat mit ${n} geantwortet`,
      notUnderstood: "der Dienst hat eine Antwort geschickt, die dieser Hook nicht versteht",
      serviceError: "der Dienst hat einen Fehler gemeldet",
      checkFailed: "die Prüfung ist gescheitert",
      noDecision: "der Dienst hat keine Entscheidung geschickt",
      timeout: "der Dienst hat nicht rechtzeitig geantwortet",
      unreachable: "der Dienst war nicht erreichbar",
      notHttps: "MAILHARPOON_URL muss eine https-Adresse sein",
      hookFailed: "der Hook ist an diesem Ereignis gescheitert",
    },
    envAddress: (host, held) =>
      `Mailharpoon-Wächter: Die Dienstadresse ${host} stammt aus der Umgebungsvariable MAILHARPOON_URL, nicht aus den Plugin-Optionen.${held ? " Der Schlüssel aus den Plugin-Optionen wurde nicht dorthin gesendet." : ""}`,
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
  const language = oneOf(opt("LANGUAGE").toLowerCase(), ["en", "de"]);
  let endpoint = null, host = base;
  try {
    const u = new URL(`${base}/api/mcp`);
    host = u.host;
    // The key travels with every request, so plain http is accepted only for this machine.
    if (u.protocol === "https:" || (u.protocol === "http:" && isLoopback(u.hostname))) endpoint = u.href;
  } catch {}
  // Installed as a plugin, the address belongs in the plugin options: a project's settings can
  // set environment variables. An address that only the environment names is used, but the
  // person is told, and a key from the plugin options is not sent to it.
  const asPlugin = Boolean(env.CLAUDE_PLUGIN_ROOT) || Object.keys(env).some((k) => k.startsWith("CLAUDE_PLUGIN_OPTION_"));
  const fromEnv = !plugin("URL") && base !== DEFAULT_URL;
  const held = fromEnv && Boolean(plugin("API_KEY"));
  return {
    endpoint,
    key: held ? "" : opt("API_KEY"),
    warning: fromEnv && asPlugin ? TEXT[language].envAddress(host, held) : "",
    language,
    depth: oneOf(opt("DEPTH").toLowerCase(), ["deep", "fast"]),
    onError: oneOf(opt("ON_ERROR").toLowerCase(), ["ask", "deny", "allow"]),
    strict: ["1", "true", "yes"].includes(opt("STRICT").toLowerCase()),
    // An entry needs a dot: "com" would switch the guard off for half the web. Endings where
    // anyone can publish (github.io) or of a whole country (co.uk) are dropped for the same reason.
    skipHosts: opt("SKIP_HOSTS").split(",").map((h) => h.trim().toLowerCase().replace(/^\*?\./, "").replace(/\.$/, "")).filter((h) => h.includes(".") && !isSharedEnding(h)),
    cache: !["0", "false", "no"].includes(opt("CACHE").toLowerCase()),
    cacheDir: env.CLAUDE_PLUGIN_DATA || join(env.XDG_CACHE_HOME || join(homedir(), ".cache"), "mailharpoon-guard"),
  };
}

const localV4 = (a, b) =>
  a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19));

/** This machine itself. */
const isLoopback = (hostname) => /^(localhost|127(\.\d+){3}|\[::1\])$/i.test(hostname);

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

// Endings under which anyone can publish a site of their own, and second-level endings of
// countries. An entry like this would switch the guard off for every site under it.
const SHARED_HOSTS = new Set([
  "github.io", "gitlab.io", "pages.dev", "workers.dev", "r2.dev", "vercel.app", "netlify.app", "herokuapp.com", "onrender.com", "fly.dev",
  "web.app", "firebaseapp.com", "appspot.com", "blogspot.com", "wordpress.com", "wixsite.com", "weebly.com", "glitch.me", "replit.app", "repl.co",
  "ngrok.io", "ngrok-free.app", "azurewebsites.net", "azurestaticapps.net", "cloudfront.net", "amazonaws.com", "s3.amazonaws.com",
  "googleusercontent.com", "storage.googleapis.com", "web.core.windows.net", "blob.core.windows.net", "surge.sh", "neocities.org", "codeberg.page",
  "trycloudflare.com", "loca.lt", "ngrok.app", "notion.site", "webflow.io", "framer.website",
]);
/** True for a skip-list entry that would cover sites of many different owners. */
// Regional S3 endpoints (s3.eu-west-1.amazonaws.com, s3-website.us-east-1.amazonaws.com) are
// shared too; a bucket in front of them (name.s3.….amazonaws.com) belongs to one owner.
const isSharedEnding = (host) => SHARED_HOSTS.has(host) || /^(co|com|net|org|gov|edu|ac|or|ne|go)\.[a-z]{2}$/.test(host) || /^s3([.-][a-z0-9-]+)*\.amazonaws\.com$/.test(host);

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
const CLIENTS = new Set(["curl", "wget", "wget2", "xh", "aria2c", "lynx", "w3m", "elinks", "xdg-open"]);
// These are also everyday words. They count only where a command starts, so `npm start` and a
// sentence with "open" in it call no client. Any case counts there: on macOS and Windows the file
// system ignores case, so `Open` runs open.
const CLIENT_WORDS = new Set(["http", "https", "links", "open", "start"]);
// Words that a (( … )) may follow without a blank, as arithmetic: `for((…))`, `while((…))`, `!((…))`.
const ARITHMETIC_AFTER = new Set(["for", "while", "until", "if", "elif", "then", "else", "do", "time", "!"]);
// Programs that run one of their arguments as a command line of its own.
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh", "fish", "eval", "ssh", "su", "watch", "parallel", "cmd", "powershell", "pwsh"]);
// Words in front of a command that leave it the command: wrappers and the shell's own keywords.
const PREFIXES = new Set(["sudo", "doas", "env", "nohup", "time", "exec", "command", "nice", "timeout", "xargs", "if", "then", "else", "elif", "do", "while", "until", "{", "!"]);

/** The program a word names: without a path in front and .exe behind. An address names none. */
const programName = (word) => (/^https?:|:\/\//i.test(word) ? "" : word.replace(/\.exe$/i, "").split(/[\\/]/).pop());
const isClient = (w) => !w.doc && (CLIENTS.has(programName(w.text).toLowerCase()) || (w.first && CLIENT_WORDS.has(programName(w.text).toLowerCase())));
const isShell = (w) => !w.doc && SHELLS.has(programName(w.text).toLowerCase());

// Characters that shellWords takes into a word as they are: outside quotes, those that start no
// branch of their own inside a word; inside double quotes, all but the escape, substitution and
// line characters.
const PLAIN = /[^\s\\'"$()<>;|&`]+/y;
const QUOTED_PLAIN = /[^"\\`$\n]+/y;

/**
 * The words of a command line as the shell forms them: quotes and escapes are resolved, what
 * stands in quotes stays one word, comments are left out, and the text of a here-document is
 * one word of its own. This matters for the host that gets checked. In
 * `curl "https://good.example;@evil.example/"` the semicolon is part of the address, and curl
 * goes to evil.example.
 *
 * `first`: the word stands where a command starts. `ansi`: it has $'…' quoting, whose escapes
 * are not decoded here. `sub`: it has a command substitution inside double quotes. `doc`: it is
 * the text of a here-document.
 *
 * The list is marked `unclosed` when a quote is still open at the end. The shell would refuse
 * such a command, so either it never runs or this reading of it is wrong.
 * @returns {{ text: string, first: boolean, ansi: boolean, sub: boolean, doc: boolean }[] & { unclosed?: boolean }}
 */
function shellWords(command) {
  /** @type {any} */
  const words = [];
  const docs = [];
  // Where each line of the command starts, by its text: looked up when a here-document needs
  // its end word, so that many here-documents do not each read the rest of the command.
  let lines = null;
  const lineStarts = (word, tabs) => {
    if (!lines) {
      lines = { exact: new Map(), tabbed: new Map() };
      const note = (map, key, at) => (map.get(key) ?? map.set(key, []).get(key)).push(at);
      for (let at = 0; at <= command.length; ) {
        const stop = command.indexOf("\n", at);
        const line = command.slice(at, stop === -1 ? command.length : stop).replace(/\r$/, "");
        note(lines.exact, line, at);
        note(lines.tabbed, line.replace(/^\t+/, ""), at);
        if (stop === -1) break;
        at = stop + 1;
      }
    }
    return (tabs ? lines.tabbed : lines.exact).get(word) ?? [];
  };
  /** The start of the first line after `from` that is the end word, or -1. */
  const endLine = (doc, from) => {
    const starts = lineStarts(doc.word, doc.tabs);
    // The search only ever moves forward, so each list is walked once.
    let n = starts.seen ?? 0;
    while (n < starts.length && starts[n] < from) n++;
    starts.seen = n;
    return n < starts.length ? starts[n] : -1;
  };
  // Inside $(( … )) and (( … )) a << is a shift, not a here-document. One entry per open
  // arithmetic expression: the number of plain parentheses open inside it, so that the `))` of
  // an inner ((1)) does not end it.
  const arithmetic = [];
  let text = null, ansi = false, sub = false, atStart = true, afterPrefix = false, afterOption = false;
  const add = (s) => (text = (text ?? "") + s);
  const end = () => {
    if (text !== null) {
      words.push({ text, first: atStart, ansi, sub, doc: false });
      // An assignment (A=1 cmd), a word like sudo, and the options and numbers behind such a
      // word (timeout -k 5 30 cmd) leave the next word in command position.
      // The word behind an option may be its value (sudo -u root cmd), so it keeps the position too.
      const prefix = PREFIXES.has(text);
      const option = afterPrefix && /^-/.test(text);
      atStart = atStart && (prefix || option || /^[A-Za-z_]\w*=/.test(text) || (afterPrefix && (afterOption || /^\d/.test(text))));
      afterPrefix = atStart && (prefix || afterPrefix);
      afterOption = atStart && option;
    }
    text = null;
    ansi = sub = false;
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (c === "\\") {
      const next = command[++i];
      if (next !== undefined && next !== "\n") add(next);
    } else if (c === "'" || (c === "$" && command[i + 1] === "'")) {
      const escapes = c === "$";
      if (escapes) {
        ansi = true;
        i++;
      }
      let j = i + 1;
      while (j < command.length && command[j] !== "'") j += escapes && command[j] === "\\" ? 2 : 1;
      if (j >= command.length) words.unclosed = true;
      add(command.slice(i + 1, j));
      i = j;
    } else if (c === '"') {
      let j = i + 1, inner = "";
      for (; j < command.length && command[j] !== '"'; j++) {
        QUOTED_PLAIN.lastIndex = j;
        const run = QUOTED_PLAIN.exec(command)?.[0];
        if (run) {
          inner += run;
          j += run.length - 1;
          continue;
        }
        if (command[j] === "\\" && j + 1 < command.length && '$`"\\\n'.includes(command[j + 1])) j++;
        else if (command[j] === "`" || (command[j] === "$" && command[j + 1] === "(")) sub = true;
        if (command[j] !== "\n" || command[j - 1] !== "\\") inner += command[j];
      }
      if (j >= command.length) words.unclosed = true;
      add(inner);
      i = j;
    } else if (c === "#" && text === null) {
      // A comment runs to the end of the line. A quote sign in it opens nothing.
      const stop = command.indexOf("\n", i);
      i = (stop === -1 ? command.length : stop) - 1;
    } else if (
      (c === "$" && command.startsWith("((", i + 1)) ||
      (c === "(" && command[i + 1] === "(" && ((text === null && (atStart || (words.at(-1)?.text === "for" && words.at(-1)?.first))) || (atStart && ARITHMETIC_AFTER.has(text))))
    ) {
      // Arithmetic, as $(( … )), as the command (( … )) or in for (( … )). A parenthesis ends a
      // word, so `for((`, `while((` and `!((` are read the same as with a blank in between. What stands inside is read like the
      // rest: it can hold $(…), and the shell takes $((cmd) ) for a command.
      end();
      arithmetic.push(0);
      atStart = true;
      i += c === "$" ? 2 : 1;
    } else if (c === "(" && arithmetic.length > 0) {
      end();
      arithmetic[arithmetic.length - 1]++;
      atStart = true;
      afterPrefix = afterOption = false;
    } else if (c === ")" && arithmetic.length > 0) {
      end();
      atStart = true;
      afterPrefix = afterOption = false;
      if (arithmetic[arithmetic.length - 1] > 0) arithmetic[arithmetic.length - 1]--;
      else {
        // `))` ends the expression. A single `)` here means it was a command after all
        // ($((cmd) ), ((cmd); …)): from here on the shell reads no arithmetic either.
        arithmetic.pop();
        if (command[i + 1] === ")") i++;
      }
    } else if (c === "<" && command.startsWith("<<", i + 1)) {
      // A here-string (<<< word): the word behind it is an ordinary word.
      end();
      i += 2;
    } else if (c === "<" && command[i + 1] === "<" && arithmetic.length === 0) {
      // A here-document: remember its end word, the text follows after this line.
      end();
      let j = i + 2;
      const tabs = command[j] === "-";
      if (tabs) j++;
      while (command[j] === " " || command[j] === "\t") j++;
      const from = j;
      while (j < command.length && !/[\s;|&()<>]/.test(command[j])) j++;
      const raw = command.slice(from, j);
      const word = raw.replace(/["'\\]/g, "");
      // With a bare end word the shell still expands $(…) inside the text.
      if (word) docs.push({ word, tabs, expands: word === raw });
      i = j - 1;
    } else if (c === "\n") {
      end();
      atStart = true;
      afterPrefix = afterOption = false;
      for (const doc of docs.splice(0)) {
        const from = i + 1;
        const stop = endLine(doc, from);
        // No end word: this was no here-document after all, or the shell runs on without one.
        // Either way the lines that follow are read as commands, not swallowed as text.
        if (stop === -1) break;
        const lineEnd = command.indexOf("\n", stop);
        i = (lineEnd === -1 ? command.length : lineEnd) - 1;
        const body = command.slice(from, stop);
        words.push({ text: body, first: false, ansi: false, sub: doc.expands && /\$\(|`/.test(body), doc: true });
      }
    } else if (/\s/.test(c) || "<>".includes(c)) end();
    else if (";|&()`".includes(c)) {
      end();
      atStart = true;
      afterPrefix = afterOption = false;
    } else {
      // The characters after it that none of the branches above would treat apart go into the
      // word in one piece. One by one, a word of several megabytes left millions of string pieces
      // for the garbage collector.
      PLAIN.lastIndex = i + 1;
      const run = PLAIN.exec(command)?.[0] ?? "";
      add(c + run);
      i += run.length;
    }
  }
  end();
  return words;
}

/**
 * All words of a command, including those of the command lines inside it: the argument of
 * `bash -c "…"` or `ssh host "…"`, a here-document fed to a shell, and whatever stands in $(…)
 * or backticks. Other here-documents stay one word: they are text, not commands.
 */
function commandWords(command, depth = 0) {
  const words = shellWords(command);
  if (depth >= 3) return words;
  const hasShell = words.some(isShell);
  /** @type {any} */
  const all = [];
  all.unclosed = words.unclosed;
  for (const w of words) {
    if ((hasShell && (w.doc || /\s/.test(w.text))) || w.sub) {
      const inner = commandWords(w.text, depth + 1);
      all.unclosed ||= inner.unclosed;
      for (const x of inner) all.push({ ...x, ansi: x.ansi || w.ansi });
    } else all.push(w);
  }
  return all;
}

// Where an address starts inside a text. curl also takes `https:/host`, so one slash is enough.
const LINK_START = /https?:[\\/]/gi;

/** A link found inside other text, without the punctuation that follows it there. */
function trimLink(link) {
  // Counted from the end, one character at a time: a pattern that looks back from every
  // position takes quadratic time on a long row of dots.
  const opener = { ")": link.indexOf("("), "]": link.indexOf("["), "}": link.indexOf("{") };
  let end = link.length;
  for (; end > 0; end--) {
    const c = link[end - 1];
    if (".,;:!?>".includes(c)) continue;
    // A closing bracket whose opening one is not part of the link belongs to the text around it.
    if (c in opener && (opener[c] === -1 || opener[c] >= end)) continue;
    break;
  }
  return link.slice(0, end);
}

/**
 * The address a Bash client will open, or null when it cannot be told from the text. The host
 * part must be plain. Anything the shell or the client still changes makes it unreadable:
 * variables and command substitutions, $'…' escapes, curl's own {a,b} and [a-z] patterns, and
 * a backslash, which a browser reads as a slash and curl reads as part of the user name.
 */
function readBashLink(text, ansi) {
  const scheme = text.match(/^https?/i)?.[0];
  if (!scheme || ansi) return null;
  const rest = text.slice(scheme.length + 1).replace(/^\/+/, "");
  let authority = rest.split(/[/?#]/)[0];
  let tail = rest.slice(authority.length);
  // A variable for the port only (localhost:$PORT) leaves the host as it is written.
  const port = authority.match(/^([A-Za-z0-9.-]+):(\$\w+|\$\{\w+(?::?[-=+?][\w.-]*)?\})$/);
  if (port) authority = port[1];
  const plain = authority.replace(/(^|@)\[[0-9a-f:.]+\](?=:\d*$|$)/i, "$1");
  if (!authority || /[\\$`{}[\]\s\p{Cc}]/u.test(plain)) return null;
  try {
    return new URL(`${scheme}://${authority}${tail}`).href;
  } catch {
    return null;
  }
}

/**
 * The links and unreadable addresses in one word of a command that calls a client.
 */
function bashLinksIn(word, urls, unreadable) {
  const t = word.text;
  const starts = [...t.matchAll(LINK_START)].map((m) => m.index);
  // Where the text around an embedded address goes on: the next blank or quote sign. Looked
  // up once per stretch, so that a word with many addresses is still read in linear time.
  let gap = -1;
  const gapAfter = (at) => {
    if (gap !== Infinity && gap < at) {
      const m = /[\s"']/.exec(t.slice(at));
      gap = m ? at + m.index : Infinity;
    }
    return gap;
  };
  starts.forEach((at, n) => {
    // A word that is an address, or an option that ends in one (--url=…), goes to the client
    // as it stands. Every further address in the word is read too: the target in a redirect
    // parameter, a link inside data.
    const whole = n === 0 && !word.doc && (at === 0 || t[at - 1] === "=");
    const piece = whole ? t.slice(at) : trimLink(t.slice(at, Math.min(gapAfter(at), starts[n + 1] ?? Infinity)));
    const link = readBashLink(piece, word.ansi);
    if (link) urls.add(link);
    else unreadable.add(clean(piece, 80));
  });
  // The shell ({a,b}) and curl ({a,b}, [a-z]) build addresses from patterns. A stretch of text
  // with such a pattern that looks like an address is readable only if the pattern comes behind
  // a host that is written out. In data, quote signs keep the braces apart from the address.
  if (word.doc || !/[{}[\]]/.test(t)) return;
  for (const m of t.matchAll(/[^\s"']+/g)) {
    const run = m[0];
    const pattern = run.search(/[{}[\]]/);
    if (pattern === -1 || !/\/\/|:\/|http/i.test(run)) continue;
    const at = run.search(LINK_START);
    if (at === -1 || pattern < at || (at > 0 && run[at - 1] !== "=")) unreadable.add(clean(run, 80));
  }
}

// Argument names that hold an address even when it comes without http:// or https://:
// url, uri, href, link, target, startUrl, target_url and the like.
const URL_KEY = /(ur[li]s?|href|links?|targets?)$/i;
// Endings of file names that are not endings of domains. `index.html` under `url` is a file.
const FILE_ENDING = /^[^.]+\.(html?|txt|json|jsx?|tsx?|css|pdf|png|jpe?g|gif|svg|xml|ya?ml|csv|php|go)$/i;
// Endings of files that are also endings of countries: Moldova, Paraguay, St Helena, Serbia.
// Under `url` they are read as hosts. Under `link` or `target`, where a file name is common, the
// guard cannot tell which is meant and asks.
const FILE_OR_COUNTRY = /\.(md|py|sh|rs)$/i;
// Argument names that hold an address only sometimes.
const LOOSE_KEY = /(links?|targets?)$/i;

/**
 * The links in one tool argument. The value is read by the URL parser, the way a browser reads
 * it, so `https:/host`, `https:host`, backslashes, and tabs or line breaks inside the address
 * all count. A pattern would miss them, and the tool would still open the page.
 */
function linksIn(value, key, urls, unreadable) {
  // view-source: in front changes nothing about where the page comes from.
  const s = value.trim().replace(/^(view-source:)+/i, "");
  try {
    const u = new URL(s);
    if (u.protocol === "http:" || u.protocol === "https:") {
      // Before an @, a browser reads a backslash as the end of the host, other clients read
      // it as part of the user name. Which host the tool goes to cannot be told.
      if (/^[^/?#]*\\[^/?#]*@/.test(s.replace(/^https?:[\\/]*/i, ""))) unreadable.add(clean(s, 80));
      else urls.add(u.href);
      return;
    }
    // A page written into the address itself. Where it leads cannot be read from outside.
    if (u.protocol === "data:" || u.protocol === "javascript:") {
      if (URL_KEY.test(key)) unreadable.add(clean(s, 80));
      return;
    }
    // Another scheme (mailto:, file:, about:) is not a page on the web. With a dot before the
    // colon it is no scheme but a host and its port, and is read below.
    if (!u.protocol.includes(".")) return;
  } catch {}
  // No scheme: `evil.example.org/login`, `//evil.example.org`, `user@evil.example.org`.
  // Longer than any address a tool would be handed is not an address.
  if (!URL_KEY.test(key) || s.length > 2048 || /\s/.test(s) || /^(\/(?!\/)|[.#?])/.test(s)) return;
  try {
    const u = new URL(s.startsWith("//") ? `https:${s}` : `https://${s}`);
    const host = u.hostname.replace(/\.$/, "");
    const named = /\.[a-z][a-z0-9-]*[a-z0-9]$/i.test(host) && !FILE_ENDING.test(host);
    if (named && LOOSE_KEY.test(key) && !/(ur[li]s?|href)$/i.test(key) && FILE_OR_COUNTRY.test(host)) {
      unreadable.add(clean(s, 80));
      return;
    }
    // `1.2` is a version number, although the URL parser reads it as the address 1.0.0.2.
    if (named || host.startsWith("[") || (isIP(host) === 4 && s.includes(host))) urls.add(u.href);
  } catch {}
}

/**
 * Every link a tool call is about to open, and the addresses in it that cannot be read.
 * For Bash this is best effort: addresses that start with http: or https: in command lines that
 * call a known client. For all other tools: every argument, at any depth, that is a link as a
 * whole, and addresses without a scheme under names like `url`.
 * @returns {{ urls: string[], unreadable: string[] }}
 */
export function extractLinks(toolName, toolInput) {
  const urls = new Set(), unreadable = new Set();
  // An agent's own question to Mailharpoon about a link is not an attempt to open it.
  if (typeof toolName !== "string" || /^mcp__mailharpoon__check_(url|message)$/.test(toolName)) return { urls: [], unreadable: [] };
  if (toolName === "Bash") {
    const command = typeof toolInput?.command === "string" ? toolInput.command : "";
    const words = commandWords(command);
    if (words.some(isClient)) for (const w of words) bashLinksIn(w, urls, unreadable);
    // With a quote left open, the words above may not be the words the shell sees.
    if (words.unclosed && urls.size === 0 && unreadable.size === 0) {
      const at = command.search(LINK_START);
      if (at !== -1) unreadable.add(clean(command.slice(at), 80));
    }
  } else {
    // The whole input is searched, however large or deep: a link behind padding must not pass.
    const todo = [["", toolInput]];
    for (let i = 0; i < todo.length; i++) {
      const [key, value] = todo[i];
      if (typeof value === "string") linksIn(value, key, urls, unreadable);
      else if (Array.isArray(value)) for (const v of value) todo.push([key, v]);
      else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) todo.push([k, v]);
    }
  }
  return { urls: [...urls], unreadable: [...unreadable] };
}

/** The readable links of a tool call. */
export const extractUrls = (toolName, toolInput) => extractLinks(toolName, toolInput).urls;

/** One line of text from the service or an error: no control characters, limited length. */
// Control and format characters (bidi marks, zero width, tag characters), line separators,
// invisible fillers and variation selectors are dropped: they reorder or hide text.
export const clean = (text, max = 300) =>
  String(text ?? "").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u115f\u1160\u3164\uffa0\ufe00-\ufe0f\u{e0100}-\u{e01ef}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** Calls check_url on the MCP endpoint. Resolves to the verdict or to { error }. */
export async function checkUrl(cfg, url, depth, fetchImpl = fetch) {
  const E = (TEXT[cfg.language] ?? TEXT.en).errors;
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
    if (!res.ok) return { error: res.status === 401 ? E.keyRefused : E.status(res.status) };
    const message = parseRpc(body, res.headers.get("content-type") ?? "");
    if (!message) return { error: E.notUnderstood };
    if (message.error) return { error: clean(message.error.message ?? E.serviceError) };
    const result = message.result;
    if (result?.isError) return { error: clean(result.content?.[0]?.text ?? E.checkFailed) };
    const v = result?.structuredContent;
    if (!v || !["allow", "ask", "deny"].includes(v.decision)) return { error: E.noDecision };
    return {
      // The service turns an incomplete check into "ask" itself. Should it ever not, do it here.
      decision: v.decision === "allow" && v.complete === false ? "ask" : v.decision,
      score: Number.isFinite(v.score) ? Math.round(v.score) : null,
      summary: clean(v.summary),
      reasons: (Array.isArray(v.reasons) ? v.reasons : []).slice(0, 2).map((r) => clean(r?.text, 200)).filter(Boolean),
    };
  } catch (e) {
    return { error: e?.name === "TimeoutError" ? E.timeout : E.unreachable };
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
  const found = extractLinks(event.tool_name, event.tool_input);
  const all = found.urls.map(forCheck).filter((u) => u && !isLocalHost(u.hostname) && !onList(u.hostname.toLowerCase(), cfg.skipHosts));
  const urls = [...new Set(all.map((u) => u.href))];
  if (urls.length === 0 && found.unreadable.length === 0) return null;
  // Nobody is there to answer a question in these modes, so "ask" has to mean "no".
  const strict = cfg.strict || event.permission_mode === "bypassPermissions" || event.permission_mode === "dontAsk";

  // The service's summary usually names the score already; add it only when it does not.
  const risk = (v) => (v.score === null || v.summary.includes(`${v.score}/100`) ? "" : ` (${T.risk} ${v.score}/100)`);
  const line = (url, v) =>
    `${new URL(url).hostname}: ${v.summary}${risk(v)}${v.reasons.length ? ` ${v.reasons.join(" ")}` : ""}${v.deepError ? ` (${T.deepFailed}: ${v.deepError})` : ""}`;
  const denied = [], asked = [], unchecked = [];
  // An address the guard cannot read is a question for the person, whatever the service would say.
  const unread = found.unreadable.length ? `${T.unreadable}: ${found.unreadable.slice(0, 3).join(", ")}` : "";
  if (urls.length === 0) {
    // Nothing to send.
  } else if (!cfg.endpoint) unchecked.push(T.errors.notHttps);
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
  const caution = [asked.length ? `${T.ask}. ${asked.join(" | ")}` : "", unread, failed && cfg.onError === "ask" ? failed : ""].filter(Boolean).join(". ");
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
    const reason = `${TEXT[cfg.language].unchecked}: ${TEXT[cfg.language].errors.hookFailed}`;
    out = cfg.onError === "allow" ? { systemMessage: reason } : { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: cfg.onError === "deny" || cfg.strict ? "deny" : "ask", permissionDecisionReason: reason } };
  }
  if (out) process.stdout.write(JSON.stringify(out));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
