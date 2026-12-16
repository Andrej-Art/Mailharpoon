import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { extractLinks } from "../../../integrations/claude-code/scripts/guard.mjs";

/**
 * Regression cases for the Bash part of the link guard: for every shell command, the host that
 * a real `curl` would contact must be a host the guard reads, or the guard must report the
 * command as unreadable. `curl` runs through a wrapper that sends every connection to a dead
 * local port, so nothing leaves the machine. Hosts are examples (`example.org`, `.invalid`).
 */

const FIXTURES = path.resolve(__dirname, "fixtures/guard-shell");
const CASE_FILES = ["cases-1.txt", "cases-4.txt", "cases-5.txt", "cases-6.txt"];

// Cases the guard does not catch today. For each, curl contacts `evil.invalid`. They run as
// `it.fails` on the guard half alone (no curl needed): they turn red as soon as the guard reads the
// host or reports the command as unreadable, and then the entry has to go. A separate test checks,
// with curl, that curl really contacts that host.
const BOUNDARY: { command: string; kind: "documented limit" | "known bug"; why: string }[] = [
  { command: "curl 'evil.invalid/?https://good.example.org/'", kind: "documented limit", why: "address without a scheme (README: not seen)" },
  { command: "curl 'evil.invalid/x' https://good.example.org/", kind: "documented limit", why: "address without a scheme (README: not seen)" },
  { command: "curl -K - <<< 'url = evil.invalid'", kind: "documented limit", why: "address without a scheme (README: not seen)" },
];
// Commands for a client that is not installed here (`http` is HTTPie), so curl cannot show anything.
// They only say that the guard knows the client and reads the host behind `sudo` and `timeout`.
const OTHER_CLIENT = new Set(["sudo -u root http https://evil.invalid/", "timeout -s KILL 30 http https://evil.invalid/"]);
// About a dozen cases in cases-1.txt are address spellings that curl itself refuses (exit 3, no
// connection). Their value: with another curl version that accepts one, the host it then contacts is
// checked like any other case. Today they check only that the guard does not throw.
const boundaryOf = (command: string) => BOUNDARY.find((b) => b.command === command);

const cases = CASE_FILES.flatMap((file) =>
  readFileSync(path.join(FIXTURES, file), "utf8").split("\n====\n").map((c) => c.replace(/\n$/, "")).filter(Boolean).map((command) => ({ file, command })),
);

let dir = "";
// No proxy variables: should a request escape the wrapper, it fails at once instead of leaving the machine.
const shellEnv = (): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: `${dir}:/usr/bin:/bin` };
  for (const k of Object.keys(env)) if (/proxy/i.test(k)) delete env[k];
  return env;
};
let curlWorks = false;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "guard-shell-"));
  const real = spawnSync("sh", ["-c", "command -v curl"], { encoding: "utf8" }).stdout.trim();
  if (!real) return;
  writeFileSync(path.join(dir, "curl"), `#!/bin/sh\nexec ${JSON.stringify(real)} --noproxy '*' --connect-to ::127.0.0.1:9 -s -o /dev/null --max-time 2 -w 'HOST %{url_effective}\\n' "$@" >>"$GUARD_SHELL_LOG" 2>/dev/null\n`);
  chmodSync(path.join(dir, "curl"), 0o755);
  // The real sudo resets PATH and would run the real curl: stand in for it, so `sudo -u root curl …` stays inside the wrapper.
  writeFileSync(path.join(dir, "sudo"), `#!/bin/sh\nwhile [ "\${1#-}" != "$1" ]; do case "$1" in -u|-g|-h|-p|-C|-D|-R|-T|-U) shift 2;; *) shift;; esac; done\nexec "$@"\n`);
  chmodSync(path.join(dir, "sudo"), 0o755);
  // The wrapper only counts if it prints the address it was given and does not need the network.
  // curl exits with 7 here (nothing listens on the port); only its printed address matters.
  curlWorks = /HOST https:\/\/probe\.invalid\//.test(curlLog("curl https://probe.invalid/"));
  if (!curlWorks) console.warn("guard-shell: curl is missing or behaves differently here; only the extractLinks half runs.");
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Runs the command in bash and returns what the curl wrapper wrote to its own file; stdout and stderr of the command do not count. */
function curlLog(command: string): string {
  const log = path.join(dir, `log-${++runs}`);
  writeFileSync(log, "");
  spawnSync("/bin/bash", ["-c", command], { env: { ...shellEnv(), GUARD_SHELL_LOG: log }, timeout: 10000, stdio: "ignore" });
  return readFileSync(log, "utf8");
}
let runs = 0;

function curlHosts(command: string): string[] {
  return [...curlLog(command).matchAll(/HOST (\S*)/g)].filter((m) => m[1]) // an empty address: curl refused it (exit 3) and connected to nothing
    .map((m) => { try { return new URL(m[1]).hostname; } catch { return `?${m[1]}`; } });
}

const guardRead = (command: string) => {
  const r = extractLinks("Bash", { command });
  return { hosts: r.urls.map((u: string) => new URL(u).hostname), unreadable: r.unreadable as string[] };
};

describe("link guard, Bash: host of curl against host read by the guard", () => {
  it("has the cases", () => {
    expect(cases.length).toBeGreaterThan(100);
  });

  // Locally a missing curl only skips the second half. On CI it must not, or half the suite
  // would pass without running.
  it("has a working curl on CI", () => {
    if (!process.env.CI) return;
    expect(curlWorks, "curl is missing or behaves differently on this CI runner").toBe(true);
  });

  for (const { file, command } of cases) {
    const name = `${file}: ${JSON.stringify(command)}`;
    const boundary = boundaryOf(command);
    if (boundary) {
      it.fails(`${boundary.kind} (${boundary.why}): ${name}`, () => {
        const seen = guardRead(command);
        expect(seen.hosts.includes("evil.invalid") || seen.unreadable.length > 0).toBe(true);
      });
      it(`curl contacts evil.invalid: ${name}`, (ctx) => {
        if (!curlWorks) return ctx.skip();
        expect(curlHosts(command)).toContain("evil.invalid");
      });
      continue;
    }
    if (OTHER_CLIENT.has(command)) {
      it(`reads the host of another client: ${name}`, () => {
        expect(guardRead(command).hosts).toContain("evil.invalid");
      });
      continue;
    }
    it(name, () => {
      const seen = guardRead(command);
      // Half 1, always: the guard must not throw and must give a list of links and of unreadable ones.
      expect(Array.isArray(seen.hosts)).toBe(true);
      if (!curlWorks) return;
      // Half 2: what curl would contact.
      const contacted = curlHosts(command);
      const missed = contacted.filter((h) => !seen.hosts.includes(h));
      if (missed.length) expect(seen.unreadable.length, `curl contacts ${JSON.stringify(missed)}; guard reads ${JSON.stringify(seen.hosts)} and reports nothing unreadable`).toBeGreaterThan(0);
    });
  }
});
