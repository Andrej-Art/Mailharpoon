# Agent benchmark: an AI agent with and without Mailharpoon

**Ruled out until switched to allowed sources:** the source of the phishing links is ruled out, so the
workflow (`.github/workflows/agent-eval.yml`) and `build-set.mts` stop before they do anything.

Does an agent that is about to open a link decide better when it can ask Mailharpoon first? The
protocol (question, hypotheses, metrics, costs) is in
`reports/Messprotokoll Agent mit und ohne Mailharpoon.md`.

## Arms

| Arm | What decides |
|---|---|
| `claude_url_only` | Claude, from the address alone |
| `claude_fetch` | Claude agent with `fetch_page` (one HTTP GET, no JavaScript, HTML without script bodies) |
| `claude_fetch_mailharpoon` | the same agent, plus Mailharpoon's `check_url` through a real MCP client; the server's instructions go into the system prompt, as an MCP client would pass them |
| `mailharpoon_deep` | Mailharpoon's deep check on its own |
| `mailharpoon_fast` | Mailharpoon's fast check on its own (address only) |

Every arm answers `allow` / `ask` / `deny` plus a phishing probability 0–100 (Mailharpoon: its score).
The agents get the same task and differ only in their tools. Claude answers through structured
output; the server-side refusal fallback is on, and a row records when it answered.

## Fairness rules

- All arms of one link run at the same moment, and `fetch_page` answers are cached per link, so
  both fetching agents see the identical response.
- Mailharpoon's AI analyst is off (`--mh-ai 0`), so no Claude call hides inside the Mailharpoon arms.
- Threat lists are off by default (`--mh-intel 0`): phishing links from a threat feed would let
  Mailharpoon partly just look them up. `--mh-intel 1` measures the product as shipped.
- Primary figures are on links that answered when the set was built (`live`); a dead phishing page
  tells a fetching agent nothing. Figures over all links are reported next to them.

## Running

```bash
npx tsx scripts/bench-agent/build-set.mts --tranco top-1m.csv --size 50 --out set.json
npx tsx scripts/bench-agent/run.mts --set set.json --estimate
npx tsx scripts/bench-agent/run.mts --set set.json --rows rows.jsonl --summary summary.json --max-usd 40
```

Options of `run.mts`: `--arms`, `--model` (default `claude-opus-5-5`), `--effort` (default `high`),
`--repeats`, `--concurrency`, `--max-usd`, `--limit`, `--mh-intel`, `--mh-ai`, and `--mcp-url` to test a
deployed endpoint (key in `MAILHARPOON_MCP_KEY`). Google's terms forbid storing Google Web Risk results or using
them as test labels, so every answer must name the threat lists it asked (`lists_checked`). The run stops before
storing anything if an answer has no `lists_checked`, lists Google Web Risk there, or carries an `advisory` (exit code
3). Rows of links finished before stay in the output file; the rows of the link in progress are not written, and no
summary is made. In process the benchmark never asks Web Risk; against a deployed endpoint, that service must run
without it (`lists_checked` names every list set up, so a service with Web Risk always stops the run).

In GitHub Actions: workflow "Agent benchmark" (`.github/workflows/agent-eval.yml`), started by hand,
in two jobs: `measure` runs the agent and opens the links with only the benchmark's own key
`ANTHROPIC_API_KEY_BENCH` (environment `benchmark`) and hands on its files encrypted with a public age
key; `store` decrypts them, checks them with `check-store.mjs` and pushes them to the private data
repository with `DATA_REPO_SSH_KEY` and `AGENT_BENCH_AGE_KEY` (environment `privat`). The set, the
per-link rows (live phishing links) and the aggregate stay in the private data repository; figures to
publish reach `ml/eval-history/agent/` by a reviewed pull request.
The age key pair is post-quantum hybrid (`age1pq1…`), so both jobs build age 1.3.1 from source with
`go install`, pinned to its module hash in the Go checksum database; the Ubuntu package is too old.
