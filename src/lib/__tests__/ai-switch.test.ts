import { afterEach, describe, expect, it, vi } from "vitest";
import { aiEnabled } from "@/lib/ai/enabled";
import { providerFor } from "@/lib/ai/providers";
import { getDict } from "@/i18n";
import { de } from "@/i18n/de";
import { en } from "@/i18n/en";

/** Every text of a dictionary with its path. */
const texts = (o: unknown, p: string[] = []): [string, string][] =>
  typeof o === "string" ? [[p.join("."), o]] : o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => texts(v, [...p, k])) : [];

// Texts that may still name the AI while it is off: labels and reasons that only appear with an AI
// result, other models, AI agents as users of the MCP server, the news summaries, the change log,
// the methodology section with its note, and measurements that name the AI as switched off or
// report a run with it.
const ALLOWED = [
  /^checks\.items\.(ai|model)$/,
  /^report\.ai$/,
  /^signals\./,
  /^nav\.mcp$/,
  /^contact\.topics\./,
  /^news\.ai(Label|Note)$/,
  /^methodology\.changelog\./,
  /^methodology\.layers\.(ai|visual)\./,
  /^methodology\.(resultsLead|loop\.0\.1|wording\.\d+|wordingBars\.note)$/,
  /^stats\.lead$/,
];
const namesAi = (text: string) => /\bKI\b|\bKI-|\bAI\b|Sprachmodell|language model/.test(text);

const OFF = { AI_PAGE: "off", AI_MESSAGE: "off", ANTHROPIC_API_KEY: "" };
const stub = (env: Record<string, string>) => Object.entries(env).forEach(([k, v]) => vi.stubEnv(k, v));

afterEach(() => vi.unstubAllEnvs());

describe("AI switch", () => {
  it("matches providerFor for every kind of setup", () => {
    const setups: Record<string, string>[] = [
      {},
      { ANTHROPIC_API_KEY: "k" },
      { ANTHROPIC_API_KEY: "k", AI_PAGE: "off" },
      { AI_PAGE: "anthropic" },
      { AI_PAGE: "local", LOCAL_LLM_URL: "http://127.0.0.1:11434", LOCAL_LLM_MODEL: "gemma" },
      { AI_PAGE: "local", AI_PAGE_URL: "http://127.0.0.1:11434" },
      { AI_PAGE: "LOCAL", AI_PAGE_URL: "http://127.0.0.1:11434", AI_PAGE_MODEL: "m" },
      { AI_PAGE: "classifier", AI_PAGE_URL: "http://127.0.0.1:8080" },
      { AI_PAGE: "classifier" },
      { AI_MESSAGE: "local", LOCAL_LLM_URL: "http://127.0.0.1:11434", LOCAL_LLM_MODEL: "gemma" },
      { AI_PAGE: "something" },
    ];
    for (const env of setups) {
      vi.unstubAllEnvs();
      stub({ ...OFF, AI_PAGE: "", AI_MESSAGE: "", LOCAL_LLM_URL: "", LOCAL_LLM_MODEL: "", ...env });
      for (const task of ["page", "message"] as const) expect(aiEnabled(task), `${task} ${JSON.stringify(env)}`).toBe(Boolean(providerFor(task)));
    }
  });

  it("on: the texts stay as they are", () => {
    stub({ ANTHROPIC_API_KEY: "test-key", AI_PAGE: "", AI_MESSAGE: "", OPENPHISH_ENABLED: "" });
    expect(getDict("de")).toBe(de);
    expect(getDict("en")).toBe(en);
  });

  it("on for messages only: the texts stay as they are", () => {
    stub({ ...OFF, AI_MESSAGE: "local", LOCAL_LLM_URL: "http://127.0.0.1:11434", LOCAL_LLM_MODEL: "gemma" });
    expect(getDict("en")).toBe(en);
  });

  for (const locale of ["de", "en"] as const) {
    it(`off: the texts do not present the AI layer as running (${locale})`, () => {
      stub(OFF);
      const d = getDict(locale);
      const named = texts(d).filter(([path, text]) => namesAi(text) && !ALLOWED.some((re) => re.test(path)));
      expect(named).toEqual([]);
      expect(Object.keys(d.layers.items)).not.toContain("ai");
      expect(Object.keys(d.layers.demo)).not.toContain("ai");
      expect(d.how.demo.layers).toHaveLength(7);
      expect(d.methodology.layers.ai.text).toMatch(locale === "de" ? /derzeit ausgeschaltet/ : /currently switched off/);
      expect(d.stats.lead).toMatch(locale === "de" ? /arbeiten die Warnlisten zusätzlich mit/ : /the warning lists work on top/);
      expect(d.methodology.resultsLead).toMatch(locale === "de" ? /arbeiten die Sperrlisten zusätzlich mit/ : /the blocklists work on top/);
      // Everything else is the same text.
      expect(d.report).toBe((locale === "de" ? de : en).report);
    });

    it(`off together with OpenPhish: both switches apply (${locale})`, () => {
      stub({ ...OFF, OPENPHISH_ENABLED: "0" });
      const d = getDict(locale);
      expect(texts(d).filter(([path, text]) => /openphish/i.test(text) && !["signals.openphish_hit", "os.threatLine"].includes(path))).toEqual([]);
      expect(Object.keys(d.layers.items)).not.toContain("ai");
      expect(d.layers.demo.intel.lists).toEqual(["URLhaus", "Quad9", "Google Web Risk"]);
    });
  }
});
