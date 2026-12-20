import { describe, expect, it } from "vitest";
import { vouchedFor } from "@/lib/analyzers/fusion";
import { localReputation, popularRank, popularRankOfHost } from "@/lib/analyzers/reputation";
import { signal } from "@/lib/analyzers/types";
import { parseTarget } from "@/lib/analyzers/url";
import popular from "@/lib/data/crux-popular.json";

const pop = (w: number) => signal("reputation", "tranco_rank", w, { rank: 1 });
const firstOf = (bucket: string) => (popular.buckets as Record<string, string>)[bucket].split("\n")[0];

describe("vouching brake (security review of #77)", () => {
  it("only the first 10,000 vouch; 50k and 100k keep their weight but do not vouch", () => {
    expect(vouchedFor([pop(-3.5)])).toBe(true);
    expect(vouchedFor([pop(-2.8)])).toBe(true);
    expect(vouchedFor([pop(-1.8)])).toBe(false);
  });

  it("popularity never vouches against a strong red signal; the official brand domain still does", () => {
    const red = signal("brand", "brand_impersonation", 2.4);
    expect(vouchedFor([pop(-3.5), red])).toBe(false);
    expect(vouchedFor([pop(-3.5), signal("lexical", "y", 1.9)])).toBe(true);
    expect(vouchedFor([signal("brand", "official_brand_domain", -3), red])).toBe(true);
  });

  it("beyond 10,000 only the domain itself and its www host inherit its popularity", () => {
    const d50 = firstOf("50000");
    expect(popularRank(d50)).toBe(50_000);
    expect(popularRankOfHost(parseTarget(`https://${d50}/`))).toBe(50_000);
    expect(popularRankOfHost(parseTarget(`https://www.${d50}/`))).toBe(50_000);
    expect(popularRankOfHost(parseTarget(`https://login-check.${d50}/`))).toBeNull();
    expect(localReputation(parseTarget(`https://login-check.${d50}/`)).signals.some((s) => s.id === "tranco_rank")).toBe(false);
    const d1 = firstOf("1000");
    expect(popularRankOfHost(parseTarget(`https://mail.${d1}/`))).toBe(1000);
  });
});
