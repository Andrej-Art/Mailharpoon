"""Train and export the Mailharpoon page model (content of the loaded page).

Usage:
    python ml/train_page.py --zenodo zenodo.jsonl --crawl crawl.jsonl [crawl2.jsonl ...] --out <dir> [--ts-parity zenodo-ts.jsonl]

Inputs are feature rows only (ml/page_features.py and its TypeScript twin), never HTML:
- zenodo.jsonl  Zenodo "Phishing Website Dataset" (record 8041387, CC BY 4.0), 2023, one row per
                page with the Python features of original.html and its URL.
- crawl*.jsonl  pages opened shortly before training by Mailharpoon's own fetch and browser check
                (fresh phishing from the collected feeds, Tranco domains, platform pages from GitHub
                and from the Common Crawl index); the TypeScript features of the fetched HTML and of
                the rendered DOM.
Rows are split by a hash of the registrable domain, so no site is in training and test at once.

Outputs (into --out):
    page-model.json        gradient-boosted trees (format of domain-model.json)
    page-parity.json       Python features and probabilities of ml/page-fixtures for the TS test
    page-model-card.json   metrics for the transparency page
    test-split.json        domain hashes of the test split and of every crawled domain
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import average_precision_score, roc_auc_score

sys.path.insert(0, str(Path(__file__).resolve().parent))  # python -I leaves the script folder out
from model_card import licence_of  # noqa: E402
from page_features import FEATURE_NAMES, page_features  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SEED = 42


def is_test(domain_hash: str) -> bool:
    return int(domain_hash[:8], 16) % 5 == 0 if domain_hash else False


def load(args):
    rows = []
    for line in open(args.zenodo, encoding="utf-8"):
        r = json.loads(line)
        rows.append({"source": "zenodo", "set": "phish" if r["y"] else "legit", "y": r["y"], "domain": r["domain"], "x": r["features"], "variant": "html"})
    crawled = set()
    for line in (l for f in args.crawl for l in open(f, encoding="utf-8")):
        r = json.loads(line)
        crawled.add(r["domain"])
        # A link whose plain fetch failed is usually down; its page says nothing about the site.
        # Error pages stay: most phishing pages answer a scanner with 403 (cloaking), and leaving
        # them out made the model worse on held-out links (second crawl, 2026-12-03).
        if not r["fetched"]:
            continue
        for variant in ("fetched", "rendered"):
            if r[variant]:
                rows.append({"source": "crawl", "set": r["set"], "y": r["y"], "domain": r["domain"], "x": r[variant], "variant": variant,
                             "runtime": variant == "rendered" or not r["rendered"]})
    return rows, crawled


def export_trees(model):
    trees = []
    for (predictor,) in model._predictors:
        trees.append([[int(n["feature_idx"]), float(n["num_threshold"]), int(n["left"]), int(n["right"]), round(float(n["value"]), 8), int(n["is_leaf"])]
                      for n in predictor.nodes])
    return trees


def rates(y, p, thr):
    y, p = np.asarray(y), np.asarray(p)
    pos, neg = p[y == 1], p[y == 0]
    return {"recall": round(float((pos >= thr).mean()), 4) if len(pos) else None,
            "false_positive_rate": round(float((neg >= thr).mean()), 4) if len(neg) else None}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zenodo", required=True)
    ap.add_argument("--crawl", required=True, nargs="+")
    ap.add_argument("--out", required=True)
    ap.add_argument("--ts-parity")
    args = ap.parse_args()
    licence = licence_of("page-model-card.json")
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    rows, crawled = load(args)
    for r in rows:
        r["test"] = is_test(r["domain"])
    train = [r for r in rows if not r["test"]]
    test = [r for r in rows if r["test"] and (r["source"] == "zenodo" or r["runtime"])]

    counts = {}
    for r in rows:
        k = f"{r['source']}/{r['set']}/{'test' if r['test'] else 'train'}"
        counts[k] = counts.get(k, 0) + 1
    print("rows:", json.dumps(dict(sorted(counts.items())), indent=1))

    # Each source carries half of the weight, each class half of its source: the fresh crawl is
    # smaller than the 2023 dataset but closer to what Mailharpoon sees today. Platform pages count
    # double within the legitimate crawl, because they are the false alarms the model should fix.
    groups = {}
    for r in train:
        groups.setdefault((r["source"], r["y"]), []).append(r)
    w = []
    for r in train:
        g = len(groups[(r["source"], r["y"])])
        boost = 2.0 if r["set"] == "platform" else 1.0
        w.append(0.25 / g * boost * len(train))
    X = np.array([r["x"] for r in train], dtype=float)
    y = np.array([r["y"] for r in train])
    model = HistGradientBoostingClassifier(
        max_iter=300, learning_rate=0.06, max_leaf_nodes=15, min_samples_leaf=30,
        l2_regularization=1.0, early_stopping=True, validation_fraction=0.1, random_state=SEED,
    )
    model.fit(X, y, sample_weight=np.array(w))

    card = {"features": FEATURE_NAMES, "train_size": len(train), "iterations": int(model.n_iter_), "test": {}}
    Xt = np.array([r["x"] for r in test], dtype=float)
    pt = model.predict_proba(Xt)[:, 1] if len(test) else np.array([])
    for name, keep in (("zenodo", lambda r: r["source"] == "zenodo"),
                       ("crawl", lambda r: r["source"] == "crawl"),
                       ("crawl_phish_vs_tranco", lambda r: r["source"] == "crawl" and r["set"] in ("phish", "legit")),
                       ("crawl_phish_vs_platform", lambda r: r["source"] == "crawl" and r["set"] in ("phish", "platform"))):
        idx = [i for i, r in enumerate(test) if keep(r)]
        yy = np.array([test[i]["y"] for i in idx])
        pp = pt[idx]
        if len(set(yy.tolist())) < 2:
            continue
        card["test"][name] = {"n_phish": int(yy.sum()), "n_legit": int((1 - yy).sum()),
                              "roc_auc": round(float(roc_auc_score(yy, pp)), 4), "pr_auc": round(float(average_precision_score(yy, pp)), 4),
                              "at_0.5": rates(yy, pp, 0.5), "at_0.9": rates(yy, pp, 0.9), "below_0.1_share_legit": round(float((pp[yy == 0] < 0.1).mean()), 4)}
    print(json.dumps(card["test"], indent=1))

    # Which features carry the model (permutation importance would need the data twice; split counts suffice here).
    used = {}
    for (predictor,) in model._predictors:
        for n in predictor.nodes:
            if not n["is_leaf"]:
                used[FEATURE_NAMES[int(n["feature_idx"])]] = used.get(FEATURE_NAMES[int(n["feature_idx"])], 0) + 1
    card["split_counts"] = dict(sorted(used.items(), key=lambda kv: -kv[1]))
    card["sources"] = {
        "zenodo": "Phishing Website Dataset, Zenodo record 8041387 (CC BY 4.0), 2023: 5,151 phishing and 5,244 legitimate pages",
        "crawl": "pages opened by Mailharpoon's own fetch and browser check right before training: phishing from the collected feeds of the last days, Tranco ranks 1,000 to 300,000, genuine pages on hosting platforms (GitHub project homepages and sites from the Common Crawl index)",
    }

    (out / "page-model.json").write_text(json.dumps({
        "version": 1,
        "features": FEATURE_NAMES,
        "baseline": float(np.ravel(model._baseline_prediction)[0]),
        "trees": export_trees(model),
    }, separators=(",", ":")))

    fixtures = json.loads((ROOT / "ml" / "page-fixtures" / "index.json").read_text(encoding="utf-8"))
    xs = [page_features((ROOT / "ml" / "page-fixtures" / f["file"]).read_text(encoding="utf-8"), f["url"]) for f in fixtures]
    ps = model.predict_proba(np.array(xs, dtype=float))[:, 1]
    (out / "page-parity.json").write_text(json.dumps([{"file": f["file"], "url": f["url"], "features": x, "p": round(float(p), 8)} for f, x, p in zip(fixtures, xs, ps)], indent=1))

    # Same trees on vectors from the TypeScript twin: does the TypeScript feature code agree with Python on real pages?
    if args.ts_parity:
        py = {}
        for line in open(args.zenodo, encoding="utf-8"):
            r = json.loads(line)
            py[r["id"]] = r["features"]
        same = close = total = 0
        worst = {}
        for line in open(args.ts_parity, encoding="utf-8"):
            r = json.loads(line)
            if r["id"] not in py or r["features"] is None:
                continue
            a, b = np.array(py[r["id"]]), np.array(r["features"])
            total += 1
            diff = np.abs(a - b) > 1e-5
            same += int(not diff.any())
            for i in np.flatnonzero(diff):
                worst[FEATURE_NAMES[i]] = worst.get(FEATURE_NAMES[i], 0) + 1
            pa, pb = model.predict_proba(np.array([a, b]))[:, 1]
            close += int(abs(pa - pb) < 0.01)
        card["parity_real_pages"] = {"pages": total, "identical_vectors": same, "probability_within_0.01": close, "features_differing": worst}
        print("parity on real pages:", json.dumps(card["parity_real_pages"]))

    (out / "page-model-card.json").write_text(json.dumps({**licence, **card}, indent=2) + "\n")
    (out / "test-split.json").write_text(json.dumps({"rule": "int(sha256(registrable)[:8], 16) % 5 == 0 is test", "crawled_domains": sorted(crawled)}))


if __name__ == "__main__":
    main()
