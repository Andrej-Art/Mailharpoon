import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/scan/route";
import { checkMessage } from "@/lib/mcp/check";
import { parseMessage } from "@/lib/text/parse";

/** A message that is not read in full is never called safe. */
const line = "The garden club meets on the first Monday of the month and talks about roses. ";
const text = (chars: number) => line.repeat(Math.ceil(chars / line.length)).slice(0, chars - 1) + ".";
const mail = (type: string, body: string) => `From: Garden Club <club@shop.example>\nTo: a@example.com\nSubject: News\nContent-Type: ${type}; charset=utf-8\n\n${body}`;
const long: [string, string][] = [
  ["plain text", text(20_001)],
  ["an email", mail("text/plain", text(20_001))],
  ["an HTML email", mail("text/html", `<html><body><p>${text(20_001)}</p></body></html>`)],
  ["pasted HTML", `<p>${text(20_001)}</p><a href="mailto:club@shop.example">Club</a>`],
];

describe("a message longer than what is read", () => {
  it.each(long)("%s counts as incomplete and asks", async (_, raw) => {
    expect(parseMessage(raw).incomplete).toBe(true);
    const r = await checkMessage({ text: raw, locale: "en", ai: false });
    expect(r).toMatchObject({ decision: "ask", verdict: "unknown", complete: false });
  });

  it("is not safe on the website either", async () => {
    const res = await POST(new Request("https://mailharpoon.test/api/scan", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "203.0.113.77" }, body: JSON.stringify({ mode: "message", text: long[0][1], ai: false }) }));
    const events = (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l.replace(/^data: /, "")));
    const report = events.find((e) => e.type === "report").report;
    expect(report.result.verdict).toBe("unknown");
    expect(report.message.incomplete).toBe(true);
  });

  it("a message of which only the beginning was sent is not safe", async () => {
    const send = async (truncated?: boolean) => {
      const res = await POST(new Request("https://mailharpoon.test/api/scan", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "203.0.113.78" }, body: JSON.stringify({ mode: "message", text: text(500), ai: false, truncated }) }));
      return (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((e) => e.type === "report").report.result.verdict;
    };
    expect(await send()).toBe("safe");
    expect(await send(true)).toBe("unknown");
  });

  it("keeps the evidence that was found", async () => {
    const r = await checkMessage({ text: `You have won a prize! Buy a gift card to claim it. ${text(20_001)}`, locale: "en", ai: false });
    expect(r).toMatchObject({ decision: "deny", complete: false });
  });
});

it("a message that is read in full is judged as before", async () => {
  expect(parseMessage(text(20_000))).not.toHaveProperty("incomplete");
  expect(await checkMessage({ text: text(20_000), locale: "en", ai: false })).toMatchObject({ decision: "allow", complete: true });
});
