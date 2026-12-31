import { HttpError, requireTenant, route } from "@/lib/business-phone/server/access";
import { requireResources } from "@/lib/business-phone/server/platform";
import { findOwned } from "@/lib/business-phone/server/telnyx";
import type { Assistant, PhoneNumber } from "@/lib/business-phone/types";

export const dynamic = "force-dynamic";

/** Looks at the live line and says what works. Reads only: nothing is changed. */
export const GET = route("numbers", async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const s = await requireTenant();
  const n = await s.db.one<PhoneNumber>("bp_numbers", { id: (await params).id, status: "active" });
  if (!n) throw new HttpError(404, "That number is not on your account.");
  const { connectionId, messagingProfileId } = await requireResources();
  const live = await findOwned(n.e164), r = n.routing, ai = [r.open, r.closed, r.noAnswer].includes("ai");
  const a = ai ? await s.db.one<Assistant>("bp_assistants", { number_id: n.id }) : null;
  const items = [
    { what: "The number is active", ok: live?.status === "active", fix: "The phone network does not list this number as active. Contact support." },
    { what: "Calls reach this account", ok: live?.connection_id === connectionId, fix: "Calls to this number are not pointed here. Contact support." },
    { what: "Your plan is running", ok: Boolean(s.limits) && s.tenant.status === "active", fix: "Calls are turned away until your plan is active. Open Billing." },
    { what: "Texts reach this account", ok: live?.messaging_profile_id === messagingProfileId, fix: "Texts to this number are not pointed here. Contact support." },
    { what: "Texts you send are approved by the carriers", ok: s.tenant.texting === "approved" || s.tenant.house, fix: "Your texting registration is not approved yet, so carriers may block your texts." },
    ...(ai ? [{ what: "Your receptionist is ready", ok: Boolean(a?.enabled && a.sync_status === "live"), fix: "Your receptionist is switched off or not saved on the line. Open AI Receptionist." }] : []),
  ];
  return { ok: items.every((x) => x.ok), items: items.map(({ fix, ...x }) => (x.ok ? x : { ...x, fix })) };
});
