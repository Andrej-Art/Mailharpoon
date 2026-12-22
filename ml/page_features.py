"""Page-content features for the Mailharpoon page model.

Every function here has a 1:1 TypeScript twin in src/lib/analyzers/page-features.ts. The parity
test (src/lib/__tests__/page-parity.test.ts) checks both on the same pages, so keep them in sync.

Design notes:
- No HTML parser. Tags, attributes, scripts and visible text are read with a small set of regular
  expressions that behave the same in Python (re.ASCII) and JavaScript (no u flag): only ASCII
  classes, no \\s (Unicode in JavaScript), explicit [ \\t\\n\\r\\f] instead. Parsers in the two
  languages differ on broken markup; the regexes do not. Tags, blocks, comments and base64 runs are found by
  small linear scanners that return exactly the matches of those expressions (test_page_scanners.py).
- Lengths are counted in code points (Python len, the TypeScript twin skips low surrogates).
- Domains: the registrable domain with private PSL entries (tldextract here, tldts there).
- The model sees only the page and its final address, never the domain name's own features (the
  domain model judges those) and never the network layers.
"""

from __future__ import annotations

import bisect
import json
import math
import re
from pathlib import Path

import tldextract

DATA_DIR = Path(__file__).resolve().parent.parent / "src" / "lib" / "data"
BRANDS: dict[str, list[str]] = json.loads((DATA_DIR / "brands.json").read_text(encoding="utf-8"))

_extract = tldextract.TLDExtract(include_psl_private_domains=True, suffix_list_urls=())

F = re.I | re.A
WS = "[ \\t\\n\\r\\f]"

FEATURE_NAMES = [
    "html_len_log",
    "text_len_log",
    "text_html_ratio",
    "title_len",
    "title_empty",
    "forms",
    "inputs",
    "hidden_inputs",
    "password_inputs",
    "email_inputs",
    "card_inputs",
    "otp_inputs",
    "phone_inputs",
    "form_external",
    "form_php",
    "form_blank_action",
    "form_mailto",
    "submit_buttons",
    "links",
    "link_null_ratio",
    "link_external_ratio",
    "link_internal_ratio",
    "link_external_domains_log",
    "resources",
    "resource_external_ratio",
    "scripts_external",
    "scripts_inline",
    "script_code_log",
    "script_external_domains",
    "stylesheets",
    "images",
    "iframes",
    "hidden_iframes",
    "meta_tags",
    "meta_description",
    "og_tags",
    "canonical",
    "hreflang",
    "manifest",
    "json_ld",
    "nav_tags",
    "headings",
    "paragraphs",
    "favicon",
    "favicon_external",
    "meta_refresh",
    "meta_refresh_external",
    "copyright",
    "sld_in_title",
    "sld_in_text_log",
    "brand_in_title_foreign",
    "brands_in_text_foreign",
    "login_words",
    "urgency_words",
    "site_words",
    "tech_exfil",
    "tech_obfuscation",
    "tech_anti_analysis",
    "tech_anti_bot",
    "tech_email_autofill",
    "base64_blob",
    "js_redirect",
    "js_redirect_stub",
]

# --- regular expressions (mirrored literally in TypeScript) ---------------------------------------
# The tag, block, comment and base64 expressions and TECH_AUTOFILL are the reference for the linear scanners below,
# which page_features runs; they return the same matches.
RE_COMMENT = re.compile(r"<!--[\s\S]*?-->", F)
RE_SCRIPT = re.compile(r"<script\b([^>]*)>([\s\S]*?)</script" + WS + "*>", F)
RE_STYLE = re.compile(r"<style\b[^>]*>[\s\S]*?</style" + WS + "*>", F)
RE_DROP = re.compile(r"<(noscript|svg|template|head)\b[^>]*>[\s\S]*?</\1" + WS + "*>", F)
RE_TAG = re.compile(r"<(/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>\"']|\"[^\"]*\"|'[^']*')*)>", F)
RE_ANY_TAG = re.compile(r"<[^>]*>", F)
RE_ATTR = re.compile(r"([^ \t\n\r\f\"'>/=]+)(?:" + WS + "*=" + WS + "*(?:\"([^\"]*)\"|'([^']*)'|([^ \t\n\r\f>]+)))?", F)
RE_SPACES = re.compile(WS + "+", F)
RE_TITLE = re.compile(r"<title\b[^>]*>([\s\S]*?)</title" + WS + "*>", F)
RE_HOST = re.compile(r"^(?:https?:)?//([^/?#\\]+)", F)
RE_B64 = re.compile(r"[A-Za-z0-9+/=]{3000,}", F)

EMAIL_HINT = re.compile(r"email|e-mail|user|login|account|mail", F)
CARD_HINT = re.compile(r"cc-|card|cvv|cvc|kreditkarte|iban|expir|ccnum", F)
OTP_HINT = re.compile(r"otp|one-time|onetime|smscode|sms-code|verification|tan\b", F)
PHONE_HINT = re.compile(r"\btel\b|phone|mobile|handy|telefon", F)
HIDDEN_STYLE = re.compile(r"display:" + WS + "*none|visibility:" + WS + "*hidden", F)

LOGIN_WORDS = re.compile(
    r"sign in|signin|log in|login|log on|password|passwort|kennwort|anmelden|einloggen|verify|verification|"
    r"verifizier|bestätig|confirm your|your account|ihr konto|dein konto|unlock|entsperr", F)
URGENCY_WORDS = re.compile(
    r"suspend|gesperrt|locked|unusual activity|ungewöhnliche aktivität|update your|aktualisieren sie|"
    r"within 24|innerhalb von 24|immediately|sofort|expired|abgelaufen|limited|eingeschränkt|security alert|sicherheitswarnung", F)
SITE_WORDS = re.compile(
    r"impressum|privacy|datenschutz|cookie|terms of|agb|kontakt|contact|about us|über uns|careers|karriere|blog|newsletter|faq", F)

TECH_EXFIL = re.compile(r"api\.telegram\.org/bot|tg_bot_token|chat_id" + WS + r"*[:=]|discord(app)?\.com/api/webhooks", F)
TECH_OBF = re.compile(r"eval" + WS + r"*\(" + WS + r"*(atob|unescape|function" + WS + r"*\(p,a,c,k,e)|String\.fromCharCode\((" + WS + r"*\d+" + WS + r"*,){20}|_0x[a-f0-9]{4,}\[|document\.write" + WS + r"*\(" + WS + r"*(atob|unescape|decodeURIComponent)", F)
# "=", then an optional quote, then "return": one run of spaces either side of the quote (mirrored in TypeScript).
TECH_ANTI = re.compile(r"oncontextmenu" + WS + r"*=" + WS + r"*(?:[\"']" + WS + r"*)?return" + WS + r"+false|event\.button" + WS + r"*==" + WS + r"*2|debugger;|keyCode" + WS + r"*==" + WS + r"*123", F)
TECH_BOT = re.compile(r"navigator\.webdriver|headless|botd|ipinfo\.io|ip-api\.com|ipapi\.co|api\.ipify", F)
TECH_AUTOFILL = re.compile(r"[#?&](email|e|u|login)=[^&]*@|location\.hash.*atob", F)
JS_REDIRECT = re.compile(r"location\.(href|replace)|window\.location" + WS + "*=", F)


# --- linear scanners ------------------------------------------------------------------------------
# Each one returns exactly the matches of the regular expression named in its docstring (global scan, left to
# right, no overlap), but stops where the expression could no longer match anywhere further on. A plain regular
# expression searches to the end of the input again from every start that fails (a tag without its end, a comment
# without "-->"), which grows with the square of the input. Mirrored in src/lib/analyzers/page-features.ts; the
# expressions above stay the reference, and a test compares both on random input.

_B64 = frozenset("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/=")


def comment_spans(s: str) -> list[tuple[int, int]]:
    """RE_COMMENT."""
    out, pos = [], 0
    while True:
        i = s.find("<!--", pos)
        if i < 0:
            break
        j = s.find("-->", i + 4)
        if j < 0:
            break  # no later comment can end either
        out.append((i, j + 3))
        pos = j + 3
    return out


def block_spans(s: str, names: tuple[str, ...], limit: int | None = None) -> list[tuple[int, int, str, str]]:
    """<NAME\\b[^>]*>BODY</NAME WS*> for each name (RE_SCRIPT, RE_STYLE, RE_DROP, RE_TITLE): (start, end, attrs, body)."""
    out: list[tuple[int, int, str, str]] = []
    # A start that fails for a name has no ">" after it or no end tag after that; no later start of that name can match.
    alive = list(names)
    pos = 0
    start = re.compile(r"<(" + "|".join(alive) + r")\b", F)
    while alive and (limit is None or len(out) < limit):
        m = start.search(s, pos)
        if not m:
            break
        i, name = m.start(), m.group(1).lower()
        pos = i + 1
        gt = s.find(">", m.end())
        close = re.compile(r"</" + name + WS + "*>", F).search(s, gt + 1) if gt >= 0 else None
        if close is None:
            alive.remove(name)
            if alive:
                start = re.compile(r"<(" + "|".join(alive) + r")\b", F)
            continue
        out.append((i, close.end(), s[m.end():gt], s[gt + 1:close.start()]))
        pos = close.end()
    return out


def any_tag_spans(s: str) -> list[tuple[int, int]]:
    """RE_ANY_TAG."""
    out, pos = [], 0
    while True:
        i = s.find("<", pos)
        if i < 0:
            break
        j = s.find(">", i + 1)
        if j < 0:
            break  # no later "<" has a ">" after it either
        out.append((i, j + 1))
        pos = j + 1
    return out


_TAG_START = re.compile(r"<(/?)([a-zA-Z][a-zA-Z0-9-]*)", F)
_TAG_STOP = re.compile(r"[>\"']")


def tags_of(s: str) -> list[tuple[bool, str, str]]:
    """RE_TAG: (closing, name, attributes) of each tag."""
    out: list[tuple[bool, str, str]] = []
    # The attribute part runs from stop to stop (">" or a quote); ends[q] is where it ends when it reaches the stop at q
    # outside a quote (the index after its ">"), -1 if it never does. The same whatever tag it belongs to, so each stop
    # is walked once.
    stops = [m.start() for m in _TAG_STOP.finditer(s)]
    ends: dict[int, int] = {}

    def walk(p: int) -> int:
        path = []
        while True:
            k = bisect.bisect_left(stops, p)
            if k == len(stops):
                r = -1
                break
            q = stops[k]
            if q in ends:
                r = ends[q]
                break
            path.append(q)
            if s[q] == ">":
                r = q + 1
                break
            qq = s.find(s[q], q + 1)
            if qq < 0:
                r = -1
                break
            p = qq + 1
        for x in path:
            ends[x] = r
        return r

    pos = 0
    while True:
        m = _TAG_START.search(s, pos)
        if not m:
            break
        end = walk(m.end())
        if end < 0:
            pos = m.start() + 1
            continue
        out.append((m.group(1) == "/", m.group(2), s[m.end():end - 1]))
        pos = end
    return out


def blank(s: str, spans) -> str:
    """Replaces each span (start, end, ...) with one space."""
    parts, pos = [], 0
    for m in spans:
        parts.append(s[pos:m[0]])
        parts.append(" ")
        pos = m[1]
    parts.append(s[pos:])
    return "".join(parts)


def b64_index(s: str) -> int:
    """RE_B64: the index of the first run of at least 3000 base64 characters, or -1."""
    run = 0
    for i, c in enumerate(s):
        if c in _B64:
            run += 1
            if run >= 3000:
                return i - 2999
        else:
            run = 0
    return -1


_AUTOFILL_KEY = re.compile(r"[#?&](?:email|e|u|login)=", F)
_LOCATION_HASH = re.compile(r"location\.hash", F)
_ATOB = re.compile(r"atob", F)


def autofill(s: str) -> bool:
    """TECH_AUTOFILL.search(s): a key followed by "@" before the next "&", or "location.hash" and later "atob" on one
    line ("." stops at a newline)."""
    at = amp = -2
    for m in _AUTOFILL_KEY.finditer(s):
        j = m.end()
        if at != -1 and at < j:
            at = s.find("@", j)
        if at < 0:
            break  # no "@" further on
        if amp != -1 and amp < j:
            amp = s.find("&", j)
        if amp < 0 or at < amp:
            return True
    pos = 0
    while True:
        m = _LOCATION_HASH.search(s, pos)
        if not m:
            return False
        line_end = s.find("\n", m.end())
        if _ATOB.search(s, m.end(), line_end if line_end >= 0 else len(s)):
            return True
        if line_end < 0:
            return False
        pos = line_end + 1


def cp_len(s: str) -> int:
    return len(s)


def trim(s: str) -> str:
    """str.strip() and String.trim() disagree on some control and Unicode spaces; this one does not."""
    return s.strip(" \t\n\r\f")


def registrable(host: str) -> str:
    host = host.lower().strip(".")
    if "@" in host:
        host = host.rsplit("@", 1)[1]
    host = host.split(":", 1)[0]
    ext = _extract(host)
    return f"{ext.domain}.{ext.suffix}" if ext.domain and ext.suffix else host


def sld_of(host: str) -> str:
    ext = _extract(host.lower().strip("."))
    return ext.domain if ext.suffix else ""


def host_of(url: str) -> str | None:
    m = RE_HOST.match(trim(url))
    return m.group(1).lower() if m else None


def attrs_of(s: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for m in RE_ATTR.finditer(s):
        name = m.group(1).lower()
        if name not in out:
            v = m.group(2) if m.group(2) is not None else m.group(3) if m.group(3) is not None else m.group(4) if m.group(4) is not None else ""
            out[name] = v
    return out


def brands_in(text: str) -> list[str]:
    lower = text.lower()
    tokens = set(t for t in re.split(r"[^a-z0-9]+", lower) if t)
    hits = []
    for brand in BRANDS:
        compact = brand.replace("-", "")
        if brand in tokens or compact in tokens or (len(compact) >= 6 and compact in lower):
            hits.append(brand)
    return hits


def log1p(x: float) -> float:
    return round(math.log1p(x), 6)


def ratio(a: int, b: int) -> float:
    return round(a / b, 6) if b else -1.0


def page_features(html: str, final_url: str) -> list[float]:
    page_host = host_of(final_url) or ""
    page_dom = registrable(page_host) if page_host else ""
    sld = sld_of(page_host) if page_host else ""

    def external(href: str) -> int:
        """1 other site, 0 same site or relative, -1 not a link (empty, #, javascript:)."""
        h = trim(href)
        if not h or h.startswith("#") or re.match(r"javascript:", h, F):
            return -1
        host = host_of(h)
        if host is None:
            return 0
        return 0 if registrable(host) == page_dom else 1

    no_comments = blank(html, comment_spans(html))
    script_blocks = block_spans(no_comments, ("script",))
    scripts = [(attrs_of(b[2]), b[3]) for b in script_blocks]
    code = "\n".join(c for a, c in scripts if "src" not in a)
    no_scripts = blank(no_comments, script_blocks)
    markup = blank(no_scripts, block_spans(no_scripts, ("style",)))
    tm = block_spans(markup, ("title",), 1)
    title = trim(RE_SPACES.sub(" ", tm[0][3])) if tm else ""
    no_drop = blank(markup, block_spans(markup, ("noscript", "svg", "template", "head")))
    text = trim(RE_SPACES.sub(" ", blank(no_drop, any_tag_spans(no_drop))))
    text_l = text.lower()

    tags = [(closing, name.lower(), raw) for closing, name, raw in tags_of(markup)]

    forms = inputs = hidden_inputs = password = email = card = otp = phone = 0
    form_ext = form_php = form_blank = form_mailto = submits = 0
    links = link_null = link_ext = link_int = 0
    ext_domains: set[str] = set()
    resources = res_ext = stylesheets = images = iframes = hidden_iframes = 0
    meta = meta_desc = og = canonical = hreflang = manifest = nav = headings = paragraphs = 0
    favicon = favicon_ext = refresh = refresh_ext = 0
    for closing, name, raw in tags:
        if closing:
            continue
        a = attrs_of(raw) if raw else {}
        if name == "form":
            forms += 1
            action = trim(a.get("action", ""))
            if re.match(r"mailto:", action, F):
                form_mailto += 1
            elif not action or action.startswith("#") or re.match(r"javascript:", action, F):
                form_blank += 1
            elif external(action) == 1:
                form_ext += 1
            if re.search(r"\.php\b", action, F):
                form_php += 1
        elif name == "input":
            typ = trim(a.get("type", "text")).lower()
            if typ == "hidden":
                hidden_inputs += 1
                continue
            if typ in ("submit", "image"):
                submits += 1
                continue
            if typ in ("checkbox", "radio", "button", "reset", "file", "range", "color"):
                continue
            inputs += 1
            hint = " ".join(a.get(k, "") for k in ("name", "id", "autocomplete", "placeholder", "aria-label"))
            if typ == "password":
                password += 1
            elif typ == "email" or EMAIL_HINT.search(hint):
                email += 1
            if CARD_HINT.search(hint):
                card += 1
            if OTP_HINT.search(hint):
                otp += 1
            if typ == "tel" or PHONE_HINT.search(hint):
                phone += 1
        elif name == "button":
            if trim(a.get("type", "submit")).lower() == "submit":
                submits += 1
        elif name == "a":
            if "href" not in a:
                continue
            links += 1
            e = external(a["href"])
            if e == -1:
                link_null += 1
            elif e == 1:
                link_ext += 1
                ext_domains.add(registrable(host_of(trim(a["href"])) or ""))
            else:
                link_int += 1
        elif name in ("img", "link"):
            src = a.get("src" if name == "img" else "href")
            if name == "img":
                images += 1
            rel = a.get("rel", "").lower()
            if name == "link":
                if "stylesheet" in rel:
                    stylesheets += 1
                if rel == "canonical":
                    canonical = 1
                if "hreflang" in a:
                    hreflang = 1
                if "manifest" in rel:
                    manifest = 1
                if "icon" in rel and src:
                    favicon = 1
                    if external(src) == 1:
                        favicon_ext = 1
            if src:
                resources += 1
                if external(src) == 1:
                    res_ext += 1
        elif name == "iframe":
            iframes += 1
            size = f"{a.get('width', '')}x{a.get('height', '')}"
            if HIDDEN_STYLE.search(a.get("style", "")) or size in ("0x0", "1x1", "0x1", "1x0"):
                hidden_iframes += 1
        elif name == "meta":
            meta += 1
            nm = a.get("name", "").lower()
            prop = a.get("property", "").lower()
            if nm == "description" and trim(a.get("content", "")):
                meta_desc = 1
            if prop.startswith("og:"):
                og += 1
            if a.get("http-equiv", "").lower() == "refresh":
                refresh = 1
                m = re.search(r"url" + WS + "*=" + WS + "*['\"]?([^'\"]+)", a.get("content", ""), F)
                if m and external(m.group(1)) == 1:
                    refresh_ext = 1
        elif name == "nav":
            nav += 1
        elif name in ("h1", "h2", "h3"):
            headings += 1
        elif name == "p":
            paragraphs += 1

    scripts_ext = 0
    script_domains: set[str] = set()
    json_ld = 0
    for a, _ in scripts:
        if "src" in a:
            resources += 1
            scripts_ext += 1 if external(a["src"]) == 1 else 0
            h = host_of(trim(a["src"]))
            if h and registrable(h) != page_dom:
                script_domains.add(registrable(h))
            if external(a["src"]) == 1:
                res_ext += 1
        if a.get("type", "").lower() == "application/ld+json":
            json_ld = 1
    scripts_inline = sum(1 for a, _ in scripts if "src" not in a and a.get("type", "").lower() != "application/ld+json")

    title_l = title.lower()
    sld_in_title = 1 if len(sld) >= 3 and (sld in title_l or sld.replace("-", "") in title_l.replace(" ", "")) else 0
    sld_in_text = text_l.count(sld) if len(sld) >= 3 else 0
    owned = lambda b: page_dom in BRANDS.get(b, [])
    title_brands = [b for b in brands_in(title) if not owned(b)]
    text_brands = [b for b in brands_in(text[:4000]) if not owned(b)]

    b64 = b64_index(html)
    b64_blob = 1 if b64 >= 0 and not re.search(r"data:image|data:font|woff", html[max(0, b64 - 40):b64], F) else 0
    js_redirect = 1 if JS_REDIRECT.search(code) else 0

    html_len = cp_len(html)
    text_len = cp_len(text)
    f = [
        log1p(html_len),
        log1p(text_len),
        ratio(text_len, html_len),
        min(cp_len(title), 200),
        1 if not title else 0,
        forms,
        inputs,
        hidden_inputs,
        password,
        email,
        card,
        otp,
        phone,
        form_ext,
        form_php,
        form_blank,
        form_mailto,
        submits,
        links,
        ratio(link_null, links),
        ratio(link_ext, links),
        ratio(link_int, links),
        log1p(len(ext_domains)),
        resources,
        ratio(res_ext, resources),
        scripts_ext,
        scripts_inline,
        log1p(cp_len(code)),
        len(script_domains),
        stylesheets,
        images,
        iframes,
        hidden_iframes,
        meta,
        meta_desc,
        og,
        canonical,
        hreflang,
        manifest,
        json_ld,
        nav,
        headings,
        paragraphs,
        favicon,
        favicon_ext,
        refresh,
        refresh_ext,
        1 if ("©" in text or "&copy;" in text_l or "copyright" in text_l) else 0,
        sld_in_title,
        log1p(sld_in_text),
        1 if title_brands else 0,
        len(text_brands),
        len(LOGIN_WORDS.findall(text_l)),
        len(URGENCY_WORDS.findall(text_l)),
        len(SITE_WORDS.findall(text_l)),
        1 if TECH_EXFIL.search(code) else 0,
        1 if TECH_OBF.search(code) else 0,
        1 if (TECH_ANTI.search(code) or TECH_ANTI.search(markup)) else 0,
        1 if TECH_BOT.search(code) else 0,
        1 if autofill(code) else 0,
        b64_blob,
        js_redirect,
        1 if (js_redirect and text_len < 80) else 0,
    ]
    assert len(f) == len(FEATURE_NAMES)
    return [float(v) for v in f]
