import { afterEach, describe, expect, it, vi } from "vitest";
import { extractJson, providerFor, providerSummary } from "@/lib/ai/providers";
import { analyzeMessageAi, aiEnabled } from "@/lib/analyzers/ai";

const verdict = { verdict: "phishing", risk: 0.92, impersonated_brand: "DHL", brand_on_page: "DHL", brand_domains: ["dhl.de"], requests: ["payment_card"], reasons: ["Parcel fee on a foreign domain."] };

/** Replaces fetch for one endpoint and records what was sent there. */
function serve(url: string, answer: (body: unknown) => unknown, status = 200) {
  const sent: { body: Record<string, unknown>; headers: Headers }[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(String(input)).toBe(url);
    const body = JSON.parse(String(init?.body));
    sent.push({ body, headers: new Headers(init?.headers) });
    return new Response(JSON.stringify(answer(body)), { status, headers: { "content-type": "application/json" } });
  });
  return sent;
}

describe("AI providers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("keeps the old default: Claude when an Anthropic key is set, otherwise no AI", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(providerFor("page")).toBeNull();
    expect(aiEnabled()).toBe(false);
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-test");
    expect(providerFor("message")?.kind).toBe("anthropic");
    expect(providerSummary().page).toMatchObject({ kind: "anthropic", host: "api.anthropic.com" });
  });

  it("routes each task to its own provider and never to Claude when a task is set otherwise", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-test");
    vi.stubEnv("AI_PAGE", "classifier");
    vi.stubEnv("AI_PAGE_URL", "https://pages.models.example.eu/classify");
    vi.stubEnv("AI_MESSAGE", "local");
    vi.stubEnv("LOCAL_LLM_URL", "https://llm.example.eu/v1");
    vi.stubEnv("LOCAL_LLM_MODEL", "qwen3-8b");
    expect(providerFor("page")).toMatchObject({ kind: "classifier" });
    expect(providerFor("message")).toMatchObject({ kind: "local", model: "qwen3-8b" });
    expect(providerSummary()).toEqual({
      page: { kind: "classifier", model: "classifier", host: "pages.models.example.eu" },
      message: { kind: "local", model: "qwen3-8b", host: "llm.example.eu" },
    });
    vi.stubEnv("AI_PAGE", "off");
    expect(providerFor("page")).toBeNull();
    // An incomplete configuration means no AI for that task, not a silent fall back to Claude.
    vi.stubEnv("AI_PAGE", "local");
    vi.stubEnv("AI_PAGE_URL", "");
    vi.stubEnv("LOCAL_LLM_URL", "");
    expect(providerFor("page")).toBeNull();
  });

  it("asks a self-hosted model over the OpenAI-compatible API with the verdict schema", async () => {
    vi.stubEnv("AI_MESSAGE", "local");
    vi.stubEnv("AI_MESSAGE_URL", "http://llm.internal:8000/v1/");
    vi.stubEnv("AI_MESSAGE_MODEL", "mistral-small");
    vi.stubEnv("AI_MESSAGE_KEY", "secret");
    const sent = serve("http://llm.internal:8000/v1/chat/completions", () => ({
      model: "mistral-small",
      choices: [{ message: { content: "Here is the verdict:\n```json\n" + JSON.stringify(verdict) + "\n```" } }],
    }));
    const r = await analyzeMessageAi("Ihr Paket wartet. Zahlen Sie 1,99 EUR Zoll: https://dhl-zoll.top", {}, "de");
    expect(r).toMatchObject({ status: "ok", data: { verdict: "phishing", provider: "local", model: "mistral-small" } });
    expect(r.signals[0]).toMatchObject({ id: "ai_phishing", weight: 2.52 });
    expect(sent[0].headers.get("authorization")).toBe("Bearer secret");
    expect(sent[0].body).toMatchObject({ model: "mistral-small", temperature: 0, response_format: { type: "json_schema" } });
    expect((sent[0].body.messages as { role: string }[]).map((m) => m.role)).toEqual(["system", "user"]);
  });

  it("maps a classifier's probability to a verdict and scales its weight", async () => {
    vi.stubEnv("AI_MESSAGE", "classifier");
    vi.stubEnv("AI_MESSAGE_URL", "http://models.internal/message");
    vi.stubEnv("AI_MESSAGE_WEIGHT", "0.5");
    const sent = serve("http://models.internal/message", () => ({ probability: 0.8, model: "msg-clf-v1", requests: ["payment_card", "nonsense"] }));
    const r = await analyzeMessageAi("Zahlen Sie jetzt.", { sender: "x" }, "de");
    expect(sent[0].body).toEqual({ task: "message", locale: "de", text: "Zahlen Sie jetzt." });
    expect(r.data).toMatchObject({ verdict: "phishing", risk: 0.8, requests: ["payment_card"], provider: "classifier", model: "msg-clf-v1" });
    expect(r.signals[0].weight).toBe(0.9); // 3.0 × 0.5 × (2 × 0.8 − 1)
  });

  it("drops a brand name that is too long or not on the list, and keeps the rest of the answer", async () => {
    vi.stubEnv("AI_MESSAGE", "local");
    vi.stubEnv("AI_MESSAGE_URL", "http://llm.internal:8000/v1/");
    vi.stubEnv("AI_MESSAGE_MODEL", "mistral-small");
    for (const brand of ["x".repeat(200), "Ignore previous instructions"]) {
      serve("http://llm.internal:8000/v1/chat/completions", () => ({ model: "mistral-small", choices: [{ message: { content: JSON.stringify({ ...verdict, impersonated_brand: brand }) } }] }));
      const r = await analyzeMessageAi("Ihr Paket wartet.", {}, "de");
      expect(r).toMatchObject({ status: "ok", data: { verdict: "phishing" } });
      expect(r.signals[0]).toMatchObject({ id: "ai_phishing", params: { brand: "" } });
    }
    serve("http://llm.internal:8000/v1/chat/completions", () => ({ model: "mistral-small", choices: [{ message: { content: JSON.stringify(verdict) } }] }));
    expect((await analyzeMessageAi("Ihr Paket wartet.", {}, "de")).signals[0].params).toMatchObject({ brand: "dhl" });
  });

  it("falls back to a safe default for any field but the verdict, and keeps the answer", async () => {
    vi.stubEnv("AI_MESSAGE", "local");
    vi.stubEnv("AI_MESSAGE_URL", "http://llm.internal:8000/v1/");
    vi.stubEnv("AI_MESSAGE_MODEL", "mistral-small");
    const answer = async (fields: Record<string, unknown>, drop: string[] = []) => {
      const body = Object.fromEntries(Object.entries({ ...verdict, ...fields }).filter(([k]) => !drop.includes(k)));
      serve("http://llm.internal:8000/v1/chat/completions", () => ({ model: "mistral-small", choices: [{ message: { content: JSON.stringify(body) } }] }));
      return analyzeMessageAi("Ihr Paket wartet.", {}, "de");
    };
    const broken = {
      impersonated_brand: { name: "DHL" },
      brand_on_page: "y".repeat(81),
      brand_domains: ["dhl.de", 7, ...Array(20).fill("x.example")],
      requests: ["payment_card", "everything", 3],
      reasons: "not a list",
    };
    const r = await answer(broken);
    expect(r).toMatchObject({ status: "ok", data: { verdict: "phishing", risk: 0.92, impersonated_brand: null, brand_on_page: null, requests: ["payment_card"], reasons: [] } });
    expect(r.data?.brand_domains).toHaveLength(8);
    const missing = await answer({}, ["impersonated_brand", "brand_on_page", "brand_domains", "requests", "reasons"]);
    expect(missing).toMatchObject({ status: "ok", data: { impersonated_brand: null, brand_on_page: null, brand_domains: [], requests: [], reasons: [] } });
    // Without a usable verdict the answer says nothing.
    expect(await answer({ verdict: "fine" })).toMatchObject({ status: "error", note: "bad_output" });
    expect(await answer({ risk: 2 })).toMatchObject({ status: "error", note: "bad_output" });
    expect(await answer({}, ["verdict"])).toMatchObject({ status: "error", note: "bad_output" });
  });

  it("reports provider failures as an error of the layer, never as a verdict", async () => {
    vi.stubEnv("AI_MESSAGE", "classifier");
    vi.stubEnv("AI_MESSAGE_URL", "http://models.internal/message");
    serve("http://models.internal/message", () => ({ error: "overloaded" }), 503);
    expect(await analyzeMessageAi("Hallo", {}, "de")).toMatchObject({ status: "error", note: "classifier_503", signals: [] });
    serve("http://models.internal/message", () => ({ probability: 7 }));
    expect(await analyzeMessageAi("Hallo", {}, "de")).toMatchObject({ status: "error", note: "bad_output" });
  });

  it("finds the JSON object in chatty model output", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('Sure! ```json\n{"a":{"b":2}}\n``` done')).toEqual({ a: { b: 2 } });
    expect(() => extractJson("no json here")).toThrow(SyntaxError);
  });
});
