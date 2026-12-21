"""Writes the parity fixtures of the domain and platform models from invented domains.

The TypeScript parity tests (src/lib/__tests__/parity.test.ts) compare features and probabilities
of src/lib/model/*.json with this Python reference. The fixtures use synthetic domains only: random
labels (each with a random token of at least eight characters) mixed with keywords, brand names,
digits, hyphens and punycode, under common suffixes for the domain model and as labels on hosting
platforms for the platform model.

Usage: python ml/synthetic_parity.py   (needs tldextract, like ml/features.py)
"""
import json
import math
import random
from pathlib import Path

from features import BRAND_NAMES, FEATURE_NAMES, FREE_HOSTING, KEYWORDS, domain_features

ROOT = Path(__file__).resolve().parent.parent
MODEL_DIR = ROOT / "src" / "lib" / "model"
SEED = 20261221
LETTERS = "abcdefghijklmnopqrstuvwxyz"
# Reserved TLDs (.example, .test) are not in the Public Suffix List and split differently in Python and
# TypeScript, so the domain fixtures use common suffixes; every label holds a random token of at least
# eight characters, which makes it an invented name.
TLDS = ["com", "net", "org", "de", "info", "xyz", "top", "shop", "online", "co.uk", "com.br", "sbs", "cfd"]
PLATFORMS = ["pages.dev", "github.io", "vercel.app", "netlify.app", "web.app", "workers.dev", "blogspot.com"]


def label(rnd: random.Random) -> str:
    parts = ["".join(rnd.choice(LETTERS + "0123456789") for _ in range(rnd.randint(8, 12)))]
    for _ in range(rnd.randint(0, 3)):
        kind = rnd.random()
        if kind < 0.25:
            parts.append(rnd.choice(KEYWORDS))
        elif kind < 0.4:
            parts.append(rnd.choice(BRAND_NAMES))
        elif kind < 0.55:
            parts.append("".join(rnd.choice(LETTERS + "0123456789") for _ in range(rnd.randint(3, 14))))
        else:
            parts.append("".join(rnd.choice(LETTERS) for _ in range(rnd.randint(2, 10))))
    rnd.shuffle(parts)
    out = rnd.choice(["-", "", ""]).join(parts)[:60].strip("-")
    if rnd.random() < 0.05:
        out = "xn--" + out[:20].replace("-", "") + "-" + "".join(rnd.choice(LETTERS) for _ in range(4))
    return out


def names(n: int, suffixes: list[str], rnd: random.Random) -> list[str]:
    out: set[str] = set()
    while len(out) < n:
        out.add(f"{label(rnd)}.{rnd.choice(suffixes)}")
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
    domain_model = json.loads((MODEL_DIR / "domain-model.json").read_text())
    assert domain_model["features"] == FEATURE_NAMES
    rows = []
    for d in names(250, TLDS, rnd):
        f = domain_features(d, domain_model)
        x = [float(f[k]) for k in FEATURE_NAMES]
        rows.append({"domain": d, "features": x, "p": round(score(domain_model, x), 8)})
    (MODEL_DIR / "parity.json").write_text(json.dumps(rows))

    platform_model = json.loads((MODEL_DIR / "platform-model.json").read_text())
    assert all(p in FREE_HOSTING for p in PLATFORMS)
    rows = []
    for h in names(150, PLATFORMS, rnd):
        f = domain_features(h, platform_model)
        x = [float(f[k]) for k in platform_model["features"]]
        rows.append({"host": h, "features": x, "p": round(score(platform_model, x), 8)})
    (MODEL_DIR / "platform-parity.json").write_text(json.dumps(rows))
    print("wrote parity.json (250) and platform-parity.json (150)")


if __name__ == "__main__":
    main()
