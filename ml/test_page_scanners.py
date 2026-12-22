"""The linear scanners of page_features.py return the matches of the reference expressions; page features stay fast on
long input, and the page fixtures give exactly the values in src/lib/model/page-parity.json.
Twin of src/lib/__tests__/page-features-scan.test.ts (same pieces, same seed). Run: python3 ml/test_page_scanners.py"""

import json
import re
import time
import unittest
from pathlib import Path

import page_features as pf

PIECES = [
    "<", ">", "/", "<!--", "-->", "--", "<script", "<SCRIPT", "</script>", "</ScRiPt \n>", "</script", "<scripts", "<script_",
    "<style", "</style>", "</style\t>", "<svg", "</svg>", "<SVG>", "<head", "</HEAD>", "<header>", "<title>", "</title >",
    "<title", "<noscript>", "</noscript>", "<template", "</template>", '"', "'", "a", "b=", "=", " ", "\n", "\t", "x", "<a",
    "</a", "<1", "<-", "-", "script", "_", "é", "\u212a", "&", "@", "#e=", "?email=", "&u=", "&login=", "location.hash",
    "LOCATION.HASH", "atob", "\r", "\u2028",
]


def rng(seed):
    def r():
        nonlocal seed
        seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF
        return seed / 0x80000000
    return r


def inputs(n, seed):
    r = rng(seed)
    return ["".join(PIECES[int(r() * len(PIECES))] for _ in range(int(r() * 40))) for _ in range(n)]


def spans(s, rx):
    return [(m.start(), m.end()) for m in rx.finditer(s)]


class Scanners(unittest.TestCase):
    cases = inputs(4000, 7)

    def test_comments_and_any_tag(self):
        for s in self.cases:
            self.assertEqual(pf.comment_spans(s), spans(s, pf.RE_COMMENT), s)
            self.assertEqual(pf.any_tag_spans(s), spans(s, pf.RE_ANY_TAG), s)

    def test_blocks(self):
        for s in self.cases:
            self.assertEqual(pf.block_spans(s, ("script",)), [(m.start(), m.end(), m.group(1), m.group(2)) for m in pf.RE_SCRIPT.finditer(s)], s)
            self.assertEqual([b[:2] for b in pf.block_spans(s, ("style",))], spans(s, pf.RE_STYLE), s)
            self.assertEqual([b[:2] for b in pf.block_spans(s, ("noscript", "svg", "template", "head"))], spans(s, pf.RE_DROP), s)
            t = pf.RE_TITLE.search(s)
            title = pf.block_spans(s, ("title",), 1)
            self.assertEqual((title[0][0], title[0][3]) if title else None, (t.start(), t.group(1)) if t else None, s)

    def test_tags(self):
        for s in self.cases:
            self.assertEqual(pf.tags_of(s), [(m.group(1) == "/", m.group(2), m.group(3)) for m in pf.RE_TAG.finditer(s)], s)

    def test_base64_and_autofill(self):
        for s in self.cases:
            self.assertEqual(pf.autofill(s), bool(pf.TECH_AUTOFILL.search(s)), s)
        r = rng(11)
        for _ in range(40):
            s = "".join("Ab9+/=" * int(r() * 700) + (" " if r() < 0.5 else "-") for _ in range(4))
            m = pf.RE_B64.search(s)
            self.assertEqual(pf.b64_index(s), m.start() if m else -1)


class AntiAnalysis(unittest.TestCase):
    def test_same_matches_as_with_two_runs_of_spaces(self):
        ws = pf.WS
        old = re.compile("oncontextmenu" + ws + "*=" + ws + "*[\"']?" + ws + "*return" + ws + r"+false|event\.button" + ws + "*==" + ws + "*2|debugger;|keyCode"
                         + ws + "*==" + ws + "*123", pf.F)
        parts = ["oncontextmenu", "=", " ", "\t", '"', "'", "return", " false", "return false", "event.button==2", "keyCode", "== 123", "x"]
        r, found = rng(19), 0
        for _ in range(8000):
            s = "oncontextmenu" * (r() < 0.5) + "".join(parts[int(r() * len(parts))] for _ in range(int(r() * 8)))
            self.assertEqual(bool(pf.TECH_ANTI.search(s)), bool(old.search(s)), s)
            found += bool(old.search(s))
        self.assertGreater(found, 300)


class Fixtures(unittest.TestCase):
    def test_page_parity_values_unchanged(self):
        root = Path(__file__).resolve().parent
        rows = json.loads((root.parent / "src" / "lib" / "model" / "page-parity.json").read_text(encoding="utf-8"))
        for row in rows:
            html = (root / "page-fixtures" / row["file"]).read_text(encoding="utf-8")
            self.assertEqual(pf.page_features(html, row["url"]), row["features"], row["file"])


class LongInput(unittest.TestCase):
    def test_within_two_seconds_at_one_and_a_half_million_characters(self):
        n = 1_500_000

        def fill(unit):
            return (unit * (n // len(unit) + 1))[:n]

        pages = [fill("<script/src="), fill("<a "), fill('<a "'), fill("<!--"), fill("<style>"), fill("<svg>"), fill("<title>"),
                 fill("<"), "<script>" + fill("location.hash ") + "</script>", "<script>" + fill("#e=x ") + "</script>",
                 fill("A" * 2999 + " "), "<script>" + fill("oncontextmenu=" + " " * 2000) + "</script>",
                 '<a href="x' + " " * n + 'x">y</a>', '<a href="//a' + "." * n + 'b">y</a>']
        for html in pages:
            t = time.monotonic()
            pf.page_features(html, "https://example.com/")
            self.assertLess(time.monotonic() - t, 2.0, html[:20])


if __name__ == "__main__":
    unittest.main()
