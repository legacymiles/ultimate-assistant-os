// ---------------------------------------------------------------------------
// God's Army — plans and entitlements. Wired, and switched OFF.
//
// The owner's rule: the game stays completely free. There are no prices, no
// checkout and no paywall anywhere in this app. What exists is the scaffolding
// a real player base would need if that ever changed: a plan on every account
// and one server-side question — "may this account use this feature?" — that
// every route asks. While BILLING_ENABLED is false the answer is always yes,
// for every plan, so nothing anyone can do in the game depends on a plan.
//
// Turning billing on is a decision for the owner, not a code change someone
// makes in passing: it needs prices, a checkout and terms that do not exist.
// ---------------------------------------------------------------------------

export const BILLING_ENABLED = false;

export type PlanId = "free" | "supporter";

export type Feature =
  | "play"
  | "online_rooms"
  | "cloud_save"
  | "crew_invites"
  | "shop";

export const FEATURES: Feature[] = ["play", "online_rooms", "cloud_save", "crew_invites", "shop"];

/** What each plan would include if billing were ever switched on. No prices. */
export const PLANS: Record<PlanId, { label: string; features: Feature[] }> = {
  free: { label: "Free", features: [...FEATURES] },
  supporter: { label: "Supporter", features: [...FEATURES] },
};

export function isPlan(v: unknown): v is PlanId {
  return v === "free" || v === "supporter";
}

/** The one entitlement question. Always true while billing is off. */
export function entitled(plan: string | null | undefined, feature: Feature): boolean {
  if (!BILLING_ENABLED) return true;
  const p = isPlan(plan) ? PLANS[plan] : PLANS.free;
  return p.features.includes(feature);
}

/** Everything an account may use, for the browser to show (never to enforce). */
export function entitlementsFor(plan: string | null | undefined): Record<Feature, boolean> {
  return Object.fromEntries(FEATURES.map((f) => [f, entitled(plan, f)])) as Record<Feature, boolean>;
}
