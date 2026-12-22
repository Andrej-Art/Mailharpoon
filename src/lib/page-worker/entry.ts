// The worker that reads pages. It gets the HTML, the final address and the target, nothing else, and answers with the
// evidence and what the page showed. Built into one file without network code by scripts/build-page-worker.mjs.
import { parentPort } from "node:worker_threads";
import { emptyPageData, inspectHtml, reg } from "@/lib/analyzers/page-inspect";
import { PageTooComplex } from "@/lib/text/html";
import type { ParsedTarget } from "@/lib/analyzers/url";

export interface PageRequest {
  id: number;
  html: string;
  finalUrl: string;
  target: ParsedTarget;
}

parentPort!.on("message", ({ id, html, finalUrl, target }: PageRequest) => {
  try {
    const data = emptyPageData(finalUrl, reg(finalUrl) ?? target.registrable);
    const signals = inspectHtml(html, finalUrl, target, data);
    parentPort!.postMessage({ id, signals, data });
  } catch (e) {
    parentPort!.postMessage({ id, error: e instanceof PageTooComplex ? "too_complex" : "failed", name: e instanceof Error ? e.name : "unknown" });
  }
});
