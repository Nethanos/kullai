/**
 * Plans sold on kullai.com.br. Prices live in Stripe (created by `npm run stripe:setup`)
 * and are found by lookup key; the amounts here are for display and must match Stripe.
 * Project limits must match `billing.plan_limit()` in supabase/migrations/008_billing.sql.
 */

export const PLAN_IDS = ["uma_obra", "profissional"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export interface Plan {
  id: PlanId;
  name: string;
  /** Monthly price in centavos. */
  amount: number;
  /** Projects active in the billing cycle. */
  projectLimit: number;
  lookupKey: string;
  description: string;
}

export const PLANS: Record<PlanId, Plan> = {
  uma_obra: {
    id: "uma_obra",
    name: "Uma obra",
    amount: 4900,
    projectLimit: 1,
    lookupKey: "kullai_uma_obra_mensal",
    description: "Para quem está reformando ou tocando uma obra só.",
  },
  profissional: {
    id: "profissional",
    name: "Profissional",
    amount: 14900,
    projectLimit: 5,
    lookupKey: "kullai_profissional_mensal",
    description: "Para quem toca várias obras ao mesmo tempo.",
  },
};

export const TRIAL_DAYS = 14;
/** Must match the trial branch of `billing.account_state()`. */
export const TRIAL_PROJECT_LIMIT = 1;

export function planFromLookupKey(lookupKey: string | null | undefined): PlanId | null {
  return PLAN_IDS.find((id) => PLANS[id].lookupKey === lookupKey) ?? null;
}

export function isPlanId(value: unknown): value is PlanId {
  return PLAN_IDS.some((id) => id === value);
}
