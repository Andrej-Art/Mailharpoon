import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { withEvidence, fuse } from "@/lib/analyzers/fusion";
import { emptyPageData, inspectHtml } from "@/lib/analyzers/page-inspect";
import { signal, type LayerResult } from "@/lib/analyzers/types";
import { parseTarget } from "@/lib/analyzers/url";
import { agentVerdict } from "@/lib/mcp/agent-verdict";
import { closePageWorkers, inspectPage, PageNotEvaluable, PagePool, WORKER_FILE, type PoolOptions } from "@/lib/page-worker/client";
import { checkReply, inspectedFields } from "@/lib/page-worker/reply";
import { saysNotEvaluable } from "@/components/report-why";
import { buildPageWorker } from "../../../scripts/build-page-worker.mjs";

const t = parseTarget("https://small-shop.example/");
const dir = mkdtempSync(path.join(tmpdir(), "page-worker-"));
const pools: PagePool[] = [];
/** A pool on a worker written for the test; `js` answers one message `m`. */
function pool(name: string, js: string, opts: Partial<PoolOptions> = {}): PagePool {
  const file = path.join(dir, `${name}.cjs`);
  writeFileSync(file, `const { parentPort } = require("node:worker_threads"); const env = process.env; parentPort.on("message", (m) => { ${js} });`);
  const p = new PagePool({ file, size: 2, timeoutMs: 3000, memoryMb: 256, idleMs: 30_000, env: {}, ...opts });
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

  it("runs two at most, and waiting counts", async () => {
    const p = pool("wait", LOOP_OR_OK, { timeoutMs: 700 });
    const start = Date.now();
    const all = ["loop", "loop", "ok", "ok"].map((h) => note(p.read(h, t.href, t)));
    expect(p.alive).toBe(2);
    expect(await Promise.all(all)).toEqual(["not_evaluable", "not_evaluable", "not_evaluable", "not_evaluable"]);
    expect(Date.now() - start).toBeLessThan(1500);
  });

  it("crash, end and a file that is not there: all the same, and the process goes on", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const cases = [
      pool("crash", `throw new Error("x");`),
      pool("exit", `process.exit(0);`),
      new PagePool({ file: path.join(dir, "missing.cjs"), size: 2, timeoutMs: 3000, memoryMb: 256, idleMs: 30_000, env: {} }),
    ];
    for (const p of cases) expect(await note(p.read("x", t.href, t))).toBe("not_evaluable");
    pools.push(cases[2]);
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
    expect(await waiting).toBe("not_evaluable");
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
});

describe("a page that could not be evaluated", () => {
  const layer = (name: LayerResult["layer"], more: Partial<LayerResult> = {}): LayerResult => ({ layer: name, status: "ok", ms: 1, signals: [], ...more });
  const popular = layer("reputation", { signals: [signal("reputation", "tranco_rank", -2.8, { rank: 500 })] });
  const readPage = layer("page", { data: { ...emptyPageData(t.href, t.registrable), status: 200, content: true } });
  const read = layer("render", { data: { status: 200, finalUrl: t.href, page: { ...emptyPageData(t.href, t.registrable), content: true } } });
  const verdict = (layers: LayerResult[]) => withEvidence(fuse(layers), layers, t.href);
  const agent = (layers: LayerResult[], locale: "de" | "en") => agentVerdict({ result: verdict(layers), layers, depth: "deep", locale, checkedUrl: t.href, domain: t.registrable });

  it.each(["not_evaluable", "page_too_complex"])("%s is never safe and never allow, not even for a popular site", (n) => {
    for (const layers of [
      [popular, layer("page", { status: "error", note: n })],
      [popular, readPage, layer("render", { status: "error", note: n })],
    ]) {
      expect(verdict(layers).verdict).toBe("unknown");
      expect(saysNotEvaluable(layers)).toBe(true);
      for (const locale of ["de", "en"] as const) {
        const a = agent(layers, locale);
        expect(a).toMatchObject({ decision: "ask", complete: false });
        expect(a.reasons.map((r) => r.id)).toContain("page_not_evaluable");
      }
    }
  });

  it("counts as read when the browser read it", () => {
    const layers = [popular, layer("page", { status: "error", note: "not_evaluable" }), read];
    expect(verdict(layers).verdict).toBe("safe");
    expect(saysNotEvaluable(layers)).toBe(false);
  });
});
