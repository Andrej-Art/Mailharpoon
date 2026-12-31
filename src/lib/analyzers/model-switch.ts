export type SwitchedModel = "domain" | "platform" | "page";
const MODELS: readonly string[] = ["domain", "platform", "page"] satisfies SwitchedModel[];

/**
 * MH_MODELS_OFF names the models that do not run, for example "page" or "domain,platform,page". Unset or empty: all run.
 * A word that names no model switches all three off, so a typing mistake never leaves one running unnoticed. The
 * other checks go on, and a model that is off is reported as not run.
 * The variable is read by its full name, so that a build can fix its value.
 */
export function modelOn(model: SwitchedModel, off: string | undefined = process.env.MH_MODELS_OFF): boolean {
  const names = (off ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean);
  return names.every((n) => MODELS.includes(n) && n !== model);
}
