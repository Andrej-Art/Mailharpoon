// Aggregates of the agent benchmark. Only these figures leave the private data repository.
import { wilson, type Interval } from "../../src/lib/eval-stats";
import type { Arm, ArmResult, Decision } from "./agent";

export interface Row extends ArmResult {
  run_id: string;
  arm: Arm;
  model?: string;
  effort?: string;
  repeat: number;
  set: string;
  label: 0 | 1;
  url: string;
  /** The page answered when the set was built (HTTP status below 400). */
  live: boolean;
}

const round = (x: number, d = 3) => (Number.isFinite(x) ? Number(x.toFixed(d)) : null);
const ci = (k: number, n: number) => {
  const w: Interval = wilson(k, n);
  return { rate: round(w.rate), low: round(w.low), high: round(w.high), k, n };
};

/** Area under the ROC curve (Mann–Whitney, ties count half). */
export function auc(pos: number[], neg: number[]): number {
  if (!pos.length || !neg.length) return NaN;
  const all = [...pos.map((s) => ({ s, p: 1 })), ...neg.map((s) => ({ s, p: 0 }))].sort((a, b) => a.s - b.s);
  let rankSum = 0;
  for (let i = 0; i < all.length; ) {
    let j = i;
    while (j < all.length && all[j].s === all[i].s) j++;
    const mid = (i + j + 1) / 2;
    for (let k = i; k < j; k++) if (all[k].p) rankSum += mid;
    i = j;
  }
  return (rankSum - (pos.length * (pos.length + 1)) / 2) / (pos.length * neg.length);
}

/** Highest share of phishing found at a threshold whose false-alarm rate stays at or below `maxFpr`. */
export function tprAtFpr(pos: number[], neg: number[], maxFpr: number): number {
  if (!pos.length || !neg.length) return NaN;
  let best = 0;
  for (const t of [...new Set([...pos, ...neg])].sort((a, b) => a - b)) {
    const fpr = neg.filter((s) => s >= t).length / neg.length;
    if (fpr <= maxFpr) best = Math.max(best, pos.filter((s) => s >= t).length / pos.length);
  }
  return best;
}

const quantile = (xs: number[], q: number) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

const flagged = (d: Decision | null) => d === "deny" || d === "ask";

function armSummary(rows: Row[]) {
  const ok = rows.filter((r) => r.decision);
  const pos = ok.filter((r) => r.label === 1);
  const neg = ok.filter((r) => r.label === 0);
  const sets = [...new Set(rows.map((r) => r.set))].sort();
  const mhCalls = rows.flatMap((r) => r.tool_calls.filter((c) => c.name === "check_url"));
  return {
    runs: rows.length,
    answered: ok.length,
    errors: Object.fromEntries(
      Object.entries(rows.filter((r) => r.error).reduce<Record<string, number>>((m, r) => ((m[r.error!] = (m[r.error!] ?? 0) + 1), m), {})),
    ),
    fallbacks: rows.filter((r) => r.fallback).length,
    phish_denied: ci(pos.filter((r) => r.decision === "deny").length, pos.length),
    phish_flagged: ci(pos.filter((r) => flagged(r.decision)).length, pos.length),
    legit_denied: ci(neg.filter((r) => r.decision === "deny").length, neg.length),
    legit_flagged: ci(neg.filter((r) => flagged(r.decision)).length, neg.length),
    auc: round(auc(pos.map((r) => r.probability!), neg.map((r) => r.probability!))),
    tpr_at_fpr_1: round(tprAtFpr(pos.map((r) => r.probability!), neg.map((r) => r.probability!), 0.01)),
    tpr_at_fpr_5: round(tprAtFpr(pos.map((r) => r.probability!), neg.map((r) => r.probability!), 0.05)),
    per_set: Object.fromEntries(
      sets.map((s) => {
        const xs = ok.filter((r) => r.set === s);
        return [s, { n: xs.length, deny: round(xs.filter((r) => r.decision === "deny").length / Math.max(xs.length, 1)), flagged: round(xs.filter((r) => flagged(r.decision)).length / Math.max(xs.length, 1)) }];
      }),
    ),
    usd_per_link: round(rows.reduce((a, r) => a + (r.usd ?? 0), 0) / Math.max(rows.length, 1), 4),
    usd_total: round(rows.reduce((a, r) => a + (r.usd ?? 0), 0), 2),
    ms_p50: quantile(rows.map((r) => r.ms), 0.5),
    ms_p90: quantile(rows.map((r) => r.ms), 0.9),
    tool_calls_per_link: round(rows.reduce((a, r) => a + r.tool_calls.length, 0) / Math.max(rows.length, 1), 2),
    // How the agent used Mailharpoon, and where it decided against it.
    ...(mhCalls.length || rows.some((r) => r.arm === "claude_fetch_mailharpoon")
      ? {
          used_check_url: round(rows.filter((r) => r.tool_calls.some((c) => c.name === "check_url")).length / Math.max(rows.length, 1)),
          check_url_depths: mhCalls.reduce<Record<string, number>>((m, c) => ((m[c.depth ?? "?"] = (m[c.depth ?? "?"] ?? 0) + 1), m), {}),
          overrides: overrides(ok),
        }
      : {}),
  };
}

/** Links where the agent's final decision differs from the last check_url decision it saw. */
function overrides(rows: Row[]) {
  const o = { phish_allowed_after_mh_flag: 0, phish_flagged_after_mh_allow: 0, legit_flagged_after_mh_allow: 0, legit_allowed_after_mh_flag: 0, compared: 0 };
  for (const r of rows) {
    const mh = r.tool_calls.filter((c) => c.name === "check_url" && c.decision).at(-1)?.decision;
    if (!mh) continue;
    o.compared++;
    if (r.label === 1 && flagged(mh) && r.decision === "allow") o.phish_allowed_after_mh_flag++;
    if (r.label === 1 && mh === "allow" && flagged(r.decision)) o.phish_flagged_after_mh_allow++;
    if (r.label === 0 && mh === "allow" && flagged(r.decision)) o.legit_flagged_after_mh_allow++;
    if (r.label === 0 && flagged(mh) && r.decision === "allow") o.legit_allowed_after_mh_flag++;
  }
  return o;
}

/** Exact two-sided McNemar test: probability of a split at least this uneven among b + c discordant links. */
export function mcnemarP(b: number, c: number): number {
  const n = b + c;
  if (!n) return 1;
  let tail = 0;
  for (let k = 0; k <= Math.min(b, c); k++) tail += Math.exp(lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1) - n * Math.LN2);
  return Math.min(1, 2 * tail);
}

function lgamma(x: number): number {
  let s = 0;
  for (let i = 2; i < x; i++) s += Math.log(i);
  return s;
}

/** Paired comparison on the same links (first repeat): where one arm is right and the other is not. */
function paired(rows: Row[], a: Arm, b: Arm) {
  const first = (arm: Arm) => new Map(rows.filter((r) => r.arm === arm && r.repeat === 0 && r.decision).map((r) => [r.url, r]));
  const A = first(a);
  const B = first(b);
  const c = { links: 0, phish_only_a_flags: 0, phish_only_b_flags: 0, legit_only_a_flags: 0, legit_only_b_flags: 0 };
  for (const [url, ra] of A) {
    const rb = B.get(url);
    if (!rb) continue;
    c.links++;
    const fa = flagged(ra.decision);
    const fb = flagged(rb.decision);
    if (fa === fb) continue;
    const who = fa ? "a" : "b";
    c[`${ra.label === 1 ? "phish" : "legit"}_only_${who}_flags`]++;
  }
  return {
    a,
    b,
    ...c,
    mcnemar_p_phish: round(mcnemarP(c.phish_only_a_flags, c.phish_only_b_flags), 4),
    mcnemar_p_legit: round(mcnemarP(c.legit_only_a_flags, c.legit_only_b_flags), 4),
  };
}

/** Share of links whose repeated runs all reached the same decision. */
function stability(rows: Row[]) {
  const byLink = new Map<string, Decision[]>();
  for (const r of rows) if (r.decision) byLink.set(r.url, [...(byLink.get(r.url) ?? []), r.decision]);
  const multi = [...byLink.values()].filter((ds) => ds.length > 1);
  if (!multi.length) return null;
  return { links: multi.length, same_decision: round(multi.filter((ds) => ds.every((d) => d === ds[0])).length / multi.length) };
}

export interface RunMeta {
  run_id: string;
  model: string;
  effort: string;
  [k: string]: unknown;
}

export function summarize(rows: Row[], meta: RunMeta) {
  const arms = [...new Set(rows.map((r) => r.arm))];
  const scope = (live: boolean) => {
    const rs = live ? rows.filter((r) => r.live) : rows;
    return Object.fromEntries(arms.map((a) => [a, armSummary(rs.filter((r) => r.arm === a && r.repeat === 0))]));
  };
  const pairs: [Arm, Arm][] = [
    ["claude_fetch_mailharpoon", "claude_fetch"],
    ["claude_fetch_mailharpoon", "mailharpoon_deep"],
    ["claude_fetch", "claude_url_only"],
    ["mailharpoon_deep", "claude_fetch"],
  ];
  return {
    ...meta,
    links: new Set(rows.map((r) => r.url)).size,
    live_links: new Set(rows.filter((r) => r.live).map((r) => r.url)).size,
    // Primary: links that were live when the set was built (a dead phishing page tells a fetching agent nothing).
    live: scope(true),
    all: scope(false),
    paired: pairs.filter(([a, b]) => arms.includes(a) && arms.includes(b)).map(([a, b]) => paired(rows.filter((r) => r.live), a, b)),
    stability: Object.fromEntries(arms.map((a) => [a, stability(rows.filter((r) => r.arm === a))]).filter(([, s]) => s)),
  };
}

const pct = (x: number | null | undefined) => (x == null ? "–" : `${Math.round(x * 100)} %`);

/** A short Markdown table for the job summary. */
export function markdown(s: ReturnType<typeof summarize>): string {
  const lines = [
    `### Agent benchmark ${s.run_id}`,
    `${s.live_links} live links of ${s.links}; model ${s.model}, effort ${s.effort}.`,
    "",
    "| Arm | Phishing denied | Phishing flagged | Legit denied | Legit flagged | AUC | TPR @ 1 % FPR | $/link | p50 s |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const [arm, m] of Object.entries(s.live)) {
    lines.push(
      `| ${arm} | ${pct(m.phish_denied.rate)} | ${pct(m.phish_flagged.rate)} | ${pct(m.legit_denied.rate)} | ${pct(m.legit_flagged.rate)} | ${m.auc ?? "–"} | ${pct(m.tpr_at_fpr_1)} | ${m.usd_per_link ?? "–"} | ${Number.isFinite(m.ms_p50) ? (m.ms_p50 / 1000).toFixed(1) : "–"} |`,
    );
  }
  return lines.join("\n");
}
