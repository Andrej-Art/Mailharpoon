import { describe, expect, it } from "vitest";
import parity from "@/lib/model/parity.json";
import platformParity from "@/lib/model/platform-parity.json";
import { FEATURE_NAMES } from "@/lib/analyzers/lexical-features";

// The parity fixtures hold invented names only (ml/synthetic_parity.py): every label carries the marker
// token "zq" + 6-10 letters and digits with at least two digits; besides that only a few names reserved for
// documentation. A fixture written from training or test data would fail here.
const MARKER = /zq(?=(?:[a-z0-9]*\d){2})[a-z0-9]{6,10}/;
const FIXED = new Set(["example.com", "example.net", "example.org", "iana.org"]);
const firstLabel = (name: string) => name.split(".")[0];

describe("parity fixtures are synthetic", () => {
  const domains = parity as { domain: string; features: number[]; p: number }[];
  const hosts = platformParity as { host: string }[];

  it("every domain fixture is invented or reserved", () => {
    for (const { domain } of domains) expect(FIXED.has(domain) || MARKER.test(firstLabel(domain)), domain).toBe(true);
  });

  it("every platform fixture is invented", () => {
    for (const { host } of hosts) expect(MARKER.test(firstLabel(host)), host).toBe(true);
  });

  // Independent of the model: which names score below 0.5 changes with every model, so only the inputs are checked.
  it("the domain fixtures cover hosting platforms and include the unremarkable documentation names", () => {
    const free = FEATURE_NAMES.indexOf("is_free_hosting");
    expect(domains.filter((d) => d.features[free] === 1).length).toBeGreaterThanOrEqual(10);
    for (const name of FIXED) expect(domains.some((d) => d.domain === name), name).toBe(true);
  });
});
