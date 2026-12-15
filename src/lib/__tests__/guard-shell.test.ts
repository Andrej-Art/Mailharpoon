import { execFileSync, spawnSync } from "node:child_process";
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

// Cases that the guard README names as a limit. They are not red tests; they document the limit.
const DOCUMENTED_LIMITS: { command: string; why: string }[] = [
  { command: "curl 'evil.invalid/?https://good.example.org/'", why: "address without a scheme (README: not seen)" },
  { command: "curl 'evil.invalid/x' https://good.example.org/", why: "address without a scheme (README: not seen)" },
  { command: "curl -K - <<< 'url = evil.invalid'", why: "address without a scheme (README: not seen)" },
  { command: "curl 'h'{ttps:/,ttps:/}'/evil.invalid/'", why: "pattern that spells an address piece by piece (README: not seen)" },
];
// Found by these cases, not a documented limit: the guard reads `<< 2` inside `$(( ))` as a heredoc
// that ends at a line `2`, skips the `curl` line in between, and reports nothing. `it.fails` keeps
// the case running: it turns red as soon as the guard is fixed, then the marker goes.
const KNOWN_BUGS = new Set(["echo $(( ((1)) << 2 ))\ncurl https://evil.invalid/\n2"]);
const limitOf = (command: string) => DOCUMENTED_LIMITS.find((l) => l.command === command);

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
  writeFileSync(path.join(dir, "curl"), `#!/bin/sh\nexec ${JSON.stringify(real)} --noproxy '*' --connect-to ::127.0.0.1:9 -s -o /dev/null --max-time 2 -w 'HOST %{url_effective}\\n' "$@"\n`);
  chmodSync(path.join(dir, "curl"), 0o755);
  // The real sudo resets PATH and would run the real curl: stand in for it, so `sudo -u root curl …` stays inside the wrapper.
  writeFileSync(path.join(dir, "sudo"), `#!/bin/sh\nwhile [ "\${1#-}" != "$1" ]; do case "$1" in -u|-g|-h|-p|-C|-D|-R|-T|-U) shift 2;; *) shift;; esac; done\nexec "$@"\n`);
  chmodSync(path.join(dir, "sudo"), 0o755);
  // The wrapper only counts if it prints the address it was given and does not need the network.
  // curl exits with 7 here (nothing listens on the port); only its printed address matters.
  const probe = spawnSync("/bin/bash", ["-c", "curl https://probe.invalid/"], { env: shellEnv(), encoding: "utf8", timeout: 10000 });
  curlWorks = /HOST https:\/\/probe\.invalid\//.test(probe.stdout ?? "");
  if (!curlWorks) console.warn("guard-shell: curl is missing or behaves differently here; only the extractLinks half runs.");
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function curlHosts(command: string): string[] {
  let out = "";
  try {
    out = execFileSync("/bin/bash", ["-c", command], { env: shellEnv(), encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "ignore"] });
  } catch (e) {
    out = String((e as { stdout?: string }).stdout ?? "");
  }
  return [...out.matchAll(/HOST (\S*)/g)].filter((m) => m[1]) // an empty address: curl refused it (exit 3) and connected to nothing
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

  for (const { file, command } of cases) {
    const limit = limitOf(command);
    const name = `${file}: ${JSON.stringify(command)}`;
    if (limit) {
      it.skip(`documented limit (${limit.why}): ${name}`, () => {});
      continue;
    }
    (KNOWN_BUGS.has(command) ? it.fails : it)(KNOWN_BUGS.has(command) ? `known bug in guard.mjs: ${name}` : name, () => {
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
