// Parsing HTML from outside with a limit on how deeply it may nest.
import * as cheerio from "cheerio";
import { adapter } from "parse5-htmlparser2-tree-adapter";

/**
 * Most elements that may be open at once. Browsers themselves stop nesting at 512, and real pages stay far below. The
 * parser's work for a tag grows with the number of open elements, and code that walks a tree by recursion needs one
 * call per level.
 */
export const MAX_NESTING = 1000;

export class PageTooComplex extends Error {
  constructor() {
    super("page_too_complex");
  }
}

/**
 * cheerio.load for a document; throws PageTooComplex as soon as more than MAX_NESTING elements are open. `scripts`: read
 * it like a browser that runs scripts, which skips <noscript>; mail programs run none and show it.
 */
export function loadHtml(html: string, { scripts = true } = {}): cheerio.CheerioAPI {
  let open = 0;
  const treeAdapter = {
    ...adapter,
    onItemPush() {
      if (++open > MAX_NESTING) throw new PageTooComplex();
    },
    onItemPop() {
      open--;
    },
  };
  return cheerio.load(html, { treeAdapter, scriptingEnabled: scripts });
}
