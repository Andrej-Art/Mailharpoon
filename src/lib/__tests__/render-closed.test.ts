import { expect, it, vi } from "vitest";
import { analyzeRender, browserChecksClosed } from "@/lib/analyzers/render";
import { parseTarget } from "@/lib/analyzers/url";

/** browserChecksClosed() resolves only when both the browser session and the proxy of a check are closed. No browser needed. */
const proxy = vi.hoisted(() => ({ close: () => {}, started: 0 }));
const browser = vi.hoisted(() => ({ close: () => {} }));
vi.mock("@/lib/net/egress-proxy", async (o) => ({
  ...(await o<object>()),
  startEgressProxy: async () => {
    proxy.started++;
    return { url: "http://127.0.0.1:9", close: () => new Promise<void>((resolve) => (proxy.close = resolve)) };
  },
}));
vi.mock("@/lib/render/browser", async (o) => ({
  ...(await o<object>()),
  renderEnabled: () => true,
  acquireBrowser: async () => ({ newPage: () => new Promise(() => {}), release: () => new Promise<void>((resolve) => (browser.close = resolve)) }),
}));

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it("waits for a cancelled check until its browser, however slow, and its proxy are closed", async () => {
  await browserChecksClosed(); // nothing is running
  const stop = new AbortController();
  const check = analyzeRender(parseTarget("https://example.com/"), undefined, { signal: stop.signal });
  await wait(20);
  stop.abort();
  let closed = false;
  const waiting = browserChecksClosed().then(() => (closed = true));
  // The browser is still closing. The proxy may close first; that must not count as the end.
  await wait(20);
  proxy.close();
  await wait(20);
  expect(closed).toBe(false);
  browser.close();
  await wait(20);
  expect(closed).toBe(false);
  proxy.close();
  await waiting;
  expect((await check).note).toBe("aborted");
});

it("opens neither proxy nor browser when the call is already over", async () => {
  proxy.started = 0;
  expect((await analyzeRender(parseTarget("https://example.com/"), undefined, { signal: AbortSignal.abort() })).note).toBe("aborted");
  expect(proxy.started).toBe(0);
});
