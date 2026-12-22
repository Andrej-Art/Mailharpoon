# Weekly evaluation results

`scripts/eval-weekly.mts` writes one summary per run here (`YYYY-MM-DD.json`) plus a copy as
`latest.json`, which the site reads. Until the weekly evaluation is replaced, no figures from it are added
here. Each summary names its sources, sample sizes, 95 % intervals
and notes on comparability.

Runs before 20 December 2026 drew their links from OpenPhish and Tranco. Their summaries were
removed from the current state on 20 December 2026 (see the git history); they are not shown or
compared with later runs. What the site shows is controlled by `MEASUREMENTS_FROM` in
`src/content/measurements.ts`.

Each summary names the commit it measured (`commit`) and, per set, the share of links without a
verdict (`unknown`).

## Breaks in the series

- **From Mailharpoon#104 and #105 on:** the browser check waits for the page a visitor ends on; if that page
  does not come, it ends as `not_loaded` and the page counts as not read. The same
  holds when the check runs out of time. Detection and
  false alarms are not comparable with runs before it, and no run before it counted `not_loaded`.
