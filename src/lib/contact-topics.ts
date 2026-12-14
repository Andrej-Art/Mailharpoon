/** Topics of the contact form, shared by the form (client) and the API route. */
export const TOPICS = ["general", "wrong_rating", "listed_domain", "mcp_access", "paid_plan", "privacy", "other"] as const;

/** Planned paid plans a visitor can ask to be notified about (/[locale]/kontakt?topic=paid_plan&plan=pro). */
export const PLANS = { pro: "Pro", team: "Team" } as const;
export type PlanId = keyof typeof PLANS;
export const isPlan = (v: unknown): v is PlanId => typeof v === "string" && Object.hasOwn(PLANS, v);
