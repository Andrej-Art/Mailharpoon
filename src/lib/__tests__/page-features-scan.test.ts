import { describe, expect, it } from "vitest";
import { pageFeatures, referenceExpressions as R, scanners } from "@/lib/analyzers/page-features";

// Inputs built from the pieces the expressions care about, with a fixed seed so a failure can be replayed.
const PIECES = [
  "<", ">", "/", "<!--", "-->", "--", "<script", "<SCRIPT", "</script>", "</ScRiPt \n>", "</script", "<scripts", "<script_",
  "<style", "</style>", "</style\t>", "<svg", "</svg>", "<SVG>", "<head", "</HEAD>", "<header>", "<title>", "</title >",
  "<title", "<noscript>", "</noscript>", "<template", "</template>", '"', "'", "a", "b=", "=", " ", "\n", "\t", "x", "<a",
  "</a", "<1", "<-", "-", "script", "_", "é", "\u212a", "&", "@", "#e=", "?email=", "&u=", "&login=", "location.hash",
  "LOCATION.HASH", "atob", "\r", "\u2028",
];
function rng(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; // the low 31 bits, as in Python
    return seed / 0x80000000;
  };
}
function inputs(n: number, seed: number): string[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => Array.from({ length: Math.floor(r() * 40) }, () => PIECES[Math.floor(r() * PIECES.length)]).join(""));
}
const spans = (s: string, re: RegExp) => [...s.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length }));

describe("page feature scanners return the matches of the expressions", () => {
  const cases = inputs(4000, 7);

  it("comments, any tag", () => {
    for (const s of cases) {
      expect(scanners.commentSpans(s), s).toEqual(spans(s, R.RE_COMMENT));
      expect(scanners.anyTagSpans(s), s).toEqual(spans(s, R.RE_ANY_TAG));
    }
  });

  it("script, style, dropped and title blocks", () => {
    for (const s of cases) {
      const script = scanners.blockSpans(s, ["script"]);
      expect(script.map((b) => [b.start, b.end, b.attrs, b.body]), s).toEqual(
        [...s.matchAll(R.RE_SCRIPT)].map((m) => [m.index, m.index + m[0].length, m[1], m[2]]),
      );
      expect(scanners.blockSpans(s, ["style"]).map((b) => ({ start: b.start, end: b.end })), s).toEqual(spans(s, R.RE_STYLE));
      expect(scanners.blockSpans(s, ["noscript", "svg", "template", "head"]).map((b) => ({ start: b.start, end: b.end })), s).toEqual(spans(s, R.RE_DROP));
      const t = R.RE_TITLE.exec(s);
      const title = scanners.blockSpans(s, ["title"], 1)[0];
      expect(title ? [title.start, title.body] : null, s).toEqual(t ? [t.index, t[1]] : null);
    }
  });

  it("tags with their attributes", () => {
    for (const s of cases) {
      expect(scanners.tags(s), s).toEqual([...s.matchAll(R.RE_TAG)].map((m) => [m[1] === "/", m[2], m[3]]));
    }
  });

  it("base64 runs and the autofill technique", () => {
    const r = rng(11);
    for (const s of cases) expect(scanners.autofill(s), s).toBe(R.TECH_AUTOFILL.test(s));
    for (let k = 0; k < 40; k++) {
      const runs = Array.from({ length: 4 }, () => "Ab9+/=".repeat(Math.floor(r() * 700)) + (r() < 0.5 ? " " : "-"));
      const s = runs.join("");
      const m = R.RE_B64.exec(s);
      expect(scanners.b64Index(s)).toBe(m ? m.index : -1);
    }
  });
});

describe("page features on long input", () => {
  it("stay within two seconds at 1.5 million characters", () => {
    const N = 1_500_000;
    const fill = (unit: string) => unit.repeat(Math.ceil(N / unit.length)).slice(0, N);
    const pages = [
      fill("<script/src="),
      fill("<a "),
      fill('<a "'),
      fill("<!--"),
      fill("<style>"),
      fill("<svg>"),
      fill("<title>"),
      fill("<"),
      `<script>${fill("location.hash ")}</script>`,
      `<script>${fill("#e=x ")}</script>`,
      fill(`${"A".repeat(2999)} `),
    ];
    for (const html of pages) {
      const t = Date.now();
      pageFeatures(html, "https://example.com/");
      expect(Date.now() - t, html.slice(0, 20)).toBeLessThan(2000);
    }
  });
});
