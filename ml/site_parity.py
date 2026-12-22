"""Writes src/lib/__tests__/fixtures/site-parity.json: which website a host belongs to, by the training code (features.site_of).
src/lib/__tests__/site-parity.test.ts compares it with the service (siteOf). Run it after a change to the platform lists in
lexicon.json or to public-suffixes.dat. Names are invented; none is ever fetched. Usage: python ml/site_parity.py
"""
import json
from pathlib import Path

from features import PLATFORMS, site_of, split_host

OUT = Path(__file__).resolve().parent.parent / "src" / "lib" / "__tests__" / "fixtures" / "site-parity.json"
# Services with many reported addresses (methodology, December 2026), and endings the two languages once split differently.
SERVICES = ["eu.cc", "us.cc", "weebly.com", "weeblysite.com", "bolt.host", "gitbook.io", "godaddysites.com", "craftum.io", "iceiy.com",
            "hstn.me", "edgeone.dev", "mybluehost.me", "storage.googleapis.com", "tinyurl.com", "flowcode.com", "scanned.page", "bank.in"]
PLAIN = ["de", "com", "co.uk", "com.br", "org", "city.kawasaki.jp", "kawasaki.jp", "ck", "xn--p1ai"]


def main() -> None:
    hosts = [p + s for s in dict.fromkeys([*SERVICES, *PLATFORMS, *PLAIN]) for p in ("", "www.", "zq12name.", "www.zq12name.", "a.b.zq12name.")]
    rows = []
    for h in hosts:
        site, label = site_of(h)
        rows.append([h, site, label, split_host(h)[1]])
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n]\n", encoding="utf-8")
    print(f"{len(rows)} hosts")


if __name__ == "__main__":
    main()
