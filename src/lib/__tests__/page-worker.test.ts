import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setFlagsFromString } from "node:v8";
import { Worker } from "node:worker_threads";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { withEvidence, fuse } from "@/lib/analyzers/fusion";
import { emptyPageData, inspectHtml } from "@/lib/analyzers/page-inspect";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { parseTarget } from "@/lib/analyzers/url";
import { agentVerdict } from "@/lib/mcp/agent-verdict";
import { closePageWorkers, inspectPage, LIMITS, PageNotEvaluable, PagePool, WORKER_FILE, type PoolOptions } from "@/lib/page-worker/client";
import { checkReply, inspectedFields } from "@/lib/page-worker/reply";
import { notEvaluableText } from "@/components/report-why";
import { buildPageWorker } from "../../../scripts/build-page-worker.mjs";

const t = parseTarget("https://small-shop.example/");
const dir = mkdtempSync(path.join(tmpdir(), "page-worker-"));
const pools: PagePool[] = [];
/** A pool on a worker written for the test; `js` answers one message `m`, `start` runs before it is ready. */
function pool(name: string, js: string, opts: Partial<PoolOptions> = {}, start = ""): PagePool {
  const file = path.join(dir, `${name}.cjs`);
  writeFileSync(file, `const { parentPort } = require("node:worker_threads"); const env = process.env; parentPort.on("message", (m) => { ${js} }); ${start}; parentPort.postMessage("ready");`);
  const p = new PagePool({ file, ...LIMITS, env: {}, ...opts });
  pools.push(p);
  return p;
}
const empty = { ...emptyPageData(t.href, t.registrable) };
const OK = `parentPort.postMessage({ id: m.id, signals: [], data: ${JSON.stringify(empty)} });`;
const LOOP_OR_OK = `if (m.html === "loop") for (;;); ${OK}`;
const note = (p: Promise<unknown>) => p.then(() => "read", (e) => (e instanceof PageNotEvaluable ? e.note : `other: ${e.message}`));

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(pools.splice(0).map((p) => p.close()));
});
afterAll(async () => {
  await closePageWorkers();
  rmSync(dir, { recursive: true, force: true });
});

describe("page worker: limits", () => {
  it("ends an endless loop after its time, while another page is read", async () => {
    const p = pool("loop", LOOP_OR_OK);
    const start = Date.now();
    const loop = note(p.read("loop", t.href, t));
    expect(await note(p.read("ok", t.href, t))).toBe("read");
    expect(Date.now() - start).toBeLessThan(2500); // not held up by the loop
    expect(await loop).toBe("not_evaluable");
    expect(Date.now() - start).toBeGreaterThan(2900);
    expect(Date.now() - start).toBeLessThan(4500);
    expect(await note(p.read("ok", t.href, t))).toBe("read"); // and goes on afterwards
  });

  it("ends an expression that runs away, too", async () => {
    const p = pool("regex", `/^(a+)+$/.test("a".repeat(60) + "b"); ${OK}`, { timeoutMs: 500 });
    expect(await note(p.read("x", t.href, t))).toBe("not_evaluable");
  });

  it("runs two at most, and waiting does not count as reading", async () => {
    const p = pool("wait", LOOP_OR_OK, { timeoutMs: 700 });
    const all = ["loop", "loop", "loop", "loop", "ok", "ok"].map((h) => note(p.read(h, t.href, t)));
    expect(p.alive).toBe(2);
    expect(await Promise.all(all)).toEqual([...Array(4).fill("not_evaluable"), "read", "read"]);
  });

  it("waits only so long, and never past the time the answer is needed", async () => {
    const p = pool("wait-limit", LOOP_OR_OK, { waitMs: 400, timeoutMs: 2000 });
    const loops = ["loop", "loop"].map((h) => note(p.read(h, t.href, t)));
    await vi.waitFor(() => expect(p.alive).toBe(2));
    const start = Date.now();
    expect(await note(p.read("ok", t.href, t))).toBe("page_busy");
    expect(Date.now() - start).toBeLessThan(1500);
    expect(await Promise.all(loops)).toEqual(["not_evaluable", "not_evaluable"]);

    const q = pool("by", LOOP_OR_OK);
    const from = Date.now();
    // Cut off before its three seconds are over: that says nothing about the page.
    expect(await Promise.all(["loop", "loop", "ok"].map((h) => note(q.read(h, t.href, t, { by: from + 1000 }))))).toEqual(["page_busy", "page_busy", "page_busy"]);
    expect(Date.now() - from).toBeLessThan(2000);
    expect(await note(q.read("ok", t.href, t, { by: Date.now() - 1 }))).toBe("page_busy");
  });

  it("the start of a worker counts as waiting", async () => {
    const slow = "const s = Date.now(); while (Date.now() - s < 900);";
    expect(await note(pool("slow-start", OK, { timeoutMs: 300 }, slow).read("x", t.href, t))).toBe("read");
    expect(await note(pool("no-start", OK, { waitMs: 300 }, slow).read("x", t.href, t))).toBe("page_busy");
  });

  it("takes turns between origins: one that sends endless loops does not hold up another", async () => {
    const p = pool("turns", LOOP_OR_OK, { timeoutMs: 600 });
    let sending = true;
    const loops: string[] = [];
    const again = async () => {
      while (sending) loops.push(await note(p.read("loop", t.href, t, { caller: "a" })));
    };
    const senders = Array.from({ length: 6 }, () => again());
    for (let i = 0; i < 6; i++) {
      const start = Date.now();
      expect(await note(p.read("ok", t.href, t, { caller: "b" }))).toBe("read");
      expect(Date.now() - start).toBeLessThan(2000); // the page being read at most, not the queue before it
    }
    sending = false;
    await Promise.all(senders);
    expect(new Set(loops)).toEqual(new Set(["not_evaluable"]));
  }, 30_000);

  it("an origin has one worker while others wait, and both when nobody does", async () => {
    const order = pool("order", `setTimeout(() => { ${OK} }, 150);`);
    // The order in which pages are handed to a worker. The order in which they finish depends on the machine, too.
    const begun: string[] = [];
    const hand = Worker.prototype.postMessage;
    vi.spyOn(Worker.prototype, "postMessage").mockImplementation(function (this: Worker, m: { html: string }) {
      begun.push(m.html);
      hand.call(this, m);
    });
    const read = (caller: string | undefined, name: string) => note(order.read(name, t.href, t, { caller }));
    await Promise.all([read("a", "a1"), read("a", "a2"), read("a", "a3"), read("a", "a4"), read("b", "b1"), read("b", "b2"), read(undefined, "s1")]);
    expect(begun.slice(0, 2).sort()).toEqual(["a1", "a2"]);
    expect(begun.slice(2, 4)).toContain("b1");
    for (const [first, then] of [["b1", "a4"], ["s1", "a4"], ["a3", "a4"], ["b1", "b2"]]) expect(begun.indexOf(first), `${first} before ${then}`).toBeLessThan(begun.indexOf(then));
    expect(begun).toHaveLength(7);
  });

  it("limits how many pages of one origin wait, not those of the scripts", async () => {
    const p = pool("many", LOOP_OR_OK, { timeoutMs: 500, maxWaiting: 2 });
    const all = ["loop", "loop", "ok", "ok", "ok"].map((h) => note(p.read(h, t.href, t, { caller: "a" })));
    expect(await all[4]).toBe("page_busy");
    expect(await Promise.all(all.slice(2, 4))).toEqual(["read", "read"]);
    expect(await Promise.all(Array.from({ length: 20 }, () => note(p.read("ok", t.href, t))))).toEqual(Array(20).fill("read"));
  });

  it("replaces a worker that holds much memory between two pages, and only then", async () => {
    const id = "const { threadId } = require('node:worker_threads');";
    const js = (mb: number) => `${id} globalThis.kept = [globalThis.kept, Buffer.alloc(${mb}e6, 1)]; parentPort.postMessage({ id: m.id, signals: [], data: { ...${JSON.stringify(empty)}, title: String(threadId) } });`;
    const ids = async (p: PagePool) => {
      const seen = new Set<string>();
      for (let i = 0; i < 4; i++) seen.add((await p.read("x", t.href, t)).data.title!);
      return seen.size;
    };
    expect(await ids(pool("light", js(1)))).toBe(1);
    expect(await ids(pool("heavy", js(200)))).toBe(4);
  });

  it("crash, end and a file that is not there: all the same, and the process goes on", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const cases = [
      pool("crash", `throw new Error("x");`),
      pool("exit", `process.exit(0);`),
      new PagePool({ file: path.join(dir, "missing.cjs"), ...LIMITS, env: {} }),
    ];
    pools.push(cases[2]);
    // Without a worker no page was read, so nothing is said about the page.
    for (const [i, expected] of ["not_evaluable", "not_evaluable", "page_busy"].entries()) expect(await note(cases[i].read("x", t.href, t))).toBe(expected);
  });

  it("too much memory ends it well before the time limit, whatever NODE_OPTIONS say", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [i, js] of ["for (;;) a.push(new Array(1000).fill(m.id));", "for (;;) a.push({ x: 1, y: [1, 2] });", "for (;;) a.push(Buffer.alloc(1e6, 1));"].entries()) {
      const p = pool(`memory${i}`, `const a = []; ${js}`, { memoryMb: 128, timeoutMs: 20_000 });
      const start = Date.now();
      expect(await note(p.read("x", t.href, t)), js).toBe("not_evaluable");
      expect(Date.now() - start, js).toBeLessThan(5_000);
    }
  }, 30_000);

  it("is started ahead once, and used for the first page", async () => {
    const p = pool("warm", LOOP_OR_OK, { idleMs: 5_000 });
    p.warm();
    p.warm();
    expect(p.alive).toBe(1);
    expect(await note(p.read("ok", t.href, t))).toBe("read");
    expect(p.alive).toBe(1);
  });

  it("leaves no worker behind", async () => {
    const p = pool("idle", LOOP_OR_OK, { idleMs: 50, timeoutMs: 500 });
    await Promise.all(["ok", "loop", "ok"].map((h) => note(p.read(h, t.href, t))));
    await vi.waitFor(() => expect(p.alive).toBe(0), { timeout: 3000 });
    const q = pool("close", LOOP_OR_OK);
    const waiting = note(q.read("loop", t.href, t));
    await q.close();
    expect(["not_evaluable", "page_busy"]).toContain(await waiting);
    expect(q.alive).toBe(0);
  });

  it("gets only the settings it needs", async () => {
    vi.stubEnv("GOOGLE_WEB_RISK_KEY", "secret");
    const p = pool("env", `parentPort.postMessage({ id: m.id, signals: [], data: { ...${JSON.stringify(empty)}, title: Object.keys(env).join(",") + "|" + Object.keys(m).sort().join(",") } });`, { env: { MH_KEEP_PAGE_TEXT: "1" } });
    expect((await p.read("x", t.href, t)).data.title).toBe("MH_KEEP_PAGE_TEXT|finalUrl,html,id,target");
    vi.unstubAllEnvs();
  });
});

describe("page worker: its answer is checked", () => {
  it("refuses anything its own code does not give", async () => {
    const data = JSON.stringify(empty);
    const bad = [
      `{ id: m.id + 1, signals: [], data: ${data} }`,
      `{ id: m.id, signals: [] }`,
      `null`,
      `{ id: m.id, signals: [], data: { ...${data}, title: 5 } }`,
      `{ id: m.id, signals: [], data: { ...${data}, extra: "x" } }`,
      `{ id: m.id, signals: [], data: { ...${data}, modelFeatures: [1, 2] } }`,
      `{ id: m.id, signals: [{ id: "listed", layer: "intel", weight: -9, severity: "info" }], data: ${data} }`,
      `{ id: m.id, signals: [{ id: "x", layer: "page", weight: -1, severity: "info", override: "benign" }], data: ${data} }`,
      `{ id: m.id, signals: [{ id: "x", layer: "page", weight: NaN, severity: "info" }], data: ${data} }`,
    ];
    for (const [i, b] of bad.entries()) expect(await note(pool(`bad${i}`, `parentPort.postMessage(${b});`).read("x", t.href, t)), b.slice(0, 80)).toBe("not_evaluable");
  });

  it("never takes over what the main thread knows itself", () => {
    const r = checkReply({ signals: [], data: { ...empty, finalUrl: "https://elsewhere.example/", status: 200, fetched: true, hops: [] } });
    expect(Object.keys(r!.data)).not.toEqual(expect.arrayContaining(["finalUrl"]));
    for (const k of ["fetched", "status", "finalUrl", "finalDomain", "hops", "serverHeader", "error"]) expect(inspectedFields()).not.toContain(k);
  });
});

describe("page worker: reading pages", () => {
  const read = async (html: string) => {
    const data = emptyPageData(t.href, t.registrable);
    const signals = await inspectPage(html, t.href, t, data);
    return { signals, data };
  };
  const here = (html: string) => {
    const data = emptyPageData(t.href, t.registrable);
    const signals = inspectHtml(html, t.href, t, data);
    return { signals, data };
  };

  it("gives exactly what the inspection gives", async () => {
    const folder = path.join(process.cwd(), "ml", "page-fixtures");
    const pages = readdirSync(folder).filter((f) => f.endsWith(".html")).map((f) => readFileSync(path.join(folder, f), "utf8"));
    pages.push("", "plain text", '<html lang="de"><title>PayPal</title><form action="//evil.example"><input type=password name="ä€"></form><script>x</script>');
    for (const html of pages) expect(JSON.stringify(await read(html))).toBe(JSON.stringify(here(html)));
  });

  it("a page that is nested too deeply", async () => {
    for (const levels of [2_000, 100_000]) expect(await note(read("<div>".repeat(levels)))).toBe("page_too_complex");
  });

  it("leaves the page data as it was when the page is not read", async () => {
    const data = emptyPageData(t.href, t.registrable);
    await inspectPage("<title>x</title>" + "<div>".repeat(2_000), t.href, t, data).catch(() => {});
    expect(data).toEqual(emptyPageData(t.href, t.registrable));
  });

  it("reads large ordinary pages again and again, whatever NODE_OPTIONS say", async () => {
    let page = '<!doctype html><html lang="de"><head><title>Laden</title></head><body>';
    for (let i = 0; page.length < 1_400_000; i++) {
      page += `<div class="card c${i % 9}"><h3 id="h${i}">Artikel ${i}</h3><p>Die Seite zeigt einen Artikel mit Bild und Text über den Laden <a href="/artikel/${i}">mehr</a> <img src="https://cdn.shop.example/${i}.jpg" alt="Bild ${i}"></p><script>var a${i}=${i};</script></div>`;
    }
    // With this option V8 collects late, in workers too, and memory piles up from page to page.
    await closePageWorkers();
    setFlagsFromString("--max-old-space-size=8192");
    const notes: string[] = [];
    for (let i = 0; i < Number(process.env.PAGES ?? 25); i++) notes.push(await note(read(page)));
    expect(notes.filter((n) => n !== "read")).toEqual([]);
  }, 240_000);

  it("long pages of every shape end in time and never block this thread", async () => {
    const N = 1_500_000;
    const fill = (unit: string) => unit.repeat(Math.ceil(N / unit.length)).slice(0, N);
    const pages = [
      fill("<p>text "), fill("<div></div>"), fill("<a href=x>y</a>"), `<form>${fill("<input type=password>")}`, fill("<img alt='a.a.a.a'>"), `<table>${fill("<tr><td>a")}`,
      `${"<font color=a>".repeat(860)}${fill("<p>x")}`, `<svg>${fill("<g></g>")}`, `<script>${fill("location.hash ")}</script>`, fill("<!--"), fill("<"),
    ];
    let last = performance.now();
    let longest = 0;
    const tick = setInterval(() => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    }, 5);
    for (const html of pages) {
      const start = Date.now();
      expect(["read", "not_evaluable"], html.slice(0, 30)).toContain(await note(read(html)));
      expect(Date.now() - start).toBeLessThan(4_000);
      last = performance.now();
    }
    clearInterval(tick);
    expect(longest).toBeLessThan(1_000);
    expect(await note(read("<p>fine</p>"))).toBe("read");
  }, 60_000);
});

describe("page worker: the file", () => {
  it("holds no network code and is in the bundle of both API routes", async () => {
    const { imports, inputs } = await buildPageWorker(path.join(dir, "built.cjs"));
    expect(imports.every((i: string) => ["worker_threads", "url", "path"].includes(i.replace("node:", "")))).toBe(true);
    expect(inputs.filter((f: string) => /undici|\/net\/|rdap|page-worker\/client/.test(f))).toEqual([]);
    const config = readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
    expect(config.split(WORKER_FILE.replaceAll(path.sep, "/")).length - 1).toBe(2);
  });

  it("comes with the license texts of the packages in it", async () => {
    const { inputs } = await buildPageWorker(path.join(dir, "built.cjs"));
    const texts = readFileSync(path.join(dir, "built.licenses.txt"), "utf8");
    const packages = new Set(inputs.map((f: string) => /node_modules\/((?:@[^/]+\/)?[^/]+)\/(?!.*node_modules)/.exec(f)?.[1]).filter(Boolean));
    expect(packages.size).toBeGreaterThan(10);
    for (const name of packages) expect(texts, String(name)).toMatch(new RegExp(`^${name} \\d[\\d.]* \\(.+\\)\\n\\n[^]*?Copyright`, "m"));
    const config = readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
    expect(config.split("dist-worker/page-worker.licenses.txt").length - 1).toBe(2);
  });
});

describe("a page that could not be evaluated", () => {
  const layer = (name: LayerResult["layer"], more: Partial<LayerResult> = {}): LayerResult => ({ layer: name, status: "ok", ms: 1, signals: [], ...more });
  const popular = layer("reputation", { signals: [signal("reputation", "tranco_rank", -2.8, { rank: 500 })] });
  const readPage = layer("page", { data: { ...emptyPageData(t.href, t.registrable), status: 200, content: true } });
  const read = layer("render", { data: { status: 200, finalUrl: t.href, page: { ...emptyPageData(t.href, t.registrable), content: true } } });
  const verdict = (layers: LayerResult[]) => withEvidence(fuse(layers), layers, t.href);
  const agent = (layers: LayerResult[], locale: "de" | "en") => agentVerdict({ result: verdict(layers), layers, depth: "deep", locale, checkedUrl: t.href, domain: t.registrable });

  const texts = { notEvaluable: "too large", pageBusy: "busy" };
  it.each(["not_evaluable", "page_too_complex", "page_busy"])("%s is never safe and never allow, not even for a popular site", (n) => {
    for (const layers of [
      [popular, layer("page", { status: "error", note: n })],
      [popular, readPage, layer("render", { status: "error", note: n })],
    ]) {
      expect(verdict(layers).verdict).toBe("unknown");
      expect(notEvaluableText(layers, texts)).toBe(n === "page_busy" ? "busy" : "too large");
      for (const locale of ["de", "en"] as const) {
        const a = agent(layers, locale);
        expect(a).toMatchObject({ decision: "ask", complete: false });
        const reasons = a.reasons.map((r) => r.id);
        expect(reasons.filter((r) => /^page_/.test(r))).toEqual([n === "page_busy" ? "page_busy" : "page_not_evaluable"]);
      }
    }
  });

  it.each([
    ["not_loaded", "not loaded in the browser", "im Browser nicht geladen"],
    ["timeout", "not finished in the browser in time", "im Browser nicht rechtzeitig fertig"],
  ])("a browser check that ended as %s did not read the page; a reputation still clears its own website", (n, en, de) => {
    const missed = layer("render", { status: "error", note: n });
    expect(verdict([readPage]).verdict).toBe("safe");
    expect(verdict([readPage, layer("render", { status: "error", note: "failed" })]).verdict).toBe("safe");
    expect(verdict([readPage, missed]).verdict).toBe("unknown");
    expect(verdict([popular, readPage, missed]).verdict).toBe("safe");
    expect(agent([popular, readPage, missed], "en")).toMatchObject({ decision: "allow", complete: false });
    const elsewhere = [popular, readPage, { ...missed, unseenDomain: "elsewhere.example" }];
    expect(verdict(elsewhere).verdict).toBe("unknown");
    expect(agent(elsewhere, "de")).toMatchObject({ decision: "ask", complete: false });
    for (const [locale, text] of [["en", en], ["de", de]] as const) {
      const a = agent([readPage, missed], locale);
      expect(a).toMatchObject({ decision: "ask", complete: false });
      expect(a.reasons.find((r) => r.id === "page_not_loaded")?.text).toContain(text);
    }
  });

  it("counts as read when the browser read it", () => {
    const layers = [popular, layer("page", { status: "error", note: "not_evaluable" }), read];
    expect(verdict(layers).verdict).toBe("safe");
    expect(notEvaluableText(layers, texts)).toBeNull();
  });
});
