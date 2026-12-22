import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fixtures from "./fixtures/site-parity.json";
import { analyzeLexical } from "@/lib/analyzers/lexical";
import { hostParts, siteOf, splitHost } from "@/lib/analyzers/lexical-features";
import { parseTarget } from "@/lib/analyzers/url";
import { FILE, publicSuffixes } from "../../../scripts/export-psl.mjs";

const rows = fixtures as [host: string, site: string, label: string | null, suffix: string][];

describe("which website a host belongs to: training and service agree", () => {
  it("both read the same Public Suffix List (after an update of tldts: node scripts/export-psl.mjs)", async () => {
    expect(readFileSync(FILE, "utf8") === (await publicSuffixes())).toBe(true);
  });

  it("every host has the same website, page name and suffix as in Python (ml/site_parity.py)", () => {
    const here = rows.map(([host]) => {
      const { site, label } = siteOf(hostParts(host));
      return [host, site, label, splitHost(host).suffix];
    });
    expect(here).toEqual(rows);
  });

  it("the service uses the platform model exactly for the hosts with a page name", () => {
    for (const [host, site, label] of rows) {
      if (!site) continue; // the bare ending of a registry or a platform
      const ids = analyzeLexical(parseTarget(`https://${host}/`)).signals.map((s) => s.id);
      expect([host, ids.includes("ml_domain") && label !== null, ids.includes("free_hosting") || label === null]).toEqual([host, false, true]);
    }
  });
});
