// The worker that reads pages. It gets the HTML, the final address and the target, nothing else, and answers with the
// evidence and what the page showed. Built into one file without network code by scripts/build-page-worker.mjs.
import { parentPort } from "node:worker_threads";
import { emptyPageData, inspectHtml, reg } from "@/lib/analyzers/page-inspect";
import { PageTooComplex } from "@/lib/text/html";
import { parseTarget, type ParsedTarget } from "@/lib/analyzers/url";

export interface PageRequest {
  id: number;
  html: string;
  finalUrl: string;
  target: ParsedTarget;
}

// The lists are read and the code is compiled before the first page.
const first = parseTarget("https://mailharpoon.example/");
inspectHtml('<a href="https://a.example/">a</a><form><input></form>', first.href, first, emptyPageData(first.href, first.registrable));
parentPort!.postMessage("ready");

parentPort!.on("message", ({ id, html, finalUrl, target }: PageRequest) => {
  try {
    const data = emptyPageData(finalUrl, reg(finalUrl) ?? target.registrable);
    const signals = inspectHtml(html, finalUrl, target, data);
    parentPort!.postMessage({ id, signals, data });
  } catch (e) {
    parentPort!.postMessage({ id, error: e instanceof PageTooComplex ? "too_complex" : "failed", name: e instanceof Error ? e.name : "unknown" });
  }
});
