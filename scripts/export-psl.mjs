// Writes src/lib/data/public-suffixes.dat: the Public Suffix List exactly as the installed tldts holds it, in the list's
// own format. The training code (ml/features.py) reads this file, so a host has the same registrable domain in training and
// in the service. Run it after every update of tldts: node scripts/export-psl.mjs. The test site-parity.test.ts fails until then.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const FILE = path.join(ROOT, "src/lib/data/public-suffixes.dat");

export async function publicSuffixes() {
  const pkg = path.join(ROOT, "node_modules/tldts");
  // The data file is an ES module without a file type of its own.
  const source = readFileSync(path.join(pkg, "dist/es6/src/data/trie.js"), "utf8").replace(/\/\/# sourceMappingURL.*/, "");
  const t = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
  const offsets = [];
  let at = 0;
  for (const n of t.edgeLength) {
    offsets.push(at);
    at += n;
  }
  // Flags of a node: 1 = ICANN rule, 2 = private rule.
  const rules = { 1: [], 2: [] };
  const walk = (node, name, prefix) => {
    for (const kind of [1, 2]) if (name && t.nodeFlags[node] & kind) rules[kind].push(prefix + name);
    for (let e = t.edgeStart[node]; e < t.edgeStart[node + 1]; e++) {
      const label = t.labelText.slice(offsets[e], offsets[e] + t.edgeLength[e]);
      walk(t.edgeChild[e], name ? `${label}.${name}` : label, prefix);
    }
  };
  walk(t.rulesRoot, "", "");
  walk(t.exceptionsRoot, "", "!");
  const version = JSON.parse(readFileSync(path.join(pkg, "package.json"), "utf8")).version;
  return [
    `// Public Suffix List (https://publicsuffix.org/list/), Mozilla Public License 2.0 (https://mozilla.org/MPL/2.0/).`,
    `// As held by tldts ${version}; written by scripts/export-psl.mjs, not by hand.`,
    "// ===BEGIN ICANN DOMAINS===", ...rules[1].sort(), "// ===END ICANN DOMAINS===",
    "// ===BEGIN PRIVATE DOMAINS===", ...rules[2].sort(), "// ===END PRIVATE DOMAINS===", "",
  ].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = await publicSuffixes();
  writeFileSync(FILE, text);
  console.log(`${path.relative(ROOT, FILE)}: ${text.split("\n").filter((l) => l && !l.startsWith("//")).length} rules`);
}
