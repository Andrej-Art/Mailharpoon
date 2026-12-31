import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeBrand } from "@/lib/analyzers/brand";
import { fuse } from "@/lib/analyzers/fusion";
import { analyzeLexical } from "@/lib/analyzers/lexical";
import { analyzeReputation } from "@/lib/analyzers/reputation";
import { parseTarget } from "@/lib/analyzers/url";
import { resetRdapState } from "@/lib/rdap";

const DAY = 86_400_000;
const BOOTSTRAP = { services: [[["com"], ["https://rdap.verisign.com/com/v1/"]]] };
let asked = 0;

/** The registry's answer for one domain; null: not registered. */
function registry(days: number | null, status: string[] = []) {
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("data.iana.org")) return Response.json(BOOTSTRAP);
    if (!url.startsWith("https://rdap.verisign.com/com/v1/domain/")) return new Response("", { status: 503 });
    asked++;
    if (days === null) return new Response("", { status: 404 });
    const at = Date.now() - days * DAY - 3_600_000;
    return Response.json({ status, events: [{ eventAction: "registration", eventDate: new Date(at).toISOString() }, { eventAction: "expiration", eventDate: new Date(at + 11 * 365 * DAY).toISOString() }] });
  });
}

async function rate() {
  // A name nobody has registered: it is not in the DNS, as a domain on hold is not either.
  const t = parseTarget("https://unregistered-mh-registration-test.com/login");
  const rep = await analyzeReputation(t);
  const { verdict, score } = fuse([analyzeLexical(t), analyzeBrand(t), rep]);
  return { verdict, score, note: rep.data?.rdapNote };
}

beforeEach(() => {
  asked = 0;
  resetRdapState();
  vi.stubEnv("MH_CT", "off");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("what the registry says goes into the rating, whatever the DNS says", () => {
  it.each([
    ["on hold, 5 days old", 5, ["client hold"], { verdict: "dangerous", score: 99, note: "ok" }],
    ["5 days old", 5, [], { verdict: "dangerous", score: 92, note: "ok" }],
    ["100 days old", 100, [], { verdict: "dangerous", score: 71, note: "ok" }],
    ["10 years old", 3660, [], { verdict: "safe", score: 25, note: "ok" }],
    ["not registered", null, [], { verdict: "suspicious", score: 48, note: "failed" }],
  ] as const)("%s", async (_, days, status, expected) => {
    registry(days, [...status]);
    expect(await rate()).toEqual(expected);
    expect(asked).toBe(1);
  });

  it("without a query left the age is not checked and changes nothing", async () => {
    vi.stubEnv("RDAP_DAILY_LIMIT", "0");
    registry(5, ["client hold"]);
    expect(await rate()).toEqual({ verdict: "suspicious", score: 48, note: "not_queried" });
    expect(asked).toBe(0);
  });
});
