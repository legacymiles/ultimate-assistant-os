import type { Storefront } from "@/lib/business-phone/server/storefront";
import type { Plan } from "@/lib/business-phone/types";
import { to } from "@/lib/business-phone/brand";

export type Shop = Storefront;
export const startPlan = (p?: Plan) => to(`get-started${p ? `?plan=${encodeURIComponent(p.id)}` : ""}`);
/** "Business and AI Receptionist" */
export const names = (list: { name: string }[]) => list.map((p) => p.name).join(", ").replace(/, ([^,]*)$/, " and $1");

/** The sentences on the public pages follow the plans the owner has saved, so none of them can go stale. */
export function planFacts(plans: Plan[]) {
  const by = [...plans].sort((a, b) => a.price_cents - b.price_cents), several = by.filter((p) => p.limits.numbers > 1), counts = new Set(several.map((p) => p.limits.numbers));
  return {
    cheapest: by[0] as Plan | undefined, ai: by.find((p) => p.limits.ai), plain: by.filter((p) => !p.limits.ai),
    hours: by.find((p) => p.limits.businessHours), textBack: by.filter((p) => p.limits.textBack), several,
    /** "Business and AI Receptionist include 3 numbers." */
    numbers: !several.length ? "" : counts.size === 1 ? `${names(several)} ${several.length > 1 ? "each include" : "includes"} ${several[0].limits.numbers} numbers.` : `${several.map((p) => `${p.name} includes ${p.limits.numbers} numbers`).join(", ")}.`,
  };
}
