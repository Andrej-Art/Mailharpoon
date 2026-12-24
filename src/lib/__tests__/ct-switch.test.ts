import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeReputation, ctMode } from "@/lib/analyzers/reputation";
import { parseTarget } from "@/lib/analyzers/url";

const urls: string[] = [];

beforeEach(() => {
  urls.length = 0;
  vi.stubEnv("MH_RDAP", "off");
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    urls.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    return new Response("unavailable", { status: 503 });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("MH_CT switch for crt.sh", () => {
  it("reads MH_CT", () => {
    expect(ctMode({})).toBe("on");
    expect(ctMode({ MH_CT: "" })).toBe("on");
    expect(ctMode({ MH_CT: "on" })).toBe("on");
    expect(ctMode({ MH_CT: "off" })).toBe("off");
    expect(ctMode({ MH_CT: "yes" })).toBe("off");
  });

  it("MH_CT=off makes no crt.sh request and reports not queried, not failed", async () => {
    vi.stubEnv("MH_RDAP", "off"); // no name server lookup in a test
    vi.stubEnv("MH_CT", "off");
    const r = await analyzeReputation(parseTarget("https://unranked-mh-ct-test-domain.com/login"));
    expect(urls.filter((u) => u.includes("crt.sh"))).toHaveLength(0);
    expect(r.data?.ctNote).toBe("not_queried");
    expect(r.data?.certCount).toBeNull();
  });

  it("without MH_CT crt.sh is asked, and a failed lookup stays failed", async () => {
    const r = await analyzeReputation(parseTarget("https://unranked-mh-ct-test-domain.com/login"));
    expect(urls.filter((u) => u.startsWith("https://crt.sh/"))).toHaveLength(1);
    expect(r.data?.ctNote).toBe("failed");
  });
});
