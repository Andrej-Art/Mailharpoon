import { analyzeBrand } from "./brand";
import { analyzeLexical } from "./lexical";
import { localReputation } from "./reputation";
import type { LayerResult } from "./types";
import type { ParsedTarget } from "./url";

/** The layers a fast check runs: everything Mailharpoon knows without sending a single request. */
export function fastLayers(t: ParsedTarget): LayerResult[] {
  const started = Date.now();
  const local = localReputation(t);
  return [
    analyzeLexical(t),
    analyzeBrand(t),
    { layer: "reputation", status: "ok", ms: Date.now() - started, signals: local.signals, note: "popularity_only" },
  ];
}
