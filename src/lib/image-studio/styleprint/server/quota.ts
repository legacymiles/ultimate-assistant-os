// The daily AI allowance — checked before a call, charged after it succeeds.
//
// Charged after, deliberately: a failed vision call or a refused generation
// costs the person nothing. The charge is best-effort, so a usage table that
// is briefly unreachable never blocks work that already succeeded.

import "server-only";

import { AI_COST, allowed, dayKey, outOfAllowance, planFor, type AiAction } from "../plan";
import { HttpError, requireUser, type Caller } from "./access";
import { addUsage, usedToday } from "./store";

export interface Gate {
  who: Caller;
  /** Call once the work succeeded. `times` charges per image on a batch. */
  charge: (times?: number) => Promise<void>;
  /** For the UI: where this account stands today. */
  used: number;
  limit: number | null;
}

export async function spendGate(action: AiAction, times = 1): Promise<Gate> {
  const who = await requireUser("use the AI tools");
  const plan = planFor(who.owner);
  const day = dayKey();
  const cost = AI_COST[action] * Math.max(1, times);
  const used = plan.aiPerDay === null ? 0 : await usedToday(who.id, day);
  if (!allowed(plan, used, cost)) throw new HttpError(429, outOfAllowance(plan));
  return {
    who,
    used,
    limit: plan.aiPerDay,
    charge: async (n = times) => {
      if (plan.aiPerDay === null) return;
      try {
        await addUsage(who.id, day, AI_COST[action] * Math.max(1, n));
      } catch (err) {
        console.error("[styleprint] usage not recorded:", err);
      }
    },
  };
}

/** The allowance line for /me, without spending anything. */
export async function allowanceFor(who: Caller): Promise<{ used: number; limit: number | null; label: string }> {
  const plan = planFor(who.owner);
  const used = plan.aiPerDay === null ? 0 : await usedToday(who.id, dayKey()).catch(() => 0);
  return { used, limit: plan.aiPerDay, label: plan.label };
}
