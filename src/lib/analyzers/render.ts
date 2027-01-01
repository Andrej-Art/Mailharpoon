// Rendered page check: open the link in a real (headless) browser, let its scripts run and
// inspect what a visitor actually sees. Phishing kits often build the login form in
// JavaScript or show scanners a harmless page (CrawlPhish, IEEE S&P 2021), which the plain
// HTML fetch in page.ts cannot see. All browser traffic passes the vetted egress proxy.
import type { CDPSession, HTTPRequest } from "puppeteer-core";
import { parse } from "tldts";
import { startEgressProxy } from "@/lib/net/egress-proxy";
import { BROWSER_UA } from "@/lib/net/safe-fetch";
import { acquireBrowser, configuredUserAgent, renderEnabled, type Lease } from "@/lib/render/browser";
import { analyzeBrand, forwardsToOwnName, isOfficialDomain, ownsBrand, sameOwner } from "./brand";
import { emptyPageData, GATE_RE, isHtmlType, type PageData } from "./page-inspect";
import { inspectPage, PageNotEvaluable, type ReadOptions } from "@/lib/page-worker/client";
import { headersReserved } from "./page-flags";
import { isUserContentHost, popularRankOfHost } from "./reputation";
import { LAYER_FAILED, NOT_LOADED, signal, TIMEOUT, type LayerResult, type Signal } from "./types";
import { parseTarget, type ParsedTarget } from "./url";

export interface RenderData {
  finalUrl: string;
  /** HTTP status of the main document, null when the browser did not report one. */
  status: number | null;
  finalDomain: string;
  title: string;
  /** JPEG of the first screen as data URI. */
  screenshot: string | null;
  /** Visible password fields in the page and all of its frames. */
  passwordFields: number;
  frames: number;
  requests: number;
  blockedRequests: number;
  page: PageData;
  /** The page did not give its content at the first try (it was navigating, or busy) and was read again. */
  reread?: boolean;
  /** With keepServerHtml: the same inspection on the HTML the server sent for the last main document, before any script ran. */
  serverPage?: PageData;
  /** With keepServerHtml: why that HTML could not be read (types.ts, notEvaluated, or "not_received"); the rest of the check stands. */
  serverPageNote?: string;
  /** Frames that did not say in time whether they show a password field. */
  silentFrames?: number;
  /** With allowNavigation: a navigation of the main window was refused, so the page shown is where it stopped. */
  navigationRefused?: boolean;
  /**
   * With checkReservations: noai, noimageai or tdm-reservation in the main document's headers or meta tags. Also true
   * when the server's HTML was to be read and could not be: what cannot be checked counts as reserved.
   */
  reserved?: boolean;
  /** With maxBytes: the byte budget ran out, so later requests of the page were refused. */
  truncated?: boolean;
  /** With reportDocument: facts about the last main document as the server sent it. */
  document?: {
    /** Its Content-Type header. */
    contentType: string;
    /** The header "cf-mitigated: challenge" (a challenge in front of the site). */
    challengeHeader: boolean;
  };
}

/** The first main document of a visit as the server sent it, before any script ran: what a plain fetch gets. */
export interface FirstDocument {
  url: string;
  status: number;
  headers: Record<string, string>;
  /** Every station of the server's redirects, the document itself last. */
  hops: { url: string; status: number; location?: string }[];
  /** Its text, or null when it could not be received. */
  body: string | null;
}

/**
 * Options for batch runs that collect features; all off by default, so the live scan is unchanged.
 */
export interface RenderOptions {
  /** Ends the check after this time with the note TIMEOUT. */
  limitMs?: number;
  /** Who asked, and when the answer is needed (page-worker/client.ts). */
  reading?: ReadOptions;
  /** Closes this check's browser session as soon as the caller no longer wants the result. */
  signal?: AbortSignal;
  /**
   * Asked before every navigation of the main window after the first (server redirect, script, meta refresh, form). It
   * can only refuse: false, an error or no answer within navigationCheckMs stops the navigation before the target is
   * contacted. Frames are asked for too, the first navigation included; every station of a server redirect is a
   * navigation of its own. `main` is true for the main window.
   */
  allowNavigation?: (next: string, from: string, main: boolean) => boolean | Promise<boolean>;
  navigationCheckMs?: number;
  /** Requests to these hosts (e.g. a fixed list of advertising and analytics hosts) are not made. */
  blockHost?: (host: string, navigation: boolean) => boolean;
  /** Which frames are asked for password fields, by their host; without it all are. Nothing else is read from frames. */
  countFrame?: (host: string) => boolean;
  /** Also inspect the HTML of the last main document as the server sent it (serverPage). Kept in memory only. */
  keepServerHtml?: boolean;
  /**
   * For a visit without a plain fetch before it: makes the page layer from the first document of this visit (null when none
   * came), and the check goes on as if that layer had been passed in as `fetched`. The browser gets a first document only once it
   * is complete, so one whose end does not come in time counts as not loaded.
   */
  plainFrom?: (first: FirstDocument | null) => Promise<LayerResult<PageData>>;
  /** Report reservations against text and data mining (reserved). */
  checkReservations?: boolean;
  /** false: no screenshot. */
  screenshot?: boolean;
  /** false: do not wait out a "verifying your browser" screen (no reload either way). */
  waitOutGate?: boolean;
  /** Service workers neither run nor answer requests, so a page cannot fetch behind the request checks. */
  bypassServiceWorker?: boolean;
  /**
   * New windows and tabs reach no host: the egress proxy contacts only hosts whose requests the checks of the main
   * window let through (as with allowNavigation), so a window opened by any means stays without network.
   */
  noNewWindows?: boolean;
  /** At most this many bytes per page over the network; further requests are refused (truncated is set). */
  maxBytes?: number;
  /** Report the content type and the challenge header of the main document (document), or without a page what the website answered (answered). */
  reportDocument?: boolean;
}

const MAX_REQUESTS = 250;
const MAX_HTML = 1_500_000;
const FRAMES_MS = 2000;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const within = <T,>(ms: number, p: Promise<T>, fallback: T) => Promise.race([p, sleep(ms).then(() => fallback)]);
/**
 * The promise, or a rejection as soon as the signal aborts. A page that is being opened while its context closes would
 * otherwise only fail after the browser's own time limit of 30 s.
 */
function unlessAborted<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    signal.addEventListener("abort", stop, { once: true });
    p.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}
const reg = (u: string) => parse(u, { allowPrivateDomains: true }).domain ?? "";

/** The navigation of the main window that is under way, and the address of the last one. */
interface Way {
  on: HTTPRequest | null;
  last: string;
  /** HTTP status of the last answer of a website for the main window, redirects included. */
  status: number | null;
  /** The page layer: the one passed in, or the one of plainFrom. */
  fetched?: LayerResult<PageData>;
}

export async function analyzeRender(t: ParsedTarget, fetched?: LayerResult<PageData>, opts: RenderOptions = {}): Promise<LayerResult<RenderData>> {
  const way: Way = { on: null, last: t.href, status: null, fetched };
  const { limitMs } = opts;
  const told = (r: LayerResult<RenderData>) => (opts.reportDocument && r.status === "error" ? { ...r, answered: way.status } : r);
  if (!limitMs) return told(await look(t, opts, way));
  // Ended here and not by the caller, because only here it is known which page is missing. The browser is still released
  // by the check itself.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<LayerResult<RenderData>>((resolve) => {
    timer = setTimeout(() => resolve({ layer: "render", status: "error", ms: limitMs, signals: [], note: TIMEOUT, ...unseen(t, way.fetched?.data?.finalUrl, way.last) }), limitMs);
  });
  return told(await Promise.race([look(t, opts, way), late]).finally(() => clearTimeout(timer)));
}

/** Browser checks of this process that have not closed their browser session and proxy yet. */
const running = new Set<Promise<unknown>>();
/** Resolves once every browser check running now has closed its session and proxy, however it ended. */
export const browserChecksClosed = async (): Promise<void> => void (await Promise.allSettled([...running]));

function look(t: ParsedTarget, opts: RenderOptions, way: Way): Promise<LayerResult<RenderData>> {
  const check = lookNow(t, opts, way);
  running.add(check);
  const done = () => void running.delete(check);
  check.then(done, done);
  return check;
}

async function lookNow(t: ParsedTarget, opts: RenderOptions, way: Way): Promise<LayerResult<RenderData>> {
  const start = Date.now();
  if (!renderEnabled()) return { layer: "render", status: "skipped", ms: 0, signals: [], note: "unavailable" };
  if (opts.signal?.aborted) return { layer: "render", status: "error", ms: 0, signals: [], note: "aborted" };

  // With the navigation question, the proxy reaches only hosts that the request checks below released, so new windows,
  // frames and prefetches cannot pass by the question.
  const released = new Set<string>();
  const hostOf = (u: string) => {
    try {
      return new URL(u).hostname.toLowerCase().replace(/\.$/, "");
    } catch {
      return "";
    }
  };
  const proxyGated = Boolean(opts.allowNavigation || opts.noNewWindows);
  const proxy = await startEgressProxy({
    ...(proxyGated ? { allowHost: (h: string) => released.has(h) } : {}),
    // The byte budget is counted at the proxy, over everything the page loads (frames included).
    ...(opts.maxBytes ? { maxBytes: opts.maxBytes } : {}),
  });
  let lease: Lease | null = null;
  let stage = "launch";
  let onScreen = false;
  // Released once, by an abort or at the end; whoever asks again waits for that same release.
  let closing: Promise<void> | undefined;
  const release = (): Promise<void> => {
    const held = lease;
    lease = null;
    if (held) closing = held.release();
    return closing ?? Promise.resolve();
  };
  const onAbort = () => void release();
  opts.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    opts.signal?.throwIfAborted(); // aborted while the proxy was starting
    lease = await acquireBrowser(proxy.url);
    opts.signal?.throwIfAborted(); // aborted while the browser was starting
    stage = "context";
    const page = await unlessAborted(lease.newPage(), opts.signal);
    stage = "page";
    await page.setUserAgent({ userAgent: configuredUserAgent() ?? BROWSER_UA });
    await page.setViewport({ width: 1280, height: 800 });
    await page.setExtraHTTPHeaders({ "accept-language": "en-US,en;q=0.9,de;q=0.8" });
    const cdp = await page.createCDPSession();
    await cdp.send("Page.setDownloadBehavior", { behavior: "deny" }).catch(() => {});
    const first = opts.plainFrom ? await firstDocument(cdp, (status) => void (way.status = status)) : null;
    if (opts.bypassServiceWorker) await page.setBypassServiceWorker(true);
    let truncated = false;

    let requests = 0;
    let navigations = 0;
    let navigationRefused = false;
    let lastNavigation = t.href;
    await page.setRequestInterception(true);
    page.on("request", (r) => {
      requests++;
      let ok = /^(https?|data|blob):/i.test(r.url()) && r.resourceType() !== "media" && requests <= MAX_REQUESTS;
      if (ok && opts.maxBytes && proxy.bytes() > opts.maxBytes) {
        ok = false;
        truncated = true;
      }
      if (ok && opts.blockHost) {
        try {
          const u = new URL(r.url());
          if (/^https?:$/.test(u.protocol) && opts.blockHost(u.hostname.toLowerCase().replace(/\.$/, ""), r.isNavigationRequest())) ok = false;
        } catch {
          ok = false;
        }
      }
      // Gated (see the proxy above): no prefetch of pages the visitor did not open. Chromium reports <link rel=prefetch>
      // as "other" (like the favicon), so such requests go only to a host already released.
      if (ok && proxyGated && ["prefetch", "other"].includes(r.resourceType()) && !released.has(hostOf(r.url()))) ok = false;
      // Every request that is let through releases its host at the proxy; nothing else reaches the network.
      const pass = () => {
        if (proxyGated) released.add(hostOf(r.url()));
        return r.continue();
      };
      const mainNavigation = r.isNavigationRequest() && r.frame() === page.mainFrame();
      if (mainNavigation) {
        way.on = r;
        way.last = r.url();
      }
      // With the navigation question, every later navigation of the main window and every navigation of a frame is
      // asked first; anything but true refuses it.
      const asked = Boolean(opts.allowNavigation) && r.isNavigationRequest() && (!mainNavigation || navigations++ > 0);
      if (ok && asked) {
        const next = r.url();
        const from = lastNavigation;
        const ask = Promise.resolve().then(() => opts.allowNavigation!(next, from, mainNavigation)).then((v) => v === true, () => false);
        void within(opts.navigationCheckMs ?? 10_000, ask, false).then((allowed) => {
          if (allowed && mainNavigation) lastNavigation = next;
          if (!allowed && mainNavigation) navigationRefused = true;
          return allowed ? pass() : r.abort("blockedbyclient");
        }).catch(() => {});
        return;
      }
      (ok ? pass() : r.abort()).catch(() => {});
    });
    // The main document as it last arrived: after a timeout of goto, its status and type still tell
    // whether the page that is on screen came with a 2xx HTML answer.
    const main: { doc: { status: number; type: string } | null; headers: Record<string, string>; html: Promise<string | null> | null } = {
      doc: null, headers: {}, html: null,
    };
    page.on("response", (r) => {
      if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) {
        way.status = r.status();
        main.doc = { status: r.status(), type: r.headers()["content-type"] ?? "" };
        main.headers = r.headers();
        // The server's HTML of the last main document (not of a redirect), for the plain feature set; memory only.
        if (opts.keepServerHtml && (r.status() < 300 || r.status() >= 400)) main.html = r.text().then((x) => x.slice(0, MAX_HTML), () => null);
      }
    });
    // It ends with its page on screen, with a failure, or without a page (a download, 204). A page may change its own
    // address meanwhile, which is a "framenavigated" as well; the page under way has not answered then.
    const arrived = (r: HTTPRequest) => {
      if (r === way.on) way.on = null;
    };
    page.on("requestfailed", arrived);
    page.on("requestfinished", arrived);
    page.on("framenavigated", (f) => {
      if (f === page.mainFrame() && way.on?.response()) way.on = null;
    });
    page.on("dialog", (d) => d.dismiss().catch(() => {}));
    page.on("popup", (p) => p?.close().catch(() => {}));

    // Heavy legitimate sites may never fire "load" in time, so the budget is split: the
    // document first, then a short, bounded wait for scripts to settle.
    // One shared budget for loading. Bot-protected or slow sites may never finish, so whatever
    // is on screen when the budget runs out gets inspected.
    const deadline = Date.now() + 13_000;
    const left = (cap: number) => Math.max(0, Math.min(cap, deadline - Date.now()));
    const nav = await page.goto(t.href, { waitUntil: "domcontentloaded", timeout: 9000 }).catch(() => null);
    await page.waitForFunction(() => document.readyState === "complete", { timeout: left(3000) }).catch(() => {});
    await page.waitForNetworkIdle({ idleTime: 500, timeout: left(1500) }).catch(() => {});
    // Kits put a fake "verifying your browser" screen in front of the login. Wait it out once.
    const gated = await within(1000, page.evaluate(() => document.body?.innerText.slice(0, 2000) ?? "").then((x) => GATE_RE.test(x)), false).catch(() => false);
    if (gated && opts.waitOutGate !== false && left(9999) > 3000) {
      await sleep(left(5500) - 1000);
      await page.waitForNetworkIdle({ idleTime: 500, timeout: left(1500) }).catch(() => {});
    }

    // Still on the way, to the first page or from one that sends the visitor on: wait for the page that comes, within
    // the same budget.
    if (way.on && left(9999) > 0) {
      const until = Date.now() + left(5000);
      while (way.on && Date.now() < until) await sleep(100);
      if (!way.on) {
        await page.waitForFunction(() => document.readyState === "complete", { timeout: Math.max(left(3000), 500) }).catch(() => {});
        await page.waitForNetworkIdle({ idleTime: 500, timeout: Math.max(left(1500), 500) }).catch(() => {});
      }
    }

    if (opts.plainFrom) way.fetched = await opts.plainFrom(first?.() ?? null);
    const { fetched } = way;

    let finalUrl = page.url();
    // A refused navigation leaves the browser's error page: the layer ends with its own note, so a caller can tell.
    if (navigationRefused && !/^https?:/i.test(finalUrl)) return { layer: "render", status: "error", ms: Date.now() - start, signals: [], note: "navigation_refused" };
    // Also when the page on screen is one the visitor is just leaving for another that does not come.
    if (way.on || !/^https?:/i.test(finalUrl)) return { layer: "render", status: "error", ms: Date.now() - start, signals: [], note: NOT_LOADED, ...unseen(t, fetched?.data?.finalUrl, way.last) };

    // From here on the page is on screen: a failure means the visible page was not read.
    onScreen = true;
    // A page may be on its way to the next one just now, so a first failure is tried again. A page that does not answer
    // twice was not read; empty text instead would pass for an empty page.
    const read = () => within<string | null>(2000, page.content().catch(() => null), null);
    let source = await read();
    const reread = source === null;
    if (source === null) {
      await sleep(500);
      source = await read();
      finalUrl = page.url();
    }
    if (source === null || !/^https?:/i.test(finalUrl)) throw new Error("page content not available");
    const html = source.slice(0, MAX_HTML);
    let passwordFields = 0;
    let silentFrames = 0;
    // Empty frames can hold an evaluation for 30 s, so only loaded frames count, all asked at once within one budget.
    const frames = page.frames().filter((f) => !f.detached && /^https?:/i.test(f.url()) && (f === page.mainFrame() || !opts.countFrame || opts.countFrame(hostOf(f.url())))).slice(0, 10);
    const inFrame = (els: Element[]) => els.filter((e) => (e as HTMLElement).offsetParent !== null).length;
    for (const found of await Promise.all(frames.map((f) => within<number | null>(FRAMES_MS, f.$$eval('input[type="password"]', inFrame).catch(() => 0), null)))) {
      if (found === null) silentFrames++;
      else passwordFields += found;
    }
    const shot = opts.screenshot === false
      ? null
      : await within(2500, page.screenshot({ type: "jpeg", quality: 55, encoding: "base64", optimizeForSpeed: true, captureBeyondViewport: false }), null).catch(() => null);

    const finalDomain = reg(finalUrl) || t.registrable;
    const rendered: PageData = { ...emptyPageData(finalUrl, finalDomain) };
    const found = await inspectPage(html, finalUrl, t, rendered, opts.reading);
    // Content in the browser: visible text, or a visible element of at least 32 x 32 pixels on
    // screen. The browser wraps JSON or plain text in a page of its own; only an HTML document counts.
    const docType = nav?.headers()["content-type"] ?? main.doc?.type;
    rendered.content = isHtmlType(docType) && (await within(1500, page.evaluate(showsSomething), false).catch(() => false));
    const data: RenderData = {
      finalUrl,
      status: nav?.status() ?? main.doc?.status ?? null,
      finalDomain,
      title: rendered.title,
      screenshot: shot ? `data:image/jpeg;base64,${shot}` : null,
      passwordFields,
      frames: page.frames().length,
      requests,
      blockedRequests: proxy.blocked(),
      page: rendered,
    };
    if (reread) data.reread = true;
    if (silentFrames) data.silentFrames = silentFrames;
    if (opts.allowNavigation) data.navigationRefused = navigationRefused;
    if (opts.maxBytes) data.truncated = truncated || proxy.bytes() > opts.maxBytes;
    if (opts.reportDocument) {
      data.document = { contentType: main.doc?.type ?? "", challengeHeader: /^[ \t]*challenge\b/i.test(main.headers["cf-mitigated"] ?? "") };
    }
    if (opts.checkReservations) data.reserved = headersReserved(main.headers) || Boolean(rendered.metaReserved);
    if (opts.keepServerHtml) {
      const serverHtml = main.html ? await within(2000, main.html, null) : null;
      if (serverHtml === null) data.serverPageNote = "not_received";
      if (serverHtml) {
        const served: PageData = { ...emptyPageData(finalUrl, finalDomain), fetched: true, status: main.doc?.status ?? null };
        try {
          await inspectPage(serverHtml, finalUrl, t, served, opts.reading);
          if (opts.checkReservations && served.metaReserved) data.reserved = true;
          data.serverPage = served;
        } catch (e) {
          if (!(e instanceof PageNotEvaluable)) throw e;
          data.serverPageNote = e.note;
        }
      }
      if (opts.checkReservations && data.serverPageNote) data.reserved = true;
    }
    return { layer: "render", status: "ok", ms: Date.now() - start, signals: renderSignals(t, fetched, data, found), data };
  } catch (e) {
    // Aborted: nobody reads this result, and the closed browser is no failure worth a log line.
    if (opts.signal?.aborted) return { layer: "render", status: "error", ms: Date.now() - start, signals: [], note: "aborted" };
    // The browser showed a page that could not be read (withEvidence: never "safe" on the fetched page alone).
    if (e instanceof PageNotEvaluable) return { layer: "render", status: "error", ms: Date.now() - start, signals: [], note: e.note };
    // Server log only; the report just says the check was unavailable. Without a page on screen the fetched page still
    // counts; once it was there, what the visitor sees was not read, and the check is never "safe" (LAYER_FAILED).
    console.error(`render failed at ${stage}${onScreen ? ", page on screen" : ""}`, e);
    return { layer: "render", status: "error", ms: Date.now() - start, signals: [], note: onScreen ? LAYER_FAILED : "failed" };
  } finally {
    opts.signal?.removeEventListener("abort", onAbort);
    await release();
    await proxy.close();
  }
}

/**
 * Records the first main document of a page. Its text is taken before the browser reads it: a script that sends the visitor on
 * at once would otherwise leave nothing to take. The status is told at once, because the browser learns of the answer only after the text.
 */
async function firstDocument(cdp: CDPSession, answered: (status: number) => void): Promise<() => FirstDocument | null> {
  const mainFrame = (await cdp.send("Page.getFrameTree")).frameTree.frame.id;
  const hops: FirstDocument["hops"] = [];
  let doc: FirstDocument | null = null;
  cdp.on("Fetch.requestPaused", (e) => {
    void (async () => {
      const status = e.responseStatusCode;
      if (e.frameId !== mainFrame || doc || status === undefined) return;
      const headers: Record<string, string> = {};
      for (const { name, value } of e.responseHeaders ?? []) {
        const k = name.toLowerCase();
        headers[k] = k in headers ? `${headers[k]}, ${value}` : value;
      }
      answered(status);
      const location = headers["location"];
      const onward = status >= 300 && status < 400 && Boolean(location);
      hops.push({ url: e.request.url, status, ...(onward ? { location } : {}) });
      if (onward) return;
      doc = { url: e.request.url, status, headers, hops, body: null };
      const x = await cdp.send("Fetch.getResponseBody", { requestId: e.requestId });
      doc.body = Buffer.from(x.body, x.base64Encoded ? "base64" : "utf8").toString("utf8").slice(0, MAX_HTML);
    })().catch(() => {}).finally(() => cdp.send("Fetch.continueRequest", { requestId: e.requestId }).catch(() => {}));
  });
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*", resourceType: "Document", requestStage: "Response" }] });
  return () => doc;
}

/**
 * The domain of a page that did not load or was not read in time, when the website that was checked says nothing about it: neither the domain
 * of the link nor the one the fetch ended on, nor another official site of the same brand; or a host with pages of users.
 */
export function unseen(t: ParsedTarget, fetchedUrl: string | undefined, next: string): { unseenDomain?: string } {
  try {
    const to = parseTarget(next);
    const own = [t.registrable, fetchedUrl ? reg(fetchedUrl) : ""].filter(Boolean);
    const known = !isUserContentHost(to) && own.some((d) => d === to.registrable || sameOwner(d, to.registrable));
    return known || to.href === t.href ? {} : { unseenDomain: to.registrable };
  } catch {
    return { unseenDomain: "unknown" };
  }
}

/**
 * Runs in the page: whether it shows something. At least 20 characters of visible text; or a field
 * a visitor can fill in (input other than hidden, submit, button, reset and image; textarea; select),
 * the same list of fields as the plain fetch, that is visible and at least 8 x 8 pixels within the
 * window (the fetch, without styles, only skips fields hidden by markup); or an
 * image, canvas, SVG, video or frame that is visible and at least 32 x 32 pixels within the window.
 * A tracking pixel or a hidden link next to an empty <div id="root"> is not enough.
 *
 * Limits, on purpose: whether text is really readable (colour, size, clipping per text node) is
 * not measured, and an empty SVG, canvas or frame of that size counts. A page that wants to look
 * harmless can show visible harmless content anyway; this check is about pages that showed nothing.
 */
export function showsSomething(): boolean {
  const text = (document.body?.innerText ?? "").replace(/\s+/g, " ").trim();
  if (text.length >= 20) return true;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const shown = (el: Element, min: number) => {
    const visible = typeof el.checkVisibility === "function" ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : true;
    if (!visible) return false;
    const r = el.getBoundingClientRect();
    return r.width >= min && r.height >= min && r.right > 0 && r.bottom > 0 && r.left < w && r.top < h;
  };
  // The same list as FILLABLE_FIELDS in page.ts; written out because this runs inside the page.
  // At most 200 of each kind (MAX_FIELDS in page.ts): beyond that a page counts as not read.
  for (const el of Array.from(document.querySelectorAll('input:not([type="hidden" i]):not([type="submit" i]):not([type="button" i]):not([type="reset" i]):not([type="image" i]),textarea,select')).slice(0, 200)) if (shown(el, 8)) return true;
  for (const el of Array.from(document.querySelectorAll("img,canvas,svg,video,iframe")).slice(0, 200)) if (shown(el, 32)) return true;
  return false;
}

/** Only evidence the plain fetch did not already report counts again, so nothing is counted twice. */
export function renderSignals(t: ParsedTarget, fetched: LayerResult<PageData> | undefined, r: RenderData, found: Signal[]): Signal[] {
  const R = "render" as const;
  const before = fetched?.data?.fetched ? fetched.data : undefined;
  const known = new Set(before ? fetched!.signals.map((s) => s.id) : []);
  const out: Signal[] = found.filter((s) => !known.has(s.id)).map((s) => ({ ...s, layer: R }));

  // A login form that exists only after the scripts ran: typical for kits that hide from scanners.
  const staticLogin = before?.forms.some((f) => f.hasPassword) ?? false;
  const renderedLogin = r.passwordFields > 0 || r.page.forms.some((f) => f.hasPassword);
  if (before && renderedLogin && !staticLogin) out.push(signal(R, "js_built_login", 0.4));
  if (r.passwordFields > 0 && !out.some((s) => s.id === "password_field") && !known.has("password_field")) out.push(signal(R, "password_field", 0.8));

  // The scripts sent the visitor to another site than the plain fetch did.
  const fetchedDomain = before?.finalDomain ?? t.registrable;
  if (r.finalDomain && r.finalDomain !== fetchedDomain && r.finalDomain !== t.registrable) {
    try {
      const dest = parseTarget(r.finalUrl);
      // A brand's own page forwarding elsewhere (twitter.github.io to twitter.dev), or any page
      // forwarding to a well-known site (jquery.github.io to github.com), is not a cloaking trick.
      const rank = popularRankOfHost(dest);
      const harmless = isOfficialDomain(t.registrable) || (rank !== null && rank <= 100_000 && !isUserContentHost(dest)) || forwardsToOwnName(t, r.finalUrl);
      if (!harmless) out.push(signal(R, "js_redirect", 0.7, { domain: r.finalDomain }));
      for (const s of analyzeBrand(dest).signals) {
        const brand = typeof s.params?.brand === "string" ? s.params.brand : null;
        if (s.weight > 0 && !(brand && ownsBrand(t.registrable, brand))) out.push({ ...s, layer: R });
      }
    } catch {}
  }
  return out;
}
