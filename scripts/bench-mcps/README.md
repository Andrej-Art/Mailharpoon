# Comparison with open-source phishing-check MCP servers

Measures Mailharpoon's URL-only layers against the open-source MCP servers that can judge a URL
offline, on the same URLs. First run on 12 Dec 2026. The results are not published in this
repository.

The URL lists and per-link results are not stored in this repository (live phishing links),
only the scripts. Set up:

1. `benchmark.json`: `[{ "set": "...", "label": 0|1, "url": "..." }]`. Sets used on 12 Dec 2026:
   - `phish_openphish_dec`: OpenPhish public feed, first seen 2–12 Dec 2026 (from the git history of
     `openphish/public_feed`), one per registrable domain. This source is ruled out until the set is switched
     to allowed sources; do not build the set again from it.
   - `phish_phreshphish_2025`: PhreshPhish test split (Hugging Face, CC BY 4.0).
   - `legit_phreshphish_deep`: PhreshPhish benign URLs, nearly all with a path.
   - `legit_umbrella_tail_home`: Cisco Umbrella top 1M, ranks 300k+, outside the bundled Tranco
     top 100k, not on the Phishing.Database active list, as home pages.
   - `legit_platform_pages`: `scripts/data/legit-platform-pages.txt`.
   - `legit_brand_logins`: official login pages of 45 brands and German banks.
2. Mailharpoon: `npx tsx scripts/eval-offline-url.mts benchmark.json res_mailharpoon.jsonl`.
3. The other servers are untrusted code: copy their checkouts and `benchmark.json` to
   `/tmp/mcpbench`, create `/tmp/mcpbench/venv` with `pydantic pyyaml typer "mcp>=2.0,<3"`,
   `chown -R nobody` the folder and run without network and without the caller's environment:

   ```bash
   runuser -u nobody -- env -i PATH=/usr/bin:/bin HOME=/tmp/mcpbench/state SCAMGATE_STATE_DIR=/tmp/mcpbench/state /tmp/mcpbench/venv/bin/python -I run_py.py
   runuser -u nobody -- env -i PATH=/usr/bin:/bin HOME=/tmp/mcpbench/state node run_js.js
   ```

   Versions tested: scamgate `4a3ff89`, Ctrlanmol/scamcheck `69b0d7a`, hebrew-scam-shield `159f7b4`,
   Arjun7114/scamshield-mcp `1c55f8d`, npm `email-guard-mcp@1.4.0`.
4. `python3 compare.py` with all `res_*.jsonl` files in `data/`.
