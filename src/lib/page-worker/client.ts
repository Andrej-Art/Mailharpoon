// Reads pages in worker threads with a hard time limit. A page is written by someone else: whatever makes its reading
// slow, large or fail must not hold up or end the scan, or other scans in the same process.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import type { PageData } from "@/lib/analyzers/page-inspect";
import { NOT_EVALUABLE, PAGE_BUSY, PAGE_TOO_COMPLEX, type Signal } from "@/lib/analyzers/types";
import type { ParsedTarget } from "@/lib/analyzers/url";
import { checkReply, type PageReply } from "./reply";

/**
 * The page was there, but no statement about it is possible. Never a reason to call it safe (withEvidence).
 * PAGE_BUSY: its reading never began, or could not get its full time. The other two are about the page itself.
 */
export class PageNotEvaluable extends Error {
  constructor(readonly note: typeof NOT_EVALUABLE | typeof PAGE_BUSY | typeof PAGE_TOO_COMPLEX, reason: string) {
    super(`${note}: ${reason}`);
  }
}

export interface PoolOptions {
  file: string;
  /** Workers at the same time. */
  size: number;
  /** For reading one page, from the moment a started worker has it. */
  timeoutMs: number;
  /** For waiting until then: for a free worker, and for its start. */
  waitMs: number;
  /** Pages of one origin that may wait at the same time. */
  maxWaiting: number;
  memoryMb: number;
  /** A worker that holds more than this after a page is replaced before the next one. */
  replaceMb: number;
  /** An unused worker ends after this time. */
  idleMs: number;
  env: Record<string, string>;
}

export interface ReadOptions {
  /** Who asked (the rate limiter's key), kept in memory only while the page waits or is read. Scripts have none. */
  caller?: string;
  /** Date.now() at which the answer is needed. */
  by?: number;
}

interface Job {
  id: number;
  from: string;
  by: number;
  request: { html: string; finalUrl: string; target: ParsedTarget };
  resolve: (r: PageReply) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}
interface Slot {
  worker: Worker;
  /** The worker has started: from its first message on. */
  ready: boolean;
  /** Its memory is being looked at after a page. */
  checking: boolean;
  job: Job | null;
  idle: ReturnType<typeof setTimeout> | null;
  watch: ReturnType<typeof setInterval>;
  ending: boolean;
}

export class PagePool {
  private slots: Slot[] = [];
  /** Waiting pages by origin, in the order in which the origins get their turn. */
  private queue = new Map<string, Job[]>();
  private nextId = 1;
  constructor(private readonly o: PoolOptions) {}

  /** Workers that have not ended yet. */
  get alive(): number {
    return this.slots.length;
  }

  read(html: string, finalUrl: string, target: ParsedTarget, { caller = "", by = Infinity }: ReadOptions = {}): Promise<PageReply> {
    return new Promise((resolve, reject) => {
      const waiting = this.queue.get(caller) ?? [];
      if (caller && waiting.length >= this.o.maxWaiting) return reject(new PageNotEvaluable(PAGE_BUSY, "too many pages waiting"));
      const job: Job = {
        id: this.nextId++, from: caller, by, request: { html, finalUrl, target }, resolve, reject,
        timer: setTimeout(() => this.waited(job), Math.max(0, Math.min(this.o.waitMs, by - Date.now()))),
      };
      this.queue.set(caller, [...waiting, job]);
      this.next();
    });
  }

  /** Starts a worker ahead of the first page, so its start does not count against the time of that page. */
  warm(): void {
    if (this.slots.length) return;
    const slot = this.start();
    if (slot) this.rest(slot);
  }

  async close(): Promise<void> {
    this.drop("closed");
    await Promise.all([...this.slots].map((s) => this.end(s, "closed")));
  }

  private fail(job: Job, e: Error) {
    clearTimeout(job.timer);
    job.reject(e);
  }

  /** Gives up all waiting pages. */
  private drop(reason: string) {
    const all = [...this.queue.values()].flat();
    this.queue.clear();
    for (const j of all) this.fail(j, new PageNotEvaluable(PAGE_BUSY, reason));
  }

  private waited(job: Job) {
    const slot = this.slots.find((s) => s.job === job);
    if (slot) return void this.end(slot, "not started in time");
    this.keep(job.from, (this.queue.get(job.from) ?? []).filter((j) => j !== job));
    this.fail(job, new PageNotEvaluable(PAGE_BUSY, "no free worker in time"));
  }

  private keep(from: string, jobs: Job[]) {
    if (jobs.length) this.queue.set(from, jobs);
    else this.queue.delete(from);
  }

  /** The next page: of an origin that has the fewest pages being read, and among those of the one whose turn it is. */
  private take(): Job | undefined {
    const running = (from: string) => this.slots.filter((s) => s.job?.from === from).length;
    let turn: string | undefined;
    for (const from of this.queue.keys()) if (turn === undefined || running(from) < running(turn)) turn = from;
    if (turn === undefined) return undefined;
    const [job, ...rest] = this.queue.get(turn)!;
    // Deleted first, so that the origin goes to the end of the order.
    this.queue.delete(turn);
    this.keep(turn, rest);
    return job;
  }

  /**
   * Hands the page to a worker that has started: from now on the time for reading counts. Not before: a worker that
   * ends on its first page could otherwise do so before its message that it is ready has arrived here.
   */
  private begin(slot: Slot) {
    const job = slot.job;
    if (!job) return;
    clearTimeout(job.timer);
    slot.worker.postMessage({ id: job.id, ...job.request });
    const left = job.by - Date.now();
    // A page that had less than the full time says nothing about the page.
    job.timer = setTimeout(() => void this.end(slot, "time limit", left < this.o.timeoutMs ? PAGE_BUSY : NOT_EVALUABLE), Math.max(0, Math.min(this.o.timeoutMs, left)));
  }

  /** Ends a worker, whatever it is doing. Its place is free only once it has really ended. */
  private async end(slot: Slot, reason: string, note: typeof NOT_EVALUABLE | typeof PAGE_BUSY = slot.ready ? NOT_EVALUABLE : PAGE_BUSY): Promise<void> {
    if (slot.job) this.fail(slot.job, new PageNotEvaluable(note, reason));
    slot.job = null;
    slot.ending = true;
    if (slot.idle) clearTimeout(slot.idle);
    clearInterval(slot.watch);
    await slot.worker.terminate().catch(() => {});
    this.gone(slot);
  }

  private gone(slot: Slot) {
    const at = this.slots.indexOf(slot);
    if (at < 0) return;
    clearInterval(slot.watch);
    this.slots.splice(at, 1);
    this.next();
  }

  private next() {
    while (this.queue.size) {
      let slot = this.slots.find((s) => !s.job && !s.ending && !s.checking);
      if (!slot) {
        // A worker whose memory is being looked at is free in a moment (done), or gives its place to a new one.
        if (this.slots.length >= this.o.size || this.slots.some((s) => s.checking)) return;
        const started = this.start();
        if (!started) return this.drop("the worker does not start");
        slot = started;
      }
      const job = this.take()!;
      if (slot.idle) clearTimeout(slot.idle);
      slot.idle = null;
      slot.job = job;
      slot.worker.ref();
      if (slot.ready) this.begin(slot);
    }
  }

  private start(): Slot | null {
    let worker: Worker;
    try {
      worker = new Worker(this.o.file, {
        env: this.o.env, argv: [], execArgv: [],
        resourceLimits: { maxOldGenerationSizeMb: this.o.memoryMb, maxYoungGenerationSizeMb: 32 },
      });
    } catch (e) {
      console.error("page worker does not start", e);
      return null;
    }
    const slot: Slot = { worker, ready: false, checking: false, job: null, idle: null, ending: false, watch: setInterval(() => void this.weigh(slot), 100) };
    slot.watch.unref();
    worker.on("message", (m: unknown) => {
      if (slot.ready) return this.answer(slot, m);
      slot.ready = true;
      this.begin(slot);
    });
    worker.on("messageerror", () => void this.end(slot, "unreadable answer"));
    // Out of memory and any error of the worker itself end up here; "exit" follows.
    worker.on("error", (e: NodeJS.ErrnoException) => {
      console.error(`page worker ended: ${e.code ?? e.name}`);
      void this.end(slot, e.code ?? "crash");
    });
    worker.on("exit", () => {
      if (slot.job) this.fail(slot.job, new PageNotEvaluable(slot.ready ? NOT_EVALUABLE : PAGE_BUSY, "the worker ended"));
      slot.job = null;
      this.gone(slot);
    });
    this.slots.push(slot);
    return slot;
  }

  /**
   * A net under resourceLimits: --max-old-space-size in NODE_OPTIONS overrides those, and they do not count buffers.
   * The answer includes memory that is no longer used but not yet collected, so the limit here is twice the one V8
   * keeps, and a worker does not carry more than replaceMb from one page to the next.
   */
  private async weigh(slot: Slot) {
    const job = slot.job;
    if (job && (await this.held(slot)) > 2 * this.o.memoryMb && slot.job === job) void this.end(slot, "too much memory");
  }

  /** The memory of a worker in MB, also while it is busy; 0 when this Node.js cannot tell. */
  private async held(slot: Slot): Promise<number> {
    const ask = (slot.worker as { getHeapStatistics?: () => Promise<{ used_heap_size: number; external_memory: number }> }).getHeapStatistics;
    const h = await ask?.call(slot.worker).catch(() => null);
    return h ? (h.used_heap_size + h.external_memory) / 1024 / 1024 : 0;
  }

  private answer(slot: Slot, raw: unknown) {
    const job = slot.job;
    const m = raw as { id?: unknown; error?: unknown; name?: unknown; signals?: unknown; data?: unknown } | null;
    if (!job || !m || m.id !== job.id) return void this.end(slot, "unexpected answer");
    if (m.error !== undefined) {
      const name = typeof m.name === "string" && /^\w{1,40}$/.test(m.name) ? m.name : "unknown";
      void this.done(slot);
      return this.fail(job, m.error === "too_complex" ? new PageNotEvaluable(PAGE_TOO_COMPLEX, "nested too deeply") : new Error(`reading the page failed: ${name}`));
    }
    const reply = checkReply(m);
    if (!reply) return void this.end(slot, "unexpected answer");
    clearTimeout(job.timer);
    void this.done(slot);
    job.resolve(reply);
  }

  private async done(slot: Slot) {
    slot.job = null;
    slot.checking = true;
    slot.worker.unref();
    // Without an answer the worker is replaced as well.
    const late = new Promise<number>((r) => setTimeout(() => r(Infinity), 500).unref());
    const held = await Promise.race([this.held(slot), late]);
    slot.checking = false;
    if (slot.ending) return;
    if (held > this.o.replaceMb) return this.end(slot, "replaced");
    this.rest(slot);
    this.next();
  }

  private rest(slot: Slot) {
    // A waiting worker does not keep the process running, and ends when it is not needed.
    slot.worker.unref();
    slot.idle = setTimeout(() => void this.end(slot, "idle"), this.o.idleMs);
    slot.idle.unref();
  }
}

/** Built by scripts/build-page-worker.mjs; next.config.ts puts it into the bundle of the API routes. */
export const WORKER_FILE = path.join("dist-worker", "page-worker.cjs");
function workerFile(): string {
  const here = path.join(process.cwd(), WORKER_FILE);
  if (existsSync(here)) return here;
  try {
    // A script started from another folder.
    return path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", WORKER_FILE);
  } catch {
    return here;
  }
}

// The only settings the worker needs: whether to keep or score the text of a page (page-text-model.ts).
const ENV = ["MH_KEEP_PAGE_TEXT", "MH_PAGE_TEXT_SCORE", "PAGE_TEXT_MIX"] as const;
let pool: PagePool | null = null;
/** maxWaiting: twice the links of a message (MAX_SCANNED_LINKS in scan-message.ts). */
export const LIMITS = { size: 2, timeoutMs: 3000, waitMs: 8000, maxWaiting: 6, memoryMb: 256, replaceMb: 160, idleMs: 30_000 };
const shared = () =>
  (pool ??= new PagePool({
    file: workerFile(), ...LIMITS,
    env: Object.fromEntries(ENV.flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]!]]))),
  }));

/** To call when a page is about to be fetched. */
export const warmPageWorker = () => shared().warm();

/**
 * inspectHtml in a worker: fills `base` and returns the evidence. Throws PageNotEvaluable when the page cannot be read
 * within the limits; `base` is unchanged then. There is no second way in the main thread.
 */
export async function inspectPage(html: string, finalUrl: string, t: ParsedTarget, base: PageData, opts?: ReadOptions): Promise<Signal[]> {
  const { signals, data } = await shared().read(html, finalUrl, t, opts);
  Object.assign(base, data);
  return signals;
}

/** Ends all workers (tests, and scripts before they exit). */
export async function closePageWorkers(): Promise<void> {
  const p = pool;
  pool = null;
  await p?.close();
}
