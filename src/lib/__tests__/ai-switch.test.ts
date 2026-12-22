import { afterEach, describe, expect, it, vi } from "vitest";
import { aiEnabled } from "@/lib/ai/enabled";
import { providerFor } from "@/lib/ai/providers";
import { MCP_PAGE, mcpPage } from "@/content/mcp-page";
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
  /^methodology\.(resultsLead|loop\.0\.1)$/,
  /^messageNote$/, // names the wording model that is switched off
  /^stats\.lead$/,
  // Family look: the company's tagline, AI agents as users of the MCP server, the label of the AI
  // check, and the brand note that names the AI as the origin of the drawing.
  /^site\.(endorseSub|titles\.mcp\.\d|layerMeta\.ai|brand\.note|facts\.\d\.\w+)$/,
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
    stub({ ANTHROPIC_API_KEY: "test-key", AI_PAGE: "", AI_MESSAGE: "" });
    expect(getDict("de")).toBe(de);
    expect(getDict("en")).toBe(en);
  });

  it("on for messages only: the texts stay as they are", () => {
    stub({ ...OFF, AI_MESSAGE: "local", LOCAL_LLM_URL: "http://127.0.0.1:11434", LOCAL_LLM_MODEL: "gemma" });
    expect(getDict("en")).toBe(en);
  });

  it("the note about the message check names the AI check only with a provider for messages", () => {
    const note = () => [getDict("de").messageNote, getDict("en").messageNote];
    const named = [/KI-Prüfung/, /AI check/];
    stub({ ANTHROPIC_API_KEY: "test-key", AI_PAGE: "", AI_MESSAGE: "" });
    note().forEach((text, i) => expect(text).toMatch(named[i]));
    for (const env of [OFF, { ANTHROPIC_API_KEY: "test-key", AI_PAGE: "", AI_MESSAGE: "off" }]) {
      stub(env);
      note().forEach((text, i) => expect(text).not.toMatch(named[i]));
      expect(note()[0]).toContain("prüft jetzt Links und Absender und wendet feste Regeln an. Wir rechnen");
      expect(note()[1]).toContain("looks at links and sender and applies fixed rules. We expect");
    }
    expect({ ...getDict("de"), messageNote: "" }).toEqual({ ...de, messageNote: "" });
  });

  for (const locale of ["de", "en"] as const) {
    it(`off: the texts do not present the AI layer as running (${locale})`, () => {
      stub(OFF);
      const d = getDict(locale);
      const named = texts(d).filter(([path, text]) => namesAi(text) && !ALLOWED.some((re) => re.test(path)));
      expect(named).toEqual([]);
      // The visual brand check builds on the AI's answer, so it goes too, and six checks remain.
      expect(Object.keys(d.layers.items)).toEqual(["intel", "reputation", "lexical", "brand", "page", "network"]);
      expect(Object.keys(d.layers.demo)).not.toContain("ai");
      expect(Object.keys(d.layers.demo)).not.toContain("visual");
      expect(d.how.demo.layers).toHaveLength(6);
      expect(d.how.steps[1][1]).toMatch(locale === "de" ? /unter sechs Gesichtspunkten/ : /from six different angles/);
      expect(d.layers.lead).toMatch(locale === "de" ? /von sechs Seiten/ : /from six angles/);
      const off = locale === "de" ? /In dieser Installation ist .* derzeit ausgeschaltet/ : /In this installation the .* is currently switched off/;
      expect(d.methodology.layers.ai.text).toMatch(off);
      expect(d.methodology.layers.visual.text).toMatch(off);
      // No unsupported comparison, one term for the lists.
      for (const text of [d.stats.lead, d.methodology.resultsLead]) {
        expect(text).toMatch(locale === "de" ? /ergänzen die Warnlisten die Prüfung/ : /the warning lists add to the check/);
        expect(text).not.toMatch(/Sperrlisten|blocklists|stärker|stronger/i);
      }
      // Everything else is the same text.
      expect(d.report).toBe((locale === "de" ? de : en).report);
    });

    it(`MCP page: says that nothing goes to an AI service while the MCP server runs without it (${locale})`, () => {
      const message = (env: Record<string, string>) => mcpPage(locale, env).tools.find((t) => t.name === "check_message")!.what;
      expect(message({})).toMatch(locale === "de" ? /Solange die KI-Schicht aus ist, geht nichts an einen KI-Dienst/ : /Nothing is sent to an AI service while the AI layer is off/);
      expect(message({ ANTHROPIC_API_KEY: "k" })).toMatch(/KI-Dienst|AI service/);
      expect(mcpPage(locale, { ANTHROPIC_API_KEY: "k", MCP_AI: "1" })).toBe(MCP_PAGE[locale]);
      expect(message({ ANTHROPIC_API_KEY: "k", MCP_AI: "1" })).toMatch(locale === "de" ? /vor jeder KI-Analyse entfernt/ : /removed before any AI analysis/);
    });

    it(`no text names OpenPhish, which is no longer used (${locale})`, () => {
      stub(OFF);
      const d = getDict(locale);
      expect(texts(d).filter(([, text]) => /openphish/i.test(text))).toEqual([]);
      expect(texts(locale === "de" ? de : en).filter(([, text]) => /openphish/i.test(text))).toEqual([]);
      expect(texts(locale === "de" ? de : en).filter(([, text]) => /urlhaus/i.test(text))).toEqual([]);
      expect(Object.keys(d.layers.items)).not.toContain("ai");
      expect(d.layers.demo.intel.lists).toEqual(["Quad9", "Google Web Risk"]);
    });
  }
});
