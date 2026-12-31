import { body, requireTenant, route } from "@/lib/business-phone/server/access";
import { saveFor, starter } from "@/lib/business-phone/server/assistants";
import { periodStart, usageBetween } from "@/lib/business-phone/server/billing";
import { listVoices, telnyxReady } from "@/lib/business-phone/server/telnyx";
import { logError } from "@/lib/business-phone/server/platform";
import type { Assistant, PhoneNumber } from "@/lib/business-phone/types";

export const dynamic = "force-dynamic";

const view = (a: Assistant) => ({ enabled: a.enabled, config: a.config, state: a.sync_status, problem: a.sync_error });

export const GET = route("receptionist", async () => {
  const s = await requireTenant();
  const [numbers, assistants, used, voices] = await Promise.all([
    s.db.find<PhoneNumber>("bp_numbers", { eq: { status: "active" }, order: "created_at", asc: true }), s.db.find<Assistant>("bp_assistants"), usageBetween(s.tenant.id, periodStart(s.sub)),
    telnyxReady() ? listVoices().catch(async (e) => { await logError("receptionist", e, s.tenant.id); return null; }) : null,
  ]);
  return { allowed: Boolean(s.limits?.ai), minutes: { used: used.ai_minutes, included: s.limits?.aiMinutes ?? 0, whenOver: s.tenant.settings.aiOverage }, voices, starter: starter(s.tenant),
    numbers: numbers.map((n) => { const a = assistants.find((x) => x.number_id === n.id); return { id: n.id, e164: n.e164, label: n.label, routing: n.routing, receptionist: a ? view(a) : null }; }) };
});

export const PUT = route("receptionist", async (req: Request) => {
  const s = await requireTenant("admin"), b = await body(req);
  return { receptionist: view(await saveFor(s, String(b.numberId ?? ""), b.config, b.enabled === true)) };
});
