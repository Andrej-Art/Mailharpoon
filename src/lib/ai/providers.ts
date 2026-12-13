// Who answers the AI layer, per task. The prompts, the verdict schema and how much a verdict
// weighs stay in analyzers/ai.ts; this file only decides which model is asked and how.
//
// Three kinds of provider:
//   anthropic   Claude over Anthropic's API (data leaves for the US).
//   local       a language model you host, behind an OpenAI-compatible chat API
//               (vLLM, llama.cpp server, Ollama, TGI), e.g. in an EU data centre.
//   classifier  a task-specific model you host (a page or message classifier) that answers
//               with a phishing probability; see docs/ai-providers.md for the small HTTP contract.
//
// Configuration, per task (PAGE for links, MESSAGE for emails, SMS and chats):
//   AI_PAGE=anthropic|local|classifier|off      default: anthropic if ANTHROPIC_API_KEY is set, else off
//   AI_PAGE_URL, AI_PAGE_MODEL, AI_PAGE_KEY     endpoint, model name, bearer token (local, classifier)
//   AI_PAGE_VISION=1                            send the screenshot too (local; needs a vision model)
//   AI_PAGE_WEIGHT=0.8                          scales how much the verdict weighs (default 1)
// and the same with AI_MESSAGE_*. LOCAL_LLM_URL, LOCAL_LLM_MODEL and LOCAL_LLM_KEY are shared
// defaults for every task set to "local".
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

export type AiTask = "page" | "message";
export type ProviderKind = "anthropic" | "local" | "classifier";

export interface JudgeInput {
  task: AiTask;
  system: string;
  /** The prompt for a language model: facts plus the fenced, untrusted content. */
  text: string;
  image?: { mediaType: "image/jpeg" | "image/png"; data: string };
  /** JSON schema of the verdict a language model must return. */
  schema: Record<string, unknown>;
  /** The material itself, for task-specific classifiers that do not read prompts. */
  raw: ClassifierRequest;
}

/** Body sent to a classifier. Only fields the task has are set. */
export interface ClassifierRequest {
  task: AiTask;
  locale: "de" | "en";
  url?: string;
  final_url?: string;
  title?: string;
  description?: string;
  /** Visible page text, or the message (already redacted). */
  text?: string;
  forms?: unknown[];
  techniques?: string[];
  /** The page's HTML, when the caller has it (capped). */
  html?: string;
}

export type JudgeOutput = { ok: true; output: unknown; model: string } | { ok: false; note: string };

export interface AiProvider {
  kind: ProviderKind;
  model: string;
  /** Multiplier on the verdict's weight in the fusion. */
  weight: number;
  judge(input: JudgeInput): Promise<JudgeOutput>;
}

const env = (task: AiTask, key: string) => process.env[`AI_${task.toUpperCase()}_${key}`]?.trim() || undefined;

/** The provider configured for a task, or null when the task runs without AI. */
export function providerFor(task: AiTask): AiProvider | null {
  const kind = (process.env[`AI_${task.toUpperCase()}`]?.trim() || (process.env.ANTHROPIC_API_KEY ? "anthropic" : "off")).toLowerCase();
  const weight = Number(env(task, "WEIGHT") ?? 1);
  const w = Number.isFinite(weight) && weight >= 0 ? weight : 1;
  switch (kind) {
    case "anthropic":
      return process.env.ANTHROPIC_API_KEY ? anthropicProvider(w) : null;
    case "local": {
      const url = env(task, "URL") ?? process.env.LOCAL_LLM_URL;
      const model = env(task, "MODEL") ?? process.env.LOCAL_LLM_MODEL;
      if (!url || !model) return null;
      return localProvider({ url, model, key: env(task, "KEY") ?? process.env.LOCAL_LLM_KEY, vision: env(task, "VISION") === "1", weight: w });
    }
    case "classifier": {
      const url = env(task, "URL");
      if (!url) return null;
      return classifierProvider({ url, model: env(task, "MODEL") ?? "classifier", key: env(task, "KEY"), weight: w });
    }
    default:
      return null;
  }
}

/** Where the data of each task goes, for the privacy notice and the health check. */
export function providerSummary(): Record<AiTask, { kind: ProviderKind | "off"; model?: string; host?: string }> {
  const one = (task: AiTask) => {
    const p = providerFor(task);
    if (!p) return { kind: "off" as const };
    const url = p.kind === "anthropic" ? "https://api.anthropic.com" : (env(task, "URL") ?? process.env.LOCAL_LLM_URL);
    let host: string | undefined;
    try {
      host = url ? new URL(url).host : undefined;
    } catch {}
    return { kind: p.kind, model: p.model, host };
  };
  return { page: one("page"), message: one("message") };
}

// ---------------------------------------------------------------------------------------------
// Anthropic (Claude). Haiku by default; Haiku has no server-side refusal fallback, so a refused
// request is retried once on Sonnet, which has one.

const PRIMARY_MODEL = () => process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";
const REFUSAL_RETRY_MODEL = "claude-sonnet-5-5";

function anthropicProvider(weight: number): AiProvider {
  const model = PRIMARY_MODEL();
  const client = new Anthropic({ timeout: 20_000, maxRetries: 1 });
  const call = async (input: JudgeInput, m: string): Promise<JudgeOutput> => {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      ...(input.image ? [{ type: "image" as const, source: { type: "base64" as const, media_type: input.image.mediaType, data: input.image.data } }] : []),
      { type: "text", text: input.text },
    ];
    try {
      const response = (await client.beta.messages.create({
        model: m,
        max_tokens: 1500,
        // Server-side refusal fallback exists for the larger models only.
        ...(m.startsWith("claude-haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }),
        system: input.system,
        output_config: { effort: "low", format: { type: "json_schema", schema: input.schema } },
        messages: [{ role: "user", content }],
      } as never)) as unknown as Anthropic.Beta.BetaMessage;
      if (response.stop_reason === "refusal") {
        return m.startsWith("claude-haiku") ? call(input, REFUSAL_RETRY_MODEL) : { ok: false, note: "refusal" };
      }
      const text = response.content.find((b) => b.type === "text");
      if (!text || !("text" in text)) return { ok: false, note: "bad_output" };
      return { ok: true, output: JSON.parse(text.text), model: response.model };
    } catch (e) {
      if (e instanceof SyntaxError) return { ok: false, note: "bad_output" };
      return { ok: false, note: e instanceof Anthropic.RateLimitError ? "rate_limited" : e instanceof Anthropic.APIError ? `api_${e.status}` : "failed" };
    }
  };
  return { kind: "anthropic", model, weight, judge: (input) => call(input, model) };
}

// ---------------------------------------------------------------------------------------------
// A self-hosted language model behind an OpenAI-compatible chat completions API.

const ChatResponse = z.object({
  model: z.string().optional(),
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable().optional() }) })).min(1),
});

/** Models without strict JSON decoding sometimes wrap the object in a code fence or add a sentence. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1] ?? text;
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");
  if (start < 0 || end <= start) throw new SyntaxError("no JSON object");
  return JSON.parse(fenced.slice(start, end + 1));
}

function localProvider(o: { url: string; model: string; key?: string; vision: boolean; weight: number }): AiProvider {
  const endpoint = o.url.replace(/\/+$/, "").replace(/\/chat\/completions$/, "") + "/chat/completions";
  return {
    kind: "local",
    model: o.model,
    weight: o.weight,
    async judge(input) {
      const user =
        o.vision && input.image
          ? [{ type: "image_url", image_url: { url: `data:${input.image.mediaType};base64,${input.image.data}` } }, { type: "text", text: input.text }]
          : input.text;
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json", ...(o.key ? { authorization: `Bearer ${o.key}` } : {}) },
          body: JSON.stringify({
            model: o.model,
            temperature: 0,
            max_tokens: 1500,
            messages: [
              { role: "system", content: input.system },
              { role: "user", content: user },
            ],
            response_format: { type: "json_schema", json_schema: { name: "verdict", strict: true, schema: input.schema } },
          }),
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) return { ok: false, note: `local_${res.status}` };
        const parsed = ChatResponse.safeParse(await res.json());
        const content = parsed.success ? parsed.data.choices[0].message.content : null;
        if (!content) return { ok: false, note: "bad_output" };
        return { ok: true, output: extractJson(content), model: parsed.data!.model ?? o.model };
      } catch (e) {
        return { ok: false, note: e instanceof SyntaxError ? "bad_output" : e instanceof Error && e.name === "TimeoutError" ? "timeout" : "failed" };
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// A task-specific classifier: gets the material, answers with a probability.

const ClassifierResponse = z.object({
  probability: z.number().min(0).max(1),
  model: z.string().optional(),
  brand: z.string().nullable().optional(),
  requests: z.array(z.string()).optional(),
  reasons: z.array(z.string()).max(4).optional(),
});

const REQUESTS = new Set(["password", "payment_card", "bank_details", "one_time_code", "crypto_wallet", "personal_data", "file_download", "phone_call", "none"]);

function classifierProvider(o: { url: string; model: string; key?: string; weight: number }): AiProvider {
  return {
    kind: "classifier",
    model: o.model,
    weight: o.weight,
    async judge(input) {
      try {
        const res = await fetch(o.url, {
          method: "POST",
          headers: { "content-type": "application/json", ...(o.key ? { authorization: `Bearer ${o.key}` } : {}) },
          body: JSON.stringify(input.raw),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) return { ok: false, note: `classifier_${res.status}` };
        const r = ClassifierResponse.safeParse(await res.json());
        if (!r.success) return { ok: false, note: "bad_output" };
        const p = r.data.probability;
        // Same shape as a language model's verdict, so the rest of the scanner needs no special case.
        return {
          ok: true,
          model: r.data.model ?? o.model,
          output: {
            verdict: p >= 0.7 ? "phishing" : p >= 0.35 ? "suspicious" : "legitimate",
            risk: p,
            impersonated_brand: r.data.brand ?? null,
            brand_on_page: r.data.brand ?? null,
            brand_domains: [],
            requests: (r.data.requests ?? []).filter((x) => REQUESTS.has(x)),
            reasons: r.data.reasons ?? [],
          },
        };
      } catch (e) {
        return { ok: false, note: e instanceof Error && e.name === "TimeoutError" ? "timeout" : "failed" };
      }
    },
  };
}
