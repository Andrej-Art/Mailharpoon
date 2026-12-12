// The sentence shown for one piece of evidence, in the reader's language. Shared by the report
// in the browser and the MCP server, so an agent reads the same explanation as a person.
import type { Dict } from "@/i18n";
import { fill } from "@/i18n";
import type { Signal } from "@/lib/analyzers/types";
import { brandName } from "@/lib/data/brand-display";

export function signalText(t: Dict, s: Signal): string {
  const tpl = t.signals[s.id] ?? s.id;
  const params = s.params?.brand ? { ...s.params, brand: brandName(String(s.params.brand)) } : s.params;
  const text = fill(tpl, params);
  return s.id.startsWith("ai_") && s.params?.brand ? `${text} ${fill(t.report.aiBrand, params)}` : text;
}
