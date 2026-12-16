import { describe, expect, it } from "vitest";
import { kbOrgsAt } from "@/lib/analyzers/brand-kb";
import { cpuMs } from "./cpu-time";

describe("brand knowledge base", () => {
  // Must stay the first lookup in this file: each test file gets the module fresh.
  it("answers the first lookup by domain without normalising every name it holds", () => {
    let orgs: string[] = [];
    // Normalising all of the about 100,000 names took about 330 ms of CPU time on the first
    // lookup; looking up one domain takes about 25 ms.
    expect(cpuMs(() => (orgs = kbOrgsAt("paypal.com")))).toBeLessThan(150);
    expect(orgs).toContain("paypal");
    expect(kbOrgsAt("nothing.example")).toEqual([]);
  });
});
