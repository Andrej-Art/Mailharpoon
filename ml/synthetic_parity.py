"""Writes the parity fixtures of the domain and platform models from invented domains.

The TypeScript parity tests (src/lib/__tests__/parity.test.ts) compare features and probabilities of
src/lib/model/*.json with this Python reference. The fixtures hold invented names only:

  * every label carries a marker token: "zq" followed by 6 to 10 letters and digits, at least two of
    them digits (src/lib/__tests__/synthetic-parity.test.ts checks this for every fixture);
  * around it keywords, brand names, digits, hyphens and punycode, so the features vary;
  * domain fixtures under common suffixes, some of them on hosting platforms (feature is_free_hosting);
    reserved TLDs (.example, .test) are not in the Public Suffix List and split differently in Python
    and TypeScript;
  * a few unremarkable names reserved for documentation (example.com and the like) for the low end
    of the model; none of the names is ever fetched.

ml/train.py and ml/train_platform.py call this after exporting a model, so no training or test domain
reaches the fixtures. Usage: python ml/synthetic_parity.py   (needs tldextract, like ml/features.py)
"""
import json
import math
import random
import re
from pathlib import Path

from features import BRAND_NAMES, FEATURE_NAMES, FREE_HOSTING, KEYWORDS, domain_features

ROOT = Path(__file__).resolve().parent.parent
MODEL_DIR = ROOT / "src" / "lib" / "model"
SEED = 20261221
LETTERS = "abcdefghijklmnopqrstuvwxyz"
DIGITS = "0123456789"
TLDS = ["com", "net", "org", "de", "info", "xyz", "top", "shop", "online", "co.uk", "com.br", "sbs", "cfd"]
PLATFORMS = ["pages.dev", "github.io", "vercel.app", "netlify.app", "web.app", "workers.dev", "blogspot.com"]
# Reserved for documentation (RFC 2606) or the registry itself; unremarkable names for the low end.
FIXED = ["example.com", "example.net", "example.org", "iana.org"]
MARKER = re.compile(r"zq(?=(?:[a-z0-9]*\d){2})[a-z0-9]{6,10}")


def marker(rnd: random.Random) -> str:
    body = [rnd.choice(DIGITS), rnd.choice(DIGITS)] + [rnd.choice(LETTERS + DIGITS) for _ in range(rnd.randint(4, 8))]
    rnd.shuffle(body)
    return "zq" + "".join(body)


def label(rnd: random.Random) -> str:
    parts = [marker(rnd)]
    for _ in range(rnd.randint(0, 3)):
        kind = rnd.random()
        if kind < 0.25:
            parts.append(rnd.choice(KEYWORDS))
        elif kind < 0.4:
            parts.append(rnd.choice(BRAND_NAMES))
        elif kind < 0.55:
            parts.append("".join(rnd.choice(LETTERS + DIGITS) for _ in range(rnd.randint(3, 14))))
        else:
            parts.append("".join(rnd.choice(LETTERS) for _ in range(rnd.randint(2, 10))))
    rnd.shuffle(parts)
    out = rnd.choice(["-", "", ""]).join(parts)
    if rnd.random() < 0.05:
        out = "xn--" + out.replace("-", "") + "-" + "".join(rnd.choice(LETTERS) for _ in range(4))
    return out[:63].strip("-")


def names(n: int, suffixes: list[str], rnd: random.Random) -> list[str]:
    out: set[str] = set()
    while len(out) < n:
        name = f"{label(rnd)}.{rnd.choice(suffixes)}"
        if MARKER.search(name.split(".")[0]):
            out.add(name)
    return sorted(out)


def score(model: dict, x: list[float]) -> float:
    raw = model["baseline"]
    for tree in model["trees"]:
        i = 0
        while not tree[i][5]:
            i = tree[i][2] if x[int(tree[i][0])] <= tree[i][1] else tree[i][3]
        raw += tree[i][4]
    return 1 / (1 + math.exp(-raw))


def main() -> None:
    rnd = random.Random(SEED)
    assert all(p in FREE_HOSTING for p in PLATFORMS)
    domain_model = json.loads((MODEL_DIR / "domain-model.json").read_text())
    assert domain_model["features"] == FEATURE_NAMES
    rows = []
    for d in FIXED + names(226, TLDS, rnd) + names(20, PLATFORMS, rnd):
        f = domain_features(d, domain_model)
        x = [float(f[k]) for k in FEATURE_NAMES]
        rows.append({"domain": d, "features": x, "p": round(score(domain_model, x), 8)})
    (MODEL_DIR / "parity.json").write_text(json.dumps(rows))

    platform_model = json.loads((MODEL_DIR / "platform-model.json").read_text())
    rows = []
    for h in names(150, PLATFORMS, rnd):
        f = domain_features(h, platform_model)
        x = [float(f[k]) for k in platform_model["features"]]
        rows.append({"host": h, "features": x, "p": round(score(platform_model, x), 8)})
    (MODEL_DIR / "platform-parity.json").write_text(json.dumps(rows))
    print("wrote parity.json (250) and platform-parity.json (150)")


if __name__ == "__main__":
    main()
