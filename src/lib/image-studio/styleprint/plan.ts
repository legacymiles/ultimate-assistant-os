// ---------------------------------------------------------------------------
// Plans. Billing is wired and switched off: everyone is on Free, Free has a
// daily allowance of AI actions so one account cannot spend the owner's
// credits without limit, and there are no prices anywhere in the app.
// `commercial 2x` turns the paid plan on by flipping MONETIZATION_ENABLED and
// adding a checkout — nothing else in the app has to change.
//
// Pure. No server imports, so the browser can show the allowance too.
// ---------------------------------------------------------------------------

export const MONETIZATION_ENABLED = false;

export interface Plan {
  id: "free" | "pro" | "owner";
  label: string;
  /** null = unlimited. */
  aiPerDay: number | null;
}

export const PLANS: Record<Plan["id"], Plan> = {
  free: { id: "free", label: "Free", aiPerDay: 60 },
  // Present so the switch is one line; never offered while monetization is off.
  pro: { id: "pro", label: "Pro", aiPerDay: 600 },
  owner: { id: "owner", label: "Owner", aiPerDay: null },
};

/**
 * What each AI action costs against the daily allowance.
 *
 * Reading a reference picture is the expensive one — it is a vision call over
 * a full-size image. Directing and mixing are text-only and cost less, because
 * a conversation that charged full price per question would make refining a
 * style feel expensive, which is the opposite of what that screen is for.
 * Generating is charged by the image, in the route, not once per request.
 */
export const AI_COST = {
  analyse: 3,
  direct: 1,
  mix: 2,
  generate: 2,
} as const;

export type AiAction = keyof typeof AI_COST;

export function planFor(owner: boolean): Plan {
  return owner ? PLANS.owner : PLANS.free;
}

/** "2026-12-15" in UTC — the allowance resets at midnight UTC. */
export function dayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function allowed(plan: Plan, usedToday: number, cost: number): boolean {
  return plan.aiPerDay === null || usedToday + cost <= plan.aiPerDay;
}

/** What to tell someone who has run out, in plain words (checklist R4). */
export function outOfAllowance(plan: Plan): string {
  return `You have used today's ${plan.aiPerDay} AI actions on the ${plan.label} plan. The allowance resets at midnight UTC.`;
}
