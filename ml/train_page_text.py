"""Train and export the Mailharpoon page text model (the page read as building blocks).

Usage:
    python ml/train_page_text.py --train a.jsonl [b.jsonl ...] [--test t.jsonl ...] --out <dir>
        [--max-features 40000] [--min-domains 5] [--C 4] [--fixtures ml/page-fixtures-tokens.jsonl]

Input rows (JSON lines, no HTML, no URL): {"tokens": "...", "label": 0|1, "domain": "<hash>",
"source": "..."} as written by scripts/page-text-dump.mts or the crawl. Tokens come from
src/lib/analyzers/page-text.ts, the same code the scanner runs.

Model: TF-IDF over tokens and token pairs (sublinear tf, L2 norm) and logistic regression; the
scanner recomputes exactly this in src/lib/analyzers/page-text-model.ts. Only terms seen on at
least --min-domains different sites enter the vocabulary, so the model cannot learn one site or
one campaign's host, and the exported vocabulary holds no site-specific strings.
Rows whose domain occurs in a test file are dropped from training.

Outputs (into --out):
    page-text-model.json        vocabulary, idf, weights
    page-text-parity.json       probabilities of the fixture tokens, for the TypeScript test
    page-text-model-card.json   test metrics
"""

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score

VERSION = 1


def read(files):
    rows = []
    for f in files:
        for line in open(f, encoding="utf-8"):
            r = json.loads(line)
            if r.get("label") in (0, 1):
                rows.append(r)
    return rows


def ngrams(tokens: str):
    t = tokens.split()
    return t + [f"{a} {b}" for a, b in zip(t, t[1:])]


def vocabulary(rows, max_features, min_domains):
    """Terms by the number of distinct sites they occur on."""
    sites = defaultdict(set)
    for i, r in enumerate(rows):
        key = r.get("domain") or f"row{i}"
        for g in set(ngrams(r["tokens"])):
            sites[g].add(key)
    df = Counter({g: len(s) for g, s in sites.items() if len(s) >= min_domains})
    return sorted(g for g, _ in df.most_common(max_features))


def tpr_at(y, p, fpr):
    y, p = np.asarray(y), np.asarray(p)
    neg = np.sort(p[y == 0])[::-1]
    if len(neg) == 0 or (y == 1).sum() == 0:
        return None
    thr = neg[min(int(np.floor(fpr * len(neg))), len(neg) - 1)]
    return round(float((p[y == 1] > thr).mean()), 4)


def metrics(y, p):
    y, p = np.asarray(y), np.asarray(p)
    if len(set(y.tolist())) < 2:
        return {"n": int(len(y))}
    return {"n": int(len(y)), "phish": int(y.sum()), "roc_auc": round(float(roc_auc_score(y, p)), 4),
            "average_precision": round(float(average_precision_score(y, p)), 4),
            "tpr_at_1pct_fpr": tpr_at(y, p, 0.01), "tpr_at_5pct_fpr": tpr_at(y, p, 0.05),
            "recall_at_05": round(float((p[y == 1] >= 0.5).mean()), 4), "fpr_at_05": round(float((p[y == 0] >= 0.5).mean()), 4)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--train", nargs="+", required=True)
    ap.add_argument("--test", nargs="*", default=[])
    ap.add_argument("--out", required=True)
    ap.add_argument("--max-features", type=int, default=40000)
    ap.add_argument("--min-domains", type=int, default=5)
    ap.add_argument("--C", type=float, default=4.0)
    ap.add_argument("--fixtures")
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    tests = {f: read([f]) for f in args.test}
    test_domains = {r.get("domain") for rows in tests.values() for r in rows if r.get("domain")}
    train = [r for r in read(args.train) if not r.get("domain") or r["domain"] not in test_domains]
    y = np.array([r["label"] for r in train])
    print(f"train {len(train)} rows, {int(y.sum())} phishing; sources {dict(Counter(r.get('source', '?') for r in train))}")

    vocab = vocabulary(train, args.max_features, args.min_domains)
    vec = TfidfVectorizer(vocabulary=vocab, token_pattern=r"\S+", lowercase=False, ngram_range=(1, 2), sublinear_tf=True, norm="l2", dtype=np.float64)
    X = vec.fit_transform(r["tokens"] for r in train)
    clf = LogisticRegression(C=args.C, max_iter=3000, class_weight="balanced").fit(X, y)
    print(f"vocabulary {len(vocab)} terms")

    def predict(rows):
        return clf.predict_proba(vec.transform(r["tokens"] for r in rows))[:, 1]

    card = {"version": VERSION, "train_rows": len(train), "vocabulary": len(vocab), "min_domains": args.min_domains, "C": args.C, "tests": {}}
    for f, rows in tests.items():
        p = predict(rows)
        name = Path(f).stem
        card["tests"][name] = {"all": metrics([r["label"] for r in rows], p)}
        for src in sorted({r.get("source") for r in rows if r.get("source")}):
            idx = [i for i, r in enumerate(rows) if r.get("source") == src]
            card["tests"][name][src] = metrics([rows[i]["label"] for i in idx], p[idx])
        print(name, json.dumps(card["tests"][name]))

    order = np.argsort(clf.coef_[0])
    names = vec.get_feature_names_out()
    print("strongest phishing terms:", [names[i] for i in order[-30:][::-1]])
    print("strongest ordinary terms:", [names[i] for i in order[:20]])

    terms = list(vec.get_feature_names_out())
    model = {"version": VERSION, "ngram": [1, 2], "sublinear_tf": True,
             "intercept": round(float(clf.intercept_[0]), 6),
             "terms": terms,
             "idf": [round(float(v), 5) for v in vec.idf_],
             "coef": [round(float(v), 5) for v in clf.coef_[0]]}
    (out / "page-text-model.json").write_text(json.dumps(model, ensure_ascii=False, separators=(",", ":")))
    (out / "page-text-model-card.json").write_text(json.dumps(card, indent=1))

    if args.fixtures:
        fx = [json.loads(l) for l in open(args.fixtures, encoding="utf-8")]
        # Recompute with the rounded export, as the scanner will.
        idf, coef = np.array(model["idf"]), np.array(model["coef"])
        vec_r = TfidfVectorizer(vocabulary=terms, token_pattern=r"\S+", lowercase=False, ngram_range=(1, 2), sublinear_tf=True, norm=None, use_idf=False)
        tf = vec_r.fit_transform(r["tokens"] for r in fx).toarray() * idf
        norm = np.linalg.norm(tf, axis=1, keepdims=True)
        x = np.divide(tf, norm, out=np.zeros_like(tf), where=norm > 0)
        p = 1 / (1 + np.exp(-(x @ coef + model["intercept"])))
        (out / "page-text-parity.json").write_text(json.dumps([{"name": r["name"], "tokens": r["tokens"], "probability": round(float(v), 6)} for r, v in zip(fx, p)], indent=1))


if __name__ == "__main__":
    main()
