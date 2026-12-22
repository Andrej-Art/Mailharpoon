// Reads pages in worker threads with a hard time limit. A page is written by someone else: whatever makes its reading
// slow, large or fail must not hold up or end the scan, or other scans in the same process.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import type { PageData } from "@/lib/analyzers/page-inspect";
import { NOT_EVALUABLE, PAGE_TOO_COMPLEX, type Signal } from "@/lib/analyzers/types";
import type { ParsedTarget } from "@/lib/analyzers/url";
import { checkReply, type PageReply } from "./reply";

/** The page was there, but no statement about it is possible. Never a reason to call it safe (withEvidence). */
export class PageNotEvaluable extends Error {
  constructor(readonly note: typeof NOT_EVALUABLE | typeof PAGE_TOO_COMPLEX, reason: string) {
    super(`${note}: ${reason}`);
  }
}

export interface PoolOptions {
  file: string;
  /** Workers at the same time. */
  size: number;
  /** From the request to the answer, waiting for a free worker included. */
  timeoutMs: number;
  memoryMb: number;
  /** An unused worker ends after this time. */
  idleMs: number;
  env: Record<string, string>;
}

interface Job {
  id: number;
  request: { html: string; finalUrl: string; target: ParsedTarget };
  resolve: (r: PageReply) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}
interface Slot {
  worker: Worker;
  job: Job | null;
  idle: ReturnType<typeof setTimeout> | null;
  watch: ReturnType<typeof setInterval>;
  ending: boolean;
}

export class PagePool {
  private slots: Slot[] = [];
  private queue: Job[] = [];
  private nextId = 1;
  constructor(private readonly o: PoolOptions) {}

  /** Workers that have not ended yet. */
  get alive(): number {
    return this.slots.length;
  }

  read(html: string, finalUrl: string, target: ParsedTarget): Promise<PageReply> {
    return new Promise((resolve, reject) => {
      const job: Job = {
        id: this.nextId++, request: { html, finalUrl, target }, resolve, reject,
        timer: setTimeout(() => this.expire(job), this.o.timeoutMs),
      };
      this.queue.push(job);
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
    for (const j of this.queue.splice(0)) this.fail(j, new PageNotEvaluable(NOT_EVALUABLE, "closed"));
    await Promise.all([...this.slots].map((s) => this.end(s, "closed")));
  }

  private fail(job: Job, e: Error) {
    clearTimeout(job.timer);
    job.reject(e);
  }

  private expire(job: Job) {
    const at = this.queue.indexOf(job);
    if (at >= 0) {
      this.queue.splice(at, 1);
      return this.fail(job, new PageNotEvaluable(NOT_EVALUABLE, "no free worker in time"));
    }
    const slot = this.slots.find((s) => s.job === job);
    if (slot) void this.end(slot, "time limit");
  }

  /** Ends a worker, whatever it is doing. Its place is free only once it has really ended. */
  private async end(slot: Slot, reason: string): Promise<void> {
    if (slot.job) this.fail(slot.job, new PageNotEvaluable(NOT_EVALUABLE, reason));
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
    while (this.queue.length) {
      let slot = this.slots.find((s) => !s.job && !s.ending);
      if (!slot) {
        if (this.slots.length >= this.o.size) return;
        const started = this.start();
        if (!started) {
          for (const j of this.queue.splice(0)) this.fail(j, new PageNotEvaluable(NOT_EVALUABLE, "the worker does not start"));
          return;
        }
        slot = started;
      }
      const job = this.queue.shift()!;
      if (slot.idle) clearTimeout(slot.idle);
      slot.idle = null;
      slot.job = job;
      slot.worker.ref();
      slot.worker.postMessage({ id: job.id, ...job.request });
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
    const slot: Slot = { worker, job: null, idle: null, ending: false, watch: setInterval(() => void this.weigh(slot), 100) };
    slot.watch.unref();
    worker.on("message", (m: unknown) => this.answer(slot, m));
    worker.on("messageerror", () => void this.end(slot, "unreadable answer"));
    // Out of memory and any error of the worker itself end up here; "exit" follows.
    worker.on("error", (e: NodeJS.ErrnoException) => {
      console.error(`page worker ended: ${e.code ?? e.name}`);
      void this.end(slot, e.code ?? "crash");
    });
    worker.on("exit", () => {
      if (slot.job) this.fail(slot.job, new PageNotEvaluable(NOT_EVALUABLE, "the worker ended"));
      slot.job = null;
      this.gone(slot);
    });
    this.slots.push(slot);
    return slot;
  }

  /**
   * A net under resourceLimits: --max-old-space-size in NODE_OPTIONS overrides those, and they do not count buffers.
   * The heap can be asked for while the worker is busy. The answer includes memory that is no longer used but not yet
   * collected, so the limit here is twice the one V8 keeps.
   */
  private async weigh(slot: Slot) {
    const ask = (slot.worker as { getHeapStatistics?: () => Promise<{ used_heap_size: number; external_memory: number }> }).getHeapStatistics;
    if (!slot.job || !ask) return;
    const h = await ask.call(slot.worker).catch(() => null);
    if (h && !slot.ending && h.used_heap_size + h.external_memory > 2 * this.o.memoryMb * 1024 * 1024) void this.end(slot, "too much memory");
  }

  private answer(slot: Slot, raw: unknown) {
    const job = slot.job;
    const m = raw as { id?: unknown; error?: unknown; name?: unknown; signals?: unknown; data?: unknown } | null;
    if (!job || !m || m.id !== job.id) return void this.end(slot, "unexpected answer");
    if (m.error !== undefined) {
      const name = typeof m.name === "string" && /^\w{1,40}$/.test(m.name) ? m.name : "unknown";
      this.done(slot);
      return this.fail(job, m.error === "too_complex" ? new PageNotEvaluable(PAGE_TOO_COMPLEX, "nested too deeply") : new Error(`reading the page failed: ${name}`));
    }
    const reply = checkReply(m);
    if (!reply) return void this.end(slot, "unexpected answer");
    clearTimeout(job.timer);
    this.done(slot);
    job.resolve(reply);
  }

  private done(slot: Slot) {
    slot.job = null;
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
const shared = () =>
  (pool ??= new PagePool({
    file: workerFile(), size: 2, timeoutMs: 3000, memoryMb: 256, idleMs: 30_000,
    env: Object.fromEntries(ENV.flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]!]]))),
  }));

/** To call when a page is about to be fetched. */
export const warmPageWorker = () => shared().warm();

/**
 * inspectHtml in a worker: fills `base` and returns the evidence. Throws PageNotEvaluable when the page cannot be read
 * within the limits; `base` is unchanged then. There is no second way in the main thread.
 */
export async function inspectPage(html: string, finalUrl: string, t: ParsedTarget, base: PageData): Promise<Signal[]> {
  const { signals, data } = await shared().read(html, finalUrl, t);
  Object.assign(base, data);
  return signals;
}

/** Ends all workers (tests, and scripts before they exit). */
export async function closePageWorkers(): Promise<void> {
  const p = pool;
  pool = null;
  await p?.close();
}
