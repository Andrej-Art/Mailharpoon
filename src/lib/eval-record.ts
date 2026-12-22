// What the evaluation scripts may store about a scanned link. Phishing links often carry the
// victim's e-mail address, name or a tracking token, and the results are committed to a public
// repository, so only the origin and a masked path are ever kept.
import { fuse, type Fused } from "./analyzers/fusion";
import type { RenderData } from "./analyzers/render";
import { wilson } from "./eval-stats";
import { NOT_LOADED, TIMEOUT, type LayerResult } from "./analyzers/types";

const EMAIL = /[^\s/@?#&=]+@[^\s/@?#&=]+\.[a-z]{2,}/gi;
// Long opaque path segments are usually per-victim tokens, sometimes an encoded address.
const TOKEN = /^[A-Za-z0-9_=-]{24,}$/;

/** The link without query string, fragment, credentials, e-mail addresses and long tokens. */
export function stripUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return raw.replace(/[?#].*$/, "").replace(EMAIL, "[email]");
  }
  const path = url.pathname
    .split("/")
    .map((seg) => {
      const s = (() => {
        try {
          return decodeURIComponent(seg);
        } catch {
          return seg;
        }
      })();
      if (EMAIL.test(s)) return "[email]";
      EMAIL.lastIndex = 0;
      return TOKEN.test(seg) ? "[token]" : seg;
    })
    .join("/");
  return `${url.protocol}//${url.host}${path}`;
}

/** One stored signal: enough to recompute the verdict under another fusion rule. */
export interface StoredSignal {
  id: string;
  layer: string;
  weight: number;
  override?: "malicious" | "benign";
  /** Model probability in percent, where a signal carries one (platform label model). */
  p?: number;
}

export interface EvalRow {
  /** "platform": legitimate pages on free hosting, reported apart from the random legitimate sample. */
  set: "phish" | "legit" | "platform";
  url: string;
  score: number;
  /** The verdict as shown: "unknown" when too little was checked for "safe" (withEvidence), whatever the score. */
  verdict: Fused["verdict"];
  /** Score under the candidate rule that is being tested alongside the live one. */
  candidate: number;
  /** Layers that ran successfully, the others were skipped or failed. */
  ok: string[];
  signals: StoredSignal[];
}

/** A scan reduced to what may be stored, with both the live and the candidate score. */
export function evalRow(set: EvalRow["set"], url: string, layers: LayerResult[], live: Fused): EvalRow {
  return {
    set,
    url: stripUrl(url),
    score: live.score,
    verdict: live.verdict,
    candidate: fuse(layers, { candidate: true }).score,
    ok: layers.filter((l) => l.status === "ok").map((l) => l.layer),
    signals: layers.flatMap((l) => l.signals).map(({ id, layer, weight, override, params }) => ({
      id, layer, weight, ...(override ? { override } : {}), ...(typeof params?.p === "number" ? { p: params.p } : {}),
    })),
  };
}

/** Share of the scans of a set without a verdict, with its 95 % Wilson interval. */
export function unknownShare(rows: readonly Pick<EvalRow, "verdict">[]): { n: number; unknown: number; rate: number; low: number; high: number } {
  const unknown = rows.filter((r) => r.verdict === "unknown").length;
  const w = wilson(unknown, rows.length);
  const round = (x: number) => Math.round(x * 1000) / 1000;
  return { n: rows.length, unknown, rate: round(w.rate), low: round(w.low), high: round(w.high) };
}

/** How the browser check of one scan ended, without the page or its picture. */
export interface RenderOutcome {
  /** "ok", "missing" (no browser check), or the note of the error ("timeout" when it took longer than its limit). */
  end: string;
  /** Read only at the second try. */
  reread: boolean;
  /** Has frames that did not answer in time. */
  silentFrames: boolean;
}

export function renderOutcome(layers: readonly LayerResult[]): RenderOutcome {
  const r = layers.find((l) => l.layer === "render");
  const data = r?.status === "ok" ? (r.data as RenderData | undefined) : undefined;
  return { end: !r ? "missing" : r.status === "ok" ? "ok" : (r.note ?? "error"), reread: Boolean(data?.reread), silentFrames: Boolean(data?.silentFrames) };
}

/** Over a set of scans, by count: each way to end, and scans read at the second try or with silent frames. */
export function countOutcomes(outcomes: readonly RenderOutcome[]): Record<string, number> {
  const out: Record<string, number> = { ok: 0, reread: 0, silent_frames: 0, missing: 0, [TIMEOUT]: 0, [NOT_LOADED]: 0 };
  for (const o of outcomes) {
    out[o.end] = (out[o.end] ?? 0) + 1;
    if (o.reread) out.reread++;
    if (o.silentFrames) out.silent_frames++;
  }
  return out;
}
