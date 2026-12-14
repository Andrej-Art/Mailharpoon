/** Topics of the contact form, shared by the form (client) and the API route. */
export const TOPICS = ["general", "wrong_rating", "listed_domain", "mcp_access", "paid_plan", "privacy", "other"] as const;

/** Planned paid plans a visitor can ask to be notified about (/[locale]/kontakt?topic=paid_plan&plan=pro). */
export const PLAN_IDS = ["pro", "team"] as const;
export type PlanId = (typeof PLAN_IDS)[number];
export const PLANS: Record<PlanId, string> = { pro: "Pro", team: "Team" };
export const isPlan = (v: unknown): v is PlanId => PLAN_IDS.some((id) => id === v);
