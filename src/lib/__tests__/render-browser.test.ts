import http from "node:http";
import net from "node:net";
import { afterAll, describe, expect, it, vi } from "vitest";
import { pageRead } from "@/lib/analyzers/fusion";
import { analyzeRender } from "@/lib/analyzers/render";
import { parseTarget } from "@/lib/analyzers/url";

/**
 * The browser check of a page (render.ts) with a real Chromium: which pages count as read, and what
 * status the check reports when loading runs into the time limit. showsSomething() only runs inside a
 * browser, so no other test can reach it.
 *
 * Nothing leaves the machine: the vetted egress proxy of the app is replaced by a local one that
 * answers by host name with fixed pages. The browser cases need an installed Chrome or Chromium
 * (the one the app finds, or CHROME_PATH; as root, point CHROME_PATH at a script that adds
 * --no-sandbox). Where there is none, or it does not start, they are reported as skipped with a
 * message, not as passed. Set RENDER_BROWSER_TESTS=require to turn a missing browser into a failure.
 */

type Fixture = { status?: number; type?: string; body?: string; hang?: "after-body" | "before-headers" };
const fixtures = vi.hoisted(() => new Map<string, Fixture>());

vi.mock("@/lib/net/egress-proxy", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/net/egress-proxy")>();
  return {
    ...original,
    startEgressProxy: async () => {
      const sockets = new Set<net.Socket>(); // per proxy: closing one must not cut the connections of another test
      const server = http.createServer((req, res) => {
        let host = "";
        try {
          host = new URL(req.url ?? "").hostname;
        } catch {
          // not a proxy request
        }
        const f = fixtures.get(host);
        if (!f) return void res.writeHead(404, { "content-type": "text/plain" }).end("no fixture");
        if (f.hang === "before-headers") return; // the answer never comes
        res.writeHead(f.status ?? 200, { "content-type": f.type ?? "text/html; charset=utf-8" });
        if (f.hang === "after-body") return void res.write(f.body ?? ""); // the rest never comes
        res.end(f.body ?? "");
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
        bytes: () => 0,
        close: () =>
          new Promise<void>((resolve) => {
            for (const s of sockets) s.destroy();
            server.close(() => resolve());
          }),
      };
    },
  };
});

let counter = 0;
const run = async (f: Fixture) => {
  const host = `case${++counter}.example`;
  fixtures.set(host, f);
  const layer = await analyzeRender(parseTarget(`http://${host}/`));
  return { layer, status: layer.data?.status ?? null, content: Boolean(layer.data?.page.content), read: pageRead([layer]) };
};

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const html = (body: string) => `<!doctype html><html><head><title>t</title></head><body>${body}</body></html>`;
const img = (w: number, h: number, style = "") => `<img src="${PNG}" width="${w}" height="${h}" style="${style}">`;
const TEXT_20 = "12345678901234567890";

// Is there a browser that works? One page, one answer. A browser that fails to start once is tried
// a second time, so a single bad start does not decide for the whole file.
const probe = await (async () => {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      if ((await run({ body: html(`<p>${TEXT_20}</p>`) })).content) return true;
    } catch {
      // try once more
    }
    if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return false;
})();
if (!probe) {
  const why = "render-browser: no usable Chrome or Chromium here; the browser cases are NOT run (set CHROME_PATH, or RENDER_BROWSER_TESTS=require to fail instead).";
  console.warn(why);
  if (process.env.RENDER_BROWSER_TESTS === "require") describe("render-browser", () => it("has a usable browser", () => expect.fail(why)));
}
// Concurrent: one shared browser, every scan in its own context, as in the app.
const browser = probe ? describe.concurrent : describe.skip;
afterAll(() => fixtures.clear());

// [name, page, whether the check reads it]
const cases: [string, Fixture, boolean][] = [
  ["20 characters of visible text", { body: html(`<p>${TEXT_20}</p>`) }, true],
  ["19 characters of visible text", { body: html("<p>1234567890123456789</p>") }, false],
  ["an empty document", { body: "<!doctype html><html><head></head><body></body></html>" }, false],
  ["an empty #root next to a 1x1 image", { body: html(`<div id="root"></div>${img(1, 1)}`) }, false],
  ["an empty #root next to a hidden link", { body: html('<div id="root"></div><a href="#" style="display:none">x</a>') }, false],
  ["an image of 32x32 pixels", { body: html(img(32, 32)) }, true],
  ["an image of 31x31 pixels", { body: html(img(31, 31)) }, false],
  ["an image of 32x31 pixels", { body: html(img(32, 31)) }, false],
  ["a large image with display:none", { body: html(img(40, 40, "display:none")) }, false],
  ["a large image with visibility:hidden", { body: html(img(40, 40, "visibility:hidden")) }, false],
  ["a large image with opacity:0", { body: html(img(40, 40, "opacity:0")) }, false],
  ["a large image inside an element with display:none", { body: html(`<div style="display:none">${img(40, 40)}</div>`) }, false],
  ["a large image far to the right of the window", { body: html(img(40, 40, "position:absolute;left:3000px;top:10px")) }, false],
  ["a large image far below the window", { body: html(img(40, 40, "position:absolute;left:10px;top:3000px")) }, false],
  ["a large image whose right edge lies left of the window", { body: html(img(40, 40, "position:absolute;left:-500px;top:10px")) }, false],
  ["a hidden input field", { body: html('<form><input type="hidden" name="a"></form>') }, false],
  ["text with display:none", { body: html(`<div style="display:none">${TEXT_20}</div>`) }, false],
  ["text with visibility:hidden", { body: html(`<div style="visibility:hidden">${TEXT_20}</div>`) }, false],
  ["text only inside noscript", { body: html(`<noscript>${TEXT_20}</noscript><div id="root"></div>`) }, false],
  ["a JSON answer with text", { type: "application/json", body: '{"message":"this is a json answer from an api"}' }, false],
  ["a plain text answer", { type: "text/plain", body: "Hello, this is a plain text file with some words in it." }, false],
];

browser("what the browser check reads as a page", () => {
  for (const [name, fixture, reads] of cases) {
    it(`${reads ? "reads" : "does not read"}: ${name}`, async () => {
      const r = await run(fixture);
      expect(r.layer.status, String(r.layer.note)).toBe("ok");
      expect({ content: r.content, read: r.read }).toEqual({ content: reads, read: reads });
    }, 90_000);
  }

  it("ends at once when the caller cancels while the page is being opened", async () => {
    // The shared browser runs already, so these moments fall between the new context and its first page.
    for (const ms of [0, 2, 5, 10, 15, 20, 25, 35, 50]) {
      const host = `case${++counter}.example`;
      fixtures.set(host, { hang: "before-headers" });
      const stop = new AbortController();
      const check = analyzeRender(parseTarget(`http://${host}/`), undefined, { signal: stop.signal });
      await new Promise((resolve) => setTimeout(resolve, ms));
      stop.abort();
      const cancelled = Date.now();
      expect((await check).note, `${ms} ms`).toBe("aborted");
      expect(Date.now() - cancelled, `cancelled after ${ms} ms`).toBeLessThan(8000);
    }
  }, 90_000);

  it("closes its session when the caller cancels, long before the page would have timed out", async () => {
    const host = `case${++counter}.example`;
    fixtures.set(host, { hang: "before-headers" });
    const stop = new AbortController();
    const check = analyzeRender(parseTarget(`http://${host}/`), undefined, { signal: stop.signal });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    stop.abort();
    const cancelled = Date.now();
    const layer = await check;
    expect({ status: layer.status, note: layer.note }).toEqual({ status: "error", note: "aborted" });
    expect(Date.now() - cancelled).toBeLessThan(8000);
  }, 90_000);

  it("a 404 page with plenty of text shows content, reports its status and is still not read", async () => {
    const r = await run({ status: 404, body: html("<h1>Not found</h1><p>The requested page was not found on this server today.</p>") });
    expect({ status: r.status, content: r.content, read: r.read }).toEqual({ status: 404, content: true, read: false });
  }, 90_000);

  it("does not read an answer of another type: the browser downloads it instead", async () => {
    const r = await run({ type: "application/octet-stream", body: html(`<p>${TEXT_20}</p>`) });
    expect(r.read).toBe(false);
  }, 90_000);
});

// Loading runs into the time limit: the status and type of the last answer of the main document decide.
const first = html(`<p>This page shows more than twenty characters of text.</p>`).replace("</body></html>", "");
browser("when loading runs into the time limit", () => {
  const timeouts: [string, Fixture, { status: number | null; content: boolean; read: boolean; layer: "ok" | "error" }][] = [
    ["a 200 HTML answer whose text arrived and whose rest never comes is read", { status: 200, hang: "after-body", body: first }, { status: 200, content: true, read: true, layer: "ok" }],
    ["a 404 HTML answer with text, then nothing more, is not read", { status: 404, hang: "after-body", body: first }, { status: 404, content: true, read: false, layer: "ok" }],
    ["a 200 HTML answer with nothing to see yet is not read", { status: 200, hang: "after-body", body: '<!doctype html><html><head><title>t</title></head><body><div id="root"></div>' }, { status: 200, content: false, read: false, layer: "ok" }],
    ["a 200 JSON answer that stops half way is not read", { status: 200, type: "application/json", hang: "after-body", body: '{"message":"this is a json answer from an api",' }, { status: 200, content: false, read: false, layer: "ok" }],
    ["no answer at all is reported as not loaded, and is not read", { hang: "before-headers" }, { status: null, content: false, read: false, layer: "error" }],
  ];
  // A blocking script that never arrives keeps goto from finishing: it really runs into the limit, and
  // only the last answer of the main document tells the status. At the end of the body the text is
  // there already; in the head the parser waits and nothing is built yet.
  const text = "<p>This page shows more than twenty characters of text.</p>";
  const script = '<script src="http://never-arrives.example/a.js"></script>';
  const withScript = (status: number, where: "head" | "end"): Fixture => ({
    status,
    body: where === "head" ? `<!doctype html><html><head><title>t</title>${script}</head><body>${text}</body></html>` : `<!doctype html><html><head><title>t</title></head><body>${text}${script}</body></html>`,
  });
  timeouts.push(
    ["a 200 page with text whose script at the end never arrives is read, with status 200", withScript(200, "end"), { status: 200, content: true, read: true, layer: "ok" }],
    ["a 404 page with text whose script at the end never arrives is not read, with status 404", withScript(404, "end"), { status: 404, content: true, read: false, layer: "ok" }],
    ["a 200 page whose script in the head never arrives shows nothing yet and is not read", withScript(200, "head"), { status: 200, content: false, read: false, layer: "ok" }],
  );
  fixtures.set("never-arrives.example", { hang: "before-headers" });
  for (const [name, fixture, want] of timeouts) {
    it(name, async () => {
      const r = await run(fixture);
      expect(r.layer.status, String(r.layer.note)).toBe(want.layer);
      expect({ status: r.status, content: r.content, read: r.read }).toEqual({ status: want.status, content: want.content, read: want.read });
    }, 90_000);
  }
});

// Form fields: a visible field a visitor can fill in counts from 8 x 8 pixels, whatever the page
// says in words; buttons and fields that are hidden or lie outside the window do not.
const field = (attrs: string, style = "") => `<input ${attrs} style="${style}">`;
const form = (inner: string) => `<form action="/x">${inner}</form>`;
const tiny = (w: number, h: number) => field('name="a"', `width:${w}px;height:${h}px;padding:0;border:0`);
const many = (n: number, one: string) => Array.from({ length: n }, () => one).join("");

const fieldCases: [string, Fixture, boolean][] = [
  ["a login form without any text", { body: html(form('<input name="u"><input type="password" name="p">')) }, true],
  ["a single password field", { body: html(form('<input type="password" name="p">')) }, true],
  ["a search field without a form around it", { body: html('<input type="search" name="q">') }, true],
  ["a textarea", { body: html(form('<textarea name="m"></textarea>')) }, true],
  ["a select", { body: html(form('<select name="s"><option>a</option></select>')) }, true],
  ["a field of 8x8 pixels", { body: html(form(tiny(8, 8))) }, true],
  ["a field of 7x7 pixels", { body: html(form(tiny(7, 7))) }, false],
  ["a field of 8x7 pixels", { body: html(form(tiny(8, 7))) }, false],
  ["a field of 4x4 pixels", { body: html(form(tiny(4, 4))) }, false],
  ["a field with display:none", { body: html(form(field('name="a"', "display:none"))) }, false],
  ["a field with visibility:hidden", { body: html(form(field('name="a"', "visibility:hidden"))) }, false],
  ["a field with opacity:0", { body: html(form(field('name="a"', "opacity:0"))) }, false],
  ["a field with the attribute hidden", { body: html(form('<input name="a" hidden>')) }, false],
  ["a field inside a form with display:none", { body: html('<form style="display:none"><input name="a"></form>') }, false],
  ["a field inside an element with display:none", { body: html(form('<div style="display:none"><input name="a"></div>')) }, false],
  ["a field far to the right of the window", { body: html(form(field('name="a"', "position:absolute;left:3000px;top:10px"))) }, false],
  ["a field of type hidden", { body: html(form('<input type="hidden" name="a">')) }, false],
  ["a form with only a submit button", { body: html(form('<input type="submit" value="Go">')) }, false],
  ["a form with only a button element", { body: html(form("<button>Go</button>")) }, false],
  ["a form with only button, reset and image inputs", { body: html(form(`<input type="button" value="a"><input type="reset">${'<input type="image" src="' + PNG + '" width="10" height="10">'}`)) }, false],
  ["a hidden field next to a visible field", { body: html(form('<input type="hidden" name="a"><input name="b">')) }, true],
  ["a field with aria-hidden=true that is visible", { body: html(form('<input name="a" aria-hidden="true">')) }, true],
  // The limit counts every matching element, shown or not; type=hidden never matches the selector,
  // so the filler fields must be display:none to count against it.
  ["199 display:none fields and then a visible one (the 200th)", { body: html(form(many(199, field('name="a"', "display:none")) + '<input name="v">')) }, true],
  ["200 display:none fields and then a visible one (the 201st, behind the limit)", { body: html(form(many(200, field('name="a"', "display:none")) + '<input name="v">')) }, false],
  // Wanted: a page that buries its only visible field behind far more than 200 others counts as not read
  // (the check stops looking at 200 to stay cheap); it is then judged by what the plain fetch saw.
  ["300 display:none fields and then a visible one (far behind the limit)", { body: html(form(many(300, field('name="a"', "display:none")) + '<input name="v">')) }, false],
  ["ordinary text with a search form", { body: html(`<h1>Bakery</h1><p>Fresh bread every morning from six o'clock.</p>${form('<input type="search" name="q">')}`) }, true],
];

browser("what the browser check reads as a form field", () => {
  for (const [name, fixture, reads] of fieldCases) {
    it(`${reads ? "reads" : "does not read"}: ${name}`, async () => {
      const r = await run(fixture);
      expect(r.layer.status, String(r.layer.note)).toBe("ok");
      expect({ content: r.content, read: r.read }).toEqual({ content: reads, read: reads });
    }, 90_000);
  }
});
