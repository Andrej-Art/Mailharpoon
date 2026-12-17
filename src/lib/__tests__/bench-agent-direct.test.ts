import { describe, expect, it, vi } from "vitest";

// The direct arms (mailharpoon_deep / mailharpoon_fast) call checkUrl in process. Their answers go
// through the same check as MCP answers before anything is stored. checkUrl is stubbed here.
const answer = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/lib/mcp/check", () => ({ checkUrl: async () => answer.value }));
const { runMailharpoon, WebRiskAbort, webRiskInAnswer } = await import("../../../scripts/bench-agent/agent");

const base = { decision: "allow", score: 12, summary: "No signs of phishing found." };

describe("bench-agent: direct arms and Google Web Risk", () => {
  it("returns an answer whose lists do not include Web Risk", async () => {
    answer.value = { ...base, lists_checked: ["URLhaus", "Quad9"] };
    expect(await runMailharpoon("https://x.test/", "deep", false, true)).toMatchObject({ decision: "allow", probability: 12 });
  });

  it("stops the run for an answer that names Web Risk, carries an advisory or has no lists", async () => {
    for (const v of [{ ...base, lists_checked: ["Google Web Risk"] }, { ...base, lists_checked: [], advisory: { type: "MALWARE" } }, { ...base }]) {
      answer.value = v;
      await expect(runMailharpoon("https://x.test/", "deep", false, true)).rejects.toBeInstanceOf(WebRiskAbort);
    }
  });

  it("lets error answers without lists pass, but not ones that name Web Risk", () => {
    expect(webRiskInAnswer(undefined, { isError: true })).toBeNull();
    expect(webRiskInAnswer({ lists_checked: ["Google Web Risk"] }, { isError: true })).toMatch(/Google Web Risk/);
    expect(webRiskInAnswer({ advisory: {} }, { isError: true })).toMatch(/advisory/);
  });
});
