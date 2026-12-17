import { aiConfigured } from "@/lib/ai/provider";
import { paidImagesAllowed } from "@/lib/ai/images";
import { caller } from "@/lib/image-studio/styleprint/server/access";
import { allowanceFor } from "@/lib/image-studio/styleprint/server/quota";
import { localUp } from "@/lib/images/server/draw";
import { availableModels } from "@/lib/image-studio/styleprint/models";
import { planFor } from "@/lib/image-studio/styleprint/plan";
import type { Me } from "@/lib/image-studio/styleprint/types";

export const runtime = "nodejs";

// GET /api/image-studio/styleprint/me
// Who is asking, what they may do, and — honestly — what can draw right now.
// The provider banner on every screen is rendered from this, so a key that is
// missing or a PC drawer that is off is said in words instead of discovered
// when a generation fails.
export async function GET() {
  const who = await caller();
  const paidKeyed = aiConfigured();
  // Having a key is not permission to spend it (models.ts).
  const paidAllowed = paidImagesAllowed();
  const up = await localUp().catch(() => false);
  const plan = planFor(Boolean(who?.owner));
  const allowance = who ? await allowanceFor(who) : { used: 0, limit: plan.aiPerDay, label: plan.label };
  const me: Me = {
    signedIn: Boolean(who),
    id: who?.id ?? null,
    email: who?.email ?? null,
    handle: who?.handle ?? "",
    owner: Boolean(who?.owner),
    local: Boolean(who?.local),
    ai: paidKeyed,
    plan: { id: plan.id, label: plan.label, aiPerDay: plan.aiPerDay, aiUsedToday: allowance.used },
    lanes: { localUp: up, paidKeyed, paidAllowed },
  };
  return Response.json({ me, models: availableModels({ localUp: up, paidKeyed, paidAllowed }) });
}
