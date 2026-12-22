import http from "node:http";
import net from "node:net";
import { afterAll, describe, expect, it, vi } from "vitest";
import { emptyPageData, type PageData } from "@/lib/analyzers/page-inspect";
import { analyzeRender, unseen, type FirstDocument } from "@/lib/analyzers/render";
import type { LayerResult } from "@/lib/analyzers/types";
import { acquireBrowser, configureBrowser, openBrowsers } from "@/lib/render/browser";
import { parseTarget } from "@/lib/analyzers/url";

/**
 * The options of the browser check for feature collection (render.ts, RenderOptions), with a real Chromium: the
 * question before every navigation of the main window, hosts that are not contacted, the server's HTML next to the
 * rendered one, and reservations. Without options the check behaves as before.
 *
 * Nothing leaves the machine: the egress proxy is replaced by a local one that answers by host name with fixed pages
 * and records which hosts were asked. Without a usable Chrome or Chromium the cases are skipped with a message, as in
 * render-browser.test.ts (CHROME_PATH; RENDER_BROWSER_TESTS=require turns that into a failure).
 */

type Fixture = { /** Milliseconds before the answer. */ wait?: number; /** The end of the answer never comes. */ endless?: boolean; /** The website does not answer; what the real proxy says then. */ silent?: boolean; status?: number; type?: string; body?: string; headers?: Record<string, string> };
const state = vi.hoisted(() => ({ fixtures: new Map<string, Fixture>(), hits: new Map<string, number>(), agents: new Map<string, string>(), connects: [] as string[] }));

vi.mock("@/lib/net/egress-proxy", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/net/egress-proxy")>();
  return {
    ...original,
    // Answers like the real proxy, including its allowHost gate (asked before anything is contacted).
    startEgressProxy: async (opts: { allowHost?: (host: string) => boolean; maxBytes?: number } = {}) => {
      const sockets = new Set<net.Socket>();
      let bytes = 0;
      const server = http.createServer(async (req, res) => {
        let host = "";
        try {
          host = new URL(req.url ?? "").hostname;
        } catch {
          // not a proxy request
        }
        if (opts.allowHost && !opts.allowHost(host)) return void res.writeHead(403, { "x-egress-blocked": "tester" }).end();
        state.hits.set(host, (state.hits.get(host) ?? 0) + 1);
        state.agents.set(host, String(req.headers["user-agent"] ?? ""));
        const f = state.fixtures.get(host);
        if (!f) return void res.writeHead(404, { "content-type": "text/plain" }).end("no fixture");
        if (f.silent) return void res.destroy();
        if (f.wait) await new Promise((r) => setTimeout(r, f.wait));
        res.writeHead(f.status ?? 200, { "content-type": f.type ?? "text/html; charset=utf-8", ...(f.headers ?? {}) });
        bytes += Buffer.byteLength(f.body ?? "");
        if (opts.maxBytes && bytes > opts.maxBytes) return void res.destroy(); // as the real proxy cuts the upstream
        if (f.endless) return void res.write(f.body ?? "");
        res.end(f.body ?? "");
      });
      // No page here is encrypted, so whoever asks for such a connection is the browser itself.
      server.on("connect", (req: http.IncomingMessage, client: net.Socket) => {
        state.connects.push(req.url ?? "");
        client.destroy();
      });
      server.on("connection", (s) => {
        sockets.add(s);
        s.on("close", () => sockets.delete(s));
        s.on("error", () => {});
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address() as net.AddressInfo;
      return {
        url: `http://127.0.0.1:${port}`,
        blocked: () => 0,
        token: "tester",
        bytes: () => bytes,
        close: () =>
          new Promise<void>((resolve) => {
            for (const s of sockets) s.destroy();
            server.close(() => resolve());
          }),
      };
    },
  };
});

const html = (body: string, head = "") => `<!doctype html><html><head><title>t</title>${head}</head><body>${body}</body></html>`;
const TEXT = "<p>Welcome to this page, there is plenty of text here.</p>";
let counter = 0;
const host = (name: string) => `${name}${++counter}.example`;
const page = (h: string, f: Fixture) => state.fixtures.set(h, f);

const probe = await (async () => {
  try {
    const h = host("probe");
    page(h, { body: html(TEXT) });
    return Boolean((await analyzeRender(parseTarget(`http://${h}/`))).data?.page.content);
  } catch {
    return false;
  }
})();
if (!probe) {
  const why = "render-guards: no usable Chrome or Chromium here; the browser cases are NOT run (set CHROME_PATH, or RENDER_BROWSER_TESTS=require to fail instead).";
  console.warn(why);
  if (process.env.RENDER_BROWSER_TESTS === "require") describe("render-guards", () => it("has a usable browser", () => expect.fail(why)));
}
const browser = probe ? describe.concurrent : describe.skip;
afterAll(() => state.fixtures.clear());

// A page that sends the visitor on to `to` by the given means.
const redirecting = (how: "server" | "script" | "meta" | "form", to: string): Fixture =>
  how === "form"
    ? { body: html(`${TEXT}<form id="f" method="get" action="http://${to}/"></form><script>document.getElementById("f").submit();</script>`) }
    : how === "server"
    ? { status: 302, headers: { location: `http://${to}/` }, body: "" }
    : how === "script"
      ? { body: html(`${TEXT}<script>location.href = "http://${to}/";</script>`) }
      : { body: html(TEXT, `<meta http-equiv="refresh" content="0;url=http://${to}/">`) };

browser("a page that keeps the browser busy", () => {
  it("counts as not read, and other pages go on", async () => {
    const [a, b] = [host("busy"), host("fine")];
    page(a, { body: html(`${TEXT}<script>addEventListener("load", () => setTimeout(() => { document.body.innerHTML += '<form><input type=password></form>'; for (;;); }, 50));</script>`) });
    page(b, { body: html(TEXT) });
    const start = Date.now();
    const [busy, fine] = await Promise.all([a, b].map((h) => analyzeRender(parseTarget(`http://${h}/`))));
    expect(busy).toMatchObject({ status: "error", note: "layer_failed" });
    expect(fine.status).toBe("ok");
    expect(Date.now() - start).toBeLessThan(24_000); // the time a scan gives the browser check
  }, 40_000);
});

browser("navigation guard", () => {
  for (const how of ["server", "script", "meta", "form"] as const) {
    it(`a refused ${how} redirect never reaches its target`, async () => {
      const [a, b] = [host("from"), host("to")];
      page(a, redirecting(how, b));
      page(b, { body: html(TEXT) });
      const asked: [string, string][] = [];
      const r = await analyzeRender(parseTarget(`http://${a}/`), undefined, {
        allowNavigation: (next, from) => (asked.push([next, from]), false),
      });
      expect(state.hits.get(b) ?? 0).toBe(0);
      // Either the page stays where it was (flag) or the browser shows its error page (note).
      expect(r.data?.navigationRefused === true || r.note === "navigation_refused").toBe(true);
      expect(asked[0]?.[0].startsWith(`http://${b}/`)).toBe(true); // a GET form adds "?"
    }, 90_000);
  }

  // Other ways a page reaches another address: they must not get past the question either.
  const sideways: [string, (to: string) => string][] = [
    ["window.open", (to) => `${TEXT}<script>window.open("http://${to}/");</script>`],
    ["a scripted click on a link with target=_blank", (to) => `${TEXT}<a id="l" href="http://${to}/" target="_blank">x</a><script>document.getElementById("l").click();</script>`],
    ["a form with target=_blank", (to) => `${TEXT}<form id="f" method="get" target="_blank" action="http://${to}/"></form><script>document.getElementById("f").submit();</script>`],
    ["a frame", (to) => `${TEXT}<iframe src="http://${to}/" width="100" height="100"></iframe>`],
    ["link rel=prefetch", (to) => `${TEXT}<link rel="prefetch" href="http://${to}/">`],
    ["speculation rules", (to) => `${TEXT}<script type="speculationrules">{"prerender":[{"source":"list","urls":["http://${to}/"]}],"prefetch":[{"source":"list","urls":["http://${to}/x"]}]}</script>`],
  ];
  for (const [name, body] of sideways) {
    it(`${name} does not reach another address when every navigation is refused`, async () => {
      const [a, b] = [host("from"), host("side")];
      page(a, { body: html(body(b)) });
      page(b, { body: html(TEXT) });
      await analyzeRender(parseTarget(`http://${a}/`), undefined, { allowNavigation: () => false });
      await new Promise((r) => setTimeout(r, 1500)); // late popups and prerenders
      expect(state.hits.get(b) ?? 0).toBe(0);
    }, 90_000);
  }

  it("a normal page still loads all its parts when navigations are allowed", async () => {
    const [a, img, hop, img2, frame] = [host("page"), host("img"), host("hop"), host("img"), host("frame")];
    page(img, { type: "image/gif", body: "GIF89a" });
    page(hop, { status: 302, headers: { location: `http://${img2}/p.gif` }, body: "" });
    page(img2, { type: "image/gif", body: "GIF89a" });
    page(frame, { body: html(TEXT) });
    page(a, { body: html(`${TEXT}<img src="http://${img}/p.gif"><img src="http://${hop}/p.gif"><iframe src="http://${frame}/"></iframe>`) });
    await analyzeRender(parseTarget(`http://${a}/`), undefined, { allowNavigation: () => true });
    await new Promise((r) => setTimeout(r, 500));
    for (const h of [img, hop, img2, frame]) expect(state.hits.get(h) ?? 0, h).toBeGreaterThan(0);
  }, 90_000);

  it("limit: a new window to a host the page already loaded from is not stopped by the gate", async () => {
    // The gate stops hosts the page has not released; a window to the page's own host reaches a host already contacted.
    const a = host("own");
    page(a, { body: html(`${TEXT}<script>if (!location.search) window.open("http://${a}/?popup=1");</script>`) });
    await analyzeRender(parseTarget(`http://${a}/`), undefined, { allowNavigation: () => false });
    await new Promise((r) => setTimeout(r, 1500));
    expect(state.hits.get(a) ?? 0).toBeGreaterThanOrEqual(1);
  }, 90_000);

  it("an allowed redirect is followed; an error or no answer refuses", async () => {
    const [a, b] = [host("from"), host("to")];
    page(a, redirecting("server", b));
    page(b, { body: html(TEXT) });
    const ok = await analyzeRender(parseTarget(`http://${a}/`), undefined, { allowNavigation: () => true });
    expect(ok.data?.finalUrl).toBe(`http://${b}/`);
    expect(ok.data?.navigationRefused).toBe(false);
    for (const allowNavigation of [() => { throw new Error("no"); }, () => new Promise<boolean>(() => {})]) {
      const [c, d] = [host("from"), host("to")];
      page(c, redirecting("server", d));
      page(d, { body: html(TEXT) });
      const r = await analyzeRender(parseTarget(`http://${c}/`), undefined, { allowNavigation, navigationCheckMs: 500 });
      expect(state.hits.get(d) ?? 0).toBe(0);
      expect(r.data?.navigationRefused === true || r.note === "navigation_refused").toBe(true);
    }
  }, 90_000);

  it("asks at every station of a server redirect, in the main window and in a frame", async () => {
    // Each chain has four stations; the third is refused, so neither it nor the fourth is contacted.
    const chain = () => Array.from({ length: 4 }, () => host("station"));
    const [inMain, inFrame, inImage] = [chain(), chain(), chain()];
    for (const c of [inMain, inFrame, inImage]) c.forEach((h, i) => page(h, i < 3 ? { status: 302, headers: { location: `http://${c[i + 1]}/` }, body: "" } : { body: html(TEXT) }));
    const parent = host("parent");
    page(parent, { body: html(`${TEXT}<iframe src="http://${inFrame[0]}/"></iframe><img src="http://${inImage[0]}/">`) });
    const asked: string[] = [];
    const refused = new Set([inMain[2], inFrame[2]]);
    const opts = {
      allowNavigation: (next: string, _from: string, main: boolean) => (asked.push(`${main ? "main" : "frame"} ${new URL(next).hostname}`), !refused.has(new URL(next).hostname)),
      blockHost: (h: string, navigation: boolean) => !navigation && h === inImage[2],
    };
    const r = await analyzeRender(parseTarget(`http://${inMain[0]}/`), undefined, opts);
    expect(r.data?.navigationRefused === true || r.note === "navigation_refused").toBe(true);
    expect(await analyzeRender(parseTarget(`http://${parent}/`), undefined, opts)).toMatchObject({ status: "ok", data: { navigationRefused: false } });
    expect(asked).toEqual([`main ${inMain[1]}`, `main ${inMain[2]}`, `frame ${inFrame[0]}`, `frame ${inFrame[1]}`, `frame ${inFrame[2]}`]);
    for (const c of [inMain, inFrame, inImage]) expect(c.map((h) => state.hits.get(h) ?? 0)).toEqual([1, 1, 0, 0]);
  }, 90_000);

  it("a frame of another website changes nothing that is measured, and may redirect while the main window may not", async () => {
    const [a, frame, target, moved] = [host("page"), host("frame"), host("target"), host("moved")];
    page(target, { body: html('<title>frame</title><form><input type="password"></form><a href="/x">frame text</a>') });
    page(frame, redirecting("server", target));
    page(a, { body: html(`${TEXT}<iframe src="http://${frame}/"></iframe>`) });
    page(moved, redirecting("script", target));
    const mainOnly = { allowNavigation: (_n: string, _f: string, main: boolean) => !main, countFrame: () => false, keepServerHtml: true };
    const read = async (h: string, opts: Parameters<typeof analyzeRender>[2]) => analyzeRender(parseTarget(`http://${h}/`), undefined, opts);
    const [strict, open] = [await read(a, mainOnly), await read(a, { ...mainOnly, allowNavigation: () => true })];
    expect(state.hits.get(target)).toBe(2); // the frame's redirect was followed both times
    for (const r of [strict, open]) expect(r).toMatchObject({ status: "ok", data: { passwordFields: 0, navigationRefused: false } });
    expect(strict.data!.page.modelFeatures?.length).toBeGreaterThan(0);
    expect(strict.data!.page).toEqual(open.data!.page);
    expect(strict.data!.serverPage).toEqual(open.data!.serverPage);
    expect(strict.signals).toEqual(open.signals);
    expect(strict.data!.page.textSample).not.toContain("frame text");
    // Without countFrame the field in the frame counts, as in the live check.
    expect((await read(a, {})).data?.passwordFields).toBe(1);
    const refused = await read(moved, mainOnly);
    expect(refused.data?.navigationRefused === true || refused.note === "navigation_refused").toBe(true);
    expect(state.hits.get(target)).toBe(3);
  }, 90_000);

  it("without options a redirect is followed as before", async () => {
    const [a, b] = [host("from"), host("to")];
    page(a, redirecting("server", b));
    page(b, { body: html(TEXT) });
    const r = await analyzeRender(parseTarget(`http://${a}/`));
    expect(r.data?.finalUrl).toBe(`http://${b}/`);
    expect(r.data?.navigationRefused).toBeUndefined();
    expect(r.data?.serverPage).toBeUndefined();
  }, 90_000);
});

it("which page that did not load belongs to the website that was checked", () => {
  const of = (link: string, next: string, fetched?: string) => unseen(parseTarget(link), fetched, next).unseenDomain;
  expect(of("https://paypal.com/", "https://www.paypal.com/signin")).toBeUndefined();
  expect(of("https://amazon.com/", "https://www.amazon.de/")).toBeUndefined();
  expect(of("https://short.example/a", "https://shop.example/b", "https://shop.example/")).toBeUndefined();
  expect(of("https://paypal.com/", "https://shop.example/")).toBe("shop.example");
  expect(of("https://paypal.com/", "https://amazon.de/")).toBe("amazon.de");
  expect(of("https://google.com/", "https://sites.google.com/view/x")).toBe("google.com");
  expect(of("https://paypal.com/", "http://[bad")).toBe("unknown");
});

browser("a page that sends the visitor on", () => {
  const onward = (to: string, more = "") => html(`${TEXT}<script>location.href = "http://${to}/";${more}</script>`);
  const read = (h: string) => analyzeRender(parseTarget(`http://${h}/`));

  it("waits for the page that comes, also when it answers late", async () => {
    const [a, b] = [host("first"), host("second")];
    page(a, { body: onward(b) });
    page(b, { wait: 3500, body: html("<p>This is the second page, where the visitor ends up.</p>") });
    const r = await read(a);
    expect(r).toMatchObject({ status: "ok", data: { finalUrl: `http://${b}/`, page: { content: true } } });
    expect(r.data?.page.textSample).toContain("second page");
  }, 90_000);

  it("says so when the next page does not come", async () => {
    // The second also changes its own address meanwhile.
    for (const more of ["", 'history.pushState({}, "", "/x");']) {
      const [a, b] = [host("first"), host("second")];
      page(a, { body: onward(b, more) });
      page(b, { wait: 30_000, body: html(TEXT) });
      expect(await read(a), more).toMatchObject({ status: "error", note: "not_loaded", unseenDomain: b });
    }
  }, 120_000);

  it("ends at its limit and says which page is missing", async () => {
    const [a, b, c] = [host("first"), host("second"), host("slow")];
    page(a, { body: onward(b) });
    page(b, { wait: 30_000, body: html(TEXT) });
    page(c, { wait: 30_000, body: html(TEXT) });
    const ended = async (h: string) => {
      const start = Date.now();
      const r = await analyzeRender(parseTarget(`http://${h}/`), undefined, { limitMs: 5000 });
      expect(Date.now() - start).toBeLessThan(7000);
      return r;
    };
    expect(await ended(a)).toMatchObject({ status: "error", note: "timeout", unseenDomain: b });
    const own = await ended(c);
    expect(own).toMatchObject({ status: "error", note: "timeout" });
    expect(own.unseenDomain).toBeUndefined();
    // The checks that ran out of time still give their browser back.
    page(c, { body: html(TEXT) });
    expect(await ended(c)).toMatchObject({ status: "ok" });
    await vi.waitFor(() => expect(openBrowsers()).toBeLessThanOrEqual(1), { timeout: 40_000, interval: 500 });
  }, 90_000);

  it("asks all frames at once", async () => {
    const a = host("frames");
    // Four frames that are busy for a while after they loaded, and one with a password field behind them.
    const busy = Array.from({ length: 4 }, () => host("frame"));
    const login = host("login");
    for (const n of busy) page(n, { body: html(`${TEXT}<script>onload = () => setTimeout(() => { const s = Date.now(); while (Date.now() - s < 8000); }, 200);</script>`) });
    page(login, { body: html('<input type="password">') });
    page(a, { body: html(TEXT + [...busy, login].map((n) => `<iframe src="http://${n}/"></iframe>`).join("")) });
    const r = await read(a);
    expect(r).toMatchObject({ status: "ok", data: { passwordFields: 1, silentFrames: 4 } });
  }, 60_000);

  it("names no other website when the next page is on the same domain", async () => {
    const a = host("first");
    page(a, { body: onward(`www.${a}`) });
    page(`www.${a}`, { wait: 30_000, body: html(TEXT) });
    const r = await read(a);
    expect(r.note).toBe("not_loaded");
    expect(r.unseenDomain).toBeUndefined();
  }, 60_000);

  it("stays on the page when the next one is no page", async () => {
    const [a, b, c, d] = [host("first"), host("empty"), host("first"), host("file")];
    page(a, { body: onward(b) });
    page(b, { status: 204 });
    page(c, { body: onward(d) });
    page(d, { type: "application/octet-stream", headers: { "content-disposition": "attachment" }, body: "x" });
    for (const h of [a, c]) expect(await read(h)).toMatchObject({ status: "ok", data: { finalUrl: `http://${h}/` } });
  }, 90_000);
});

browser("blocked hosts, server HTML and reservations", () => {
  it("a blocked host is not contacted", async () => {
    const [a, tracker] = [host("site"), host("tracker")];
    page(a, { body: html(`${TEXT}<img src="http://${tracker}/pixel.gif" width="1" height="1">`) });
    page(tracker, { type: "image/gif", body: "GIF89a" });
    await analyzeRender(parseTarget(`http://${a}/`), undefined, { blockHost: (h) => h === tracker });
    expect(state.hits.get(tracker) ?? 0).toBe(0);
  }, 90_000);

  it("the server's HTML is inspected next to the rendered page", async () => {
    const a = host("kit");
    page(a, { body: html(`${TEXT}<div id="x"></div><script>document.getElementById("x").innerHTML = '<form><input type="password" name="p"></form>';</script>`) });
    const r = await analyzeRender(parseTarget(`http://${a}/`), undefined, { keepServerHtml: true, screenshot: false });
    expect(r.data?.page.forms.some((f) => f.hasPassword)).toBe(true);
    expect(r.data?.serverPage?.forms.some((f) => f.hasPassword)).toBe(false);
    expect(r.data?.serverPage?.modelFeatures?.length).toBeGreaterThan(0);
    expect(r.data?.screenshot).toBeNull();
  }, 90_000);

  it("the first document of a visit stands in for a plain fetch", async () => {
    const [a, b, c] = [host("first"), host("second"), host("third")];
    page(a, { status: 302, headers: { location: `http://${b}/` } });
    page(b, { body: html(`${TEXT}<script>location.href = "http://${c}/"</script>`) });
    page(c, { body: html('<input type="password">') });
    const seen: (FirstDocument | null)[] = [];
    // The page layer that a plain fetch would give: the evidence it holds is not counted again, and the scripts' part is told apart.
    const plainFrom = async (d: FirstDocument | null): Promise<LayerResult<PageData>> => {
      seen.push(d);
      const finalDomain = d ? new URL(d.url).hostname : a;
      return { layer: "page", status: d ? "ok" : "error", ms: 0, signals: [], data: { ...emptyPageData(d?.url ?? `http://${a}/`, finalDomain), fetched: d !== null } };
    };
    const t = parseTarget(`http://${a}/`);
    const r = await analyzeRender(t, undefined, { plainFrom });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ url: `http://${b}/`, status: 200, body: expect.stringContaining("plenty of text"), hops: [{ url: `http://${a}/`, status: 302, location: `http://${b}/` }, { url: `http://${b}/`, status: 200 }] });
    expect(r.signals.map((x) => x.id)).toEqual(expect.arrayContaining(["js_built_login", "js_redirect"]));
    expect(r.signals).toEqual((await analyzeRender(t, await plainFrom(seen[0]))).signals);
    // A redirect by the server alone is not one of the scripts; without plainFrom nothing changes.
    page(b, { body: html(TEXT) });
    expect((await analyzeRender(t, undefined, { plainFrom })).signals.map((x) => x.id)).not.toContain("js_redirect");
    expect((await analyzeRender(t, undefined, {})).signals.map((x) => x.id)).toContain("js_redirect");
    seen.length = 0;
    await analyzeRender(t, undefined, { plainFrom, allowNavigation: () => false });
    expect(seen).toEqual([null]);
    // Nor is the answer of the proxy that refuses a host a document.
    seen.length = 0;
    await analyzeRender(t, undefined, { plainFrom, noNewWindows: true, blockHost: () => true });
    page(a, { status: 403, headers: { "x-egress-blocked": "tester" } });
    await analyzeRender(t, undefined, { plainFrom });
    expect(seen).toEqual([null, null]);
    page(a, { status: 302, headers: { location: `http://${b}/` } });
    // A document whose end never comes is not loaded.
    seen.length = 0;
    page(b, { body: html(TEXT), endless: true });
    const endless = await analyzeRender(t, undefined, { plainFrom });
    expect([seen[0]?.body, endless.status, endless.note]).toEqual([null, "error", "not_loaded"]);
  }, 90_000);

  it("server HTML that cannot be read leaves the rest of the check", async () => {
    const a = host("deep");
    page(a, { body: `${"<b>".repeat(3000)}<script>document.body.innerHTML = "${TEXT}";</script>` });
    const r = await analyzeRender(parseTarget(`http://${a}/`), undefined, { keepServerHtml: true });
    expect(r).toMatchObject({ status: "ok", data: { serverPageNote: "page_too_complex", page: { content: true } } });
    expect(r.data?.serverPage).toBeUndefined();
  }, 90_000);

  it("a reservation that cannot be checked counts as set", async () => {
    const [a, b] = [host("deep"), host("plain")];
    // The script removes the tag, so only the server's HTML has it.
    page(a, { body: `<meta name="robots" content="noai">${"<b>".repeat(3000)}<script>document.head.innerHTML = ""; document.body.innerHTML = "${TEXT}";</script>` });
    page(b, { body: html(TEXT) });
    const [ra, rb] = await Promise.all([a, b].map((h) => analyzeRender(parseTarget(`http://${h}/`), undefined, { keepServerHtml: true, checkReservations: true })));
    expect(ra).toMatchObject({ status: "ok", data: { reserved: true, serverPageNote: "page_too_complex" } });
    expect(rb).toMatchObject({ status: "ok", data: { reserved: false } });
    expect(rb.data?.serverPageNote).toBeUndefined();
  }, 90_000);

  it("reservations in a header or a meta tag", async () => {
    const [a, b, c] = [host("res"), host("res"), host("res")];
    page(a, { headers: { "x-robots-tag": "noai" }, body: html(TEXT) });
    page(b, { body: html(TEXT, '<meta name="robots" content="noimageai">') });
    page(c, { body: html(TEXT) });
    const got = await Promise.all([a, b, c].map((h) => analyzeRender(parseTarget(`http://${h}/`), undefined, { checkReservations: true })));
    expect(got.map((r) => r.data?.reserved)).toEqual([true, true, false]);
  }, 90_000);
});

// Ways a page opens a new window, as a page script could try them. With noNewWindows none reaches a new host.
const windows: [string, (to: string) => string][] = [
  ["window.open", (to) => `<script>window.open("http://${to}/");</script>`],
  ["requestSubmit with a target", (to) => `<form id="f" target="_blank" action="http://${to}/"></form><script>document.getElementById("f").requestSubmit();</script>`],
  ["a button with formtarget", (to) => `<form action="http://${to}/"><button id="b" formtarget="_blank">go</button></form><script>document.getElementById("b").click();</script>`],
  ["a link clicked without being in the document", (to) => `<script>const a = document.createElement("a"); a.href = "http://${to}/"; a.target = "_blank"; a.click();</script>`],
  ["base target", (to) => `<base target="_blank"><a id="l" href="http://${to}/">x</a><script>document.getElementById("l").click();</script>`],
  ["a link in a shadow root", (to) => `<div id="h"></div><script>const r = document.getElementById("h").attachShadow({ mode: "closed" }); r.innerHTML = '<a href="http://${to}/" target="_blank">x</a>'; r.querySelector("a").click();</script>`],
  ["a click whose propagation is stopped", (to) => `<a id="l" href="http://${to}/" target="_blank" onclick="event.stopImmediatePropagation()">x</a><script>document.getElementById("l").click();</script>`],
  ["a ctrl-click", (to) => `<a id="l" href="http://${to}/">x</a><script>document.getElementById("l").dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));</script>`],
  ["a POST into a named window", (to) => `<form id="f" method="post" target="named" action="http://${to}/"></form><script>document.getElementById("f").submit();</script>`],
  ["area target", (to) => `<map name="m"><area id="ar" shape="rect" coords="0,0,10,10" href="http://${to}/" target="_blank"></map><img usemap="#m" width="10" height="10"><script>document.getElementById("ar").click();</script>`],
  ["link rel=prefetch", (to) => `<link rel="prefetch" href="http://${to}/">`],
  ["link rel=prerender", (to) => `<link rel="prerender" href="http://${to}/">`],
];

browser("new windows are blocked at the proxy", () => {
  for (const [name, body] of windows) {
    it(`does not reach a new host: ${name}`, async () => {
      const [a, b] = [host("opener"), host("target")];
      page(a, { body: html(`${TEXT}${body(b)}`) });
      page(b, { body: html(TEXT) });
      await analyzeRender(parseTarget(`http://${a}/`), undefined, { noNewWindows: true });
      await new Promise((r) => setTimeout(r, 1500));
      expect(state.hits.get(b) ?? 0).toBe(0);
    }, 90_000);
  }

  it("a normal page still loads its image, redirected image and frame", async () => {
    const [a, img, hop, img2, frame] = [host("page"), host("img"), host("hop"), host("img"), host("frame")];
    page(img, { type: "image/gif", body: "GIF89a" });
    page(hop, { status: 302, headers: { location: `http://${img2}/p.gif` }, body: "" });
    page(img2, { type: "image/gif", body: "GIF89a" });
    page(frame, { body: html(TEXT) });
    page(a, { body: html(`${TEXT}<img src="http://${img}/p.gif"><img src="http://${hop}/p.gif"><iframe src="http://${frame}/"></iframe>`) });
    await analyzeRender(parseTarget(`http://${a}/`), undefined, { noNewWindows: true });
    await new Promise((r) => setTimeout(r, 500));
    for (const h of [img, hop, img2, frame]) expect(state.hits.get(h) ?? 0, h).toBeGreaterThan(0);
  }, 90_000);
});

browser("facts about the main document", () => {
  it("content type, challenge header and paywall are reported only when asked", async () => {
    const [a, b, c] = [host("doc"), host("doc"), host("doc")];
    page(a, { headers: { "cf-mitigated": "challenge" }, body: html(TEXT) });
    page(b, { body: html(`${TEXT}<script type="application/ld+json">{"isAccessibleForFree": false}</script>`) });
    page(c, { type: "text/plain", body: "plain text answer with enough words in it" });
    const [ra, rb, rc] = await Promise.all([a, b, c].map((h) => analyzeRender(parseTarget(`http://${h}/`), undefined, { reportDocument: true })));
    expect(ra.data?.document).toEqual({ contentType: "text/html; charset=utf-8", challengeHeader: true });
    expect(rb.data?.document?.challengeHeader).toBe(false);
    expect(rb.data?.page.paywall).toBe(true);
    expect(rc.data?.document?.contentType ?? (rc.note as string)).toMatch(/text\/plain|not_loaded/);
    const plain = await analyzeRender(parseTarget(`http://${a}/`));
    expect(plain.data?.document).toBeUndefined();
  }, 90_000);
});

browser("a visit that ends without a page", () => {
  it("tells whether the website answered, only when asked, and never takes the proxy's answer for the website's", async () => {
    const [silent, empty, onward, file] = [host("silent"), host("empty"), host("onward"), host("file")];
    page(silent, { silent: true });
    page(empty, { status: 204 });
    page(onward, { status: 302, headers: { location: `http://${silent}/` } });
    page(file, { type: "application/zip", headers: { "content-disposition": "attachment; filename=a.zip" }, body: "PK" });
    const look = (h: string, reportDocument: boolean) => analyzeRender(parseTarget(`http://${h}/`), undefined, { reportDocument });
    const asked = await Promise.all([silent, empty, onward, file].map((h) => look(h, true)));
    expect(asked.map((r) => [r.note, r.answered])).toEqual([["not_loaded", null], ["not_loaded", 204], ["not_loaded", 302], ["not_loaded", 200]]);
    expect(await look(silent, false)).not.toHaveProperty("answered");
  }, 90_000);

  it("ended by its own time limit as well", async () => {
    const [mute, late] = [host("mute"), host("late")];
    page(mute, { wait: 6000 });
    page(late, { endless: true, body: "<html>" });
    const asked = await Promise.all([mute, late].map((h) => analyzeRender(parseTarget(`http://${h}/`), undefined, { reportDocument: true, limitMs: 3000 })));
    expect(asked.map((r) => [r.note, r.answered])).toEqual([["timeout", null], ["timeout", 200]]);
    // Also while the first document is still being taken.
    const taken = await analyzeRender(parseTarget(`http://${late}/`), undefined, { reportDocument: true, limitMs: 3000, plainFrom: async () => ({ layer: "page", status: "error", ms: 0, signals: [] }) });
    expect([taken.note, taken.answered]).toEqual(["timeout", 200]);
  }, 90_000);
});

browser("hardening for feature collection", () => {
  it("no new window opens", async () => {
    const [a, b] = [host("opener"), host("popup")];
    page(a, { body: html(`${TEXT}<script>window.open("http://${b}/");</script>`) });
    page(b, { body: html(TEXT) });
    await analyzeRender(parseTarget(`http://${a}/`), undefined, { noNewWindows: true });
    expect(state.hits.get(b) ?? 0).toBe(0);
  }, 90_000);

  it("the byte budget refuses later requests", async () => {
    const [a, big, late] = [host("page"), host("big"), host("late")];
    page(big, { type: "application/javascript", body: `/*${"x".repeat(300_000)}*/` });
    page(late, { type: "image/gif", body: "GIF89a" });
    page(a, { body: html(`${TEXT}<script src="http://${big}/a.js"></script><script>setTimeout(() => { const i = new Image(); i.src = "http://${late}/p.gif"; document.body.appendChild(i); }, 300);</script>`) });
    const r = await analyzeRender(parseTarget(`http://${a}/`), undefined, { maxBytes: 100_000 });
    expect(state.hits.get(late) ?? 0).toBe(0);
    expect(r.data?.truncated).toBe(true);
  }, 90_000);
});

describe.skipIf(!probe)("a website without encryption", () => {
  // A public name: for names like *.example the browser never tries https first. Only the local proxy answers here.
  it("is loaded as its address says, directly and after a redirect", async () => {
    page("www.example.com", { body: html(TEXT) });
    const direct = await analyzeRender(parseTarget("http://www.example.com/a"));
    expect([direct.status, direct.note, direct.data?.finalUrl, direct.data?.page.content]).toEqual(["ok", undefined, "http://www.example.com/a", true]);
    const a = host("to-http");
    page(a, { status: 302, headers: { location: "http://www.example.com/b" } });
    const after = await analyzeRender(parseTarget(`http://${a}/`), undefined, { allowNavigation: () => true, noNewWindows: true });
    expect([after.status, after.note, after.data?.finalUrl]).toEqual(["ok", undefined, "http://www.example.com/b"]);
  }, 90_000);
});

describe.skipIf(!probe)("the browser on its own", () => {
  it("asks for nothing the page did not ask for, also with a sign-in form on it", async () => {
    const a = host("quiet");
    page(a, { body: html(`${TEXT}<form action="/go" method="post"><input type="email" name="email"><input type="password" name="password"><input name="address"><button>Sign in</button></form>`) });
    const r = await analyzeRender(parseTarget(`http://${a}/`));
    expect(r.data?.passwordFields).toBe(1);
    expect(state.connects).toEqual([]); // of every visit in this file
  }, 90_000);
});

// Last, on its own: it restarts the shared browser with a start option, then puts it back.
describe.skipIf(!probe)("browser-wide user agent", () => {
  it("changes in a row leave no browser behind", async () => {
    const scan = async () => {
      const a = host("cfg");
      page(a, { body: html(TEXT) });
      await analyzeRender(parseTarget(`http://${a}/`));
    };
    const changes = [configureBrowser({ noSpeculation: true })];
    await scan();
    changes.push(configureBrowser({ noSpeculation: false }), configureBrowser({ noSpeculation: true }));
    await scan();
    changes.push(configureBrowser({}));
    await Promise.all(changes);
    await scan();
    await new Promise((r) => setTimeout(r, 500));
    expect(openBrowsers()).toBe(1); // the one in use, no orphan
  }, 90_000);

  it("features switched off in several places all reach the browser, in one option", async () => {
    await configureBrowser({ noSpeculation: true });
    const lease = await acquireBrowser("http://127.0.0.1:9");
    try {
      const args = (await lease.newPage()).browser().process()!.spawnargs.filter((x) => x.startsWith("--disable-features="));
      expect(args).toHaveLength(1); // Chrome takes only the last one
      expect(args[0].split("=")[1].split(",")).toEqual(expect.arrayContaining(["AutofillServerCommunication", "PreconnectToSearch", "Prewarm", "AimEnabled", "HttpsUpgrades", "Prerender2", "OptimizationHints"]));
    } finally {
      await lease.release();
      await configureBrowser({});
    }
  }, 90_000);

  it("every request carries it, subresources too", async () => {
    const ua = "Mozilla/5.0 (compatible; test-collector/1.0)";
    await configureBrowser({ userAgent: ua });
    try {
      const [a, sub] = [host("ua"), host("uasub")];
      page(sub, { type: "image/gif", body: "GIF89a" });
      page(a, { body: html(`${TEXT}<img src="http://${sub}/p.gif" width="1" height="1">`) });
      await analyzeRender(parseTarget(`http://${a}/`));
      expect(state.agents.get(sub)).toContain("test-collector/1.0");
    } finally {
      await configureBrowser({});
    }
  }, 90_000);
});
