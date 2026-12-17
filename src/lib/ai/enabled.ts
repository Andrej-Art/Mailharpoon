// Whether an AI provider is configured for a task, without loading any provider code. The texts
// use it (src/i18n), and they also reach the browser bundle, so this file imports nothing.
// Mirrors providerFor in ./providers.ts; a test keeps the two in step.
export type AiTaskName = "page" | "message";

export function aiEnabled(task: AiTaskName, e: Record<string, string | undefined> = process.env): boolean {
  const v = (key: string) => e[`AI_${task.toUpperCase()}_${key}`]?.trim() || undefined;
  const kind = (e[`AI_${task.toUpperCase()}`]?.trim() || (e.ANTHROPIC_API_KEY ? "anthropic" : "off")).toLowerCase();
  switch (kind) {
    case "anthropic":
      return Boolean(e.ANTHROPIC_API_KEY);
    case "local":
      return Boolean((v("URL") ?? e.LOCAL_LLM_URL) && (v("MODEL") ?? e.LOCAL_LLM_MODEL));
    case "classifier":
      return Boolean(v("URL"));
    default:
      return false;
  }
}
