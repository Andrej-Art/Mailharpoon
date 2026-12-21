"use client";

import clsx from "clsx";
import type { IntelData } from "@/lib/analyzers/intel";
import type { Layer, LayerResult, Signal } from "@/lib/analyzers/types";
import { evaluateChecks, type CheckStatus } from "@/lib/checks";
import { fill, type Dict } from "@/i18n";
import { signalText } from "@/lib/signal-text";

// Shown only when they ran: not every link redirects, and the browser and brand check depend on the setup.
const ONLY_WHEN_RUN: Layer[] = ["render", "pagemodel", "redirect", "visual"];
// How many rows the report shows before the rest folds away behind "show all".
const SHOWN = 12;

type RowStatus = CheckStatus | "pending";

interface Row {
  key: string;
  layer: Layer;
  label: string;
  status: RowStatus;
  signals: Signal[];
}

const tone = (status: RowStatus, signals: Signal[]) =>
  status === "risk"
    ? Math.max(...signals.map((s) => s.weight)) >= 2
      ? "st-risk"
      : "st-warn"
    : status === "trust"
      ? "st-trust"
      : status === "pass"
        ? "st-pass"
        : status === "pending"
          ? "st-pending"
          : "st-none";

/** Every check of a link scan with its outcome, as one flat table in the order of the layers. */
export function CheckReport({ t, layers, done }: { t: Dict; layers: LayerResult[]; done: boolean }) {
  const c = t.checks;
  const byLayer = new Map(layers.map((l) => [l.layer, l]));
  const pending = (layer: Layer) => !done && !byLayer.has(layer);

  const intel = byLayer.get("intel")?.data as IntelData | undefined;
  const rows: Row[] = [
    ...(intel
      ? intel.sources.map((s) => ({
          key: s.name,
          layer: "intel" as Layer,
          label: fill(c.listed, { name: s.name }),
          status: (s.status === "hit" ? "risk" : s.status === "clean" ? "pass" : "skipped") as RowStatus,
          signals: s.status === "hit" ? (byLayer.get("intel")?.signals ?? []) : [],
        }))
      : [{ key: "intel", layer: "intel" as Layer, label: t.layerNames.intel, status: (pending("intel") ? "pending" : "skipped") as RowStatus, signals: [] }]),
    ...evaluateChecks(layers)
      .filter((g) => g.ran || !ONLY_WHEN_RUN.includes(g.layer) || (pending(g.layer) && g.layer === "render"))
      .flatMap((g) =>
        g.rows.map((r) => ({
          key: `${g.layer}-${r.id}`,
          layer: g.layer,
          label: c.items[r.id] ?? (r.signals[0] ? signalText(t, r.signals[0]) : r.id),
          status: (pending(g.layer) ? "pending" : r.status) as RowStatus,
          signals: r.signals,
        })),
      ),
  ];

  const counted = rows.filter((r) => r.status !== "skipped" && r.status !== "pending");
  const label = (s: RowStatus) => (s === "pending" ? "…" : c.status[s]);
  const row = (r: Row, i: number) => (
    <div key={r.key} className="row" title={r.status === "skipped" ? c.status.skipped : undefined}>
      <span className="num">{String(i + 1).padStart(2, "0")}</span>
      <span className={clsx("row-name", (r.status === "skipped" || r.status === "none") && "text-ink-faint")}>
        {r.label}
        <span className="row-desc">
          {r.status === "risk" || r.status === "trust" ? r.signals.map((s) => signalText(t, s)).join(" ") : t.layerNames[r.layer]}
        </span>
      </span>
      <span className={clsx("row-meta", tone(r.status, r.signals))}>{label(r.status)}</span>
    </div>
  );

  return (
    <div className="techreport mt-12" aria-labelledby="check-report">
      <p className="crumb">{c.title}</p>
      <h2 id="check-report">{t.site.report.heading}</h2>
      <p className="lead">
        {done
          ? fill(c.lead, { total: counted.length, risk: counted.filter((r) => r.status === "risk").length, trust: counted.filter((r) => r.status === "trust").length })
          : c.running}
      </p>
      <div className="legend">
        <span className="st-risk">{c.status.risk}</span>
        <span className="st-trust">{c.status.trust}</span>
        <span className="st-pass">{c.status.pass}</span>
        <span className="st-none">{c.status.none}</span>
        <span className="st-none">{c.status.skipped}</span>
      </div>
      <div className="table checks">{rows.slice(0, SHOWN).map(row)}</div>
      {rows.length > SHOWN && (
        <details className="morechecks">
          <summary>
            <span className="btn ghost">{fill(t.site.report.showAll, { n: rows.length })}</span>
          </summary>
          <div className="table checks">{rows.slice(SHOWN).map((r, i) => row(r, i + SHOWN))}</div>
        </details>
      )}
    </div>
  );
}
