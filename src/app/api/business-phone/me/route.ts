import { safeToDial, toE164 } from "@/lib/business-phone/phone";
import { body, caller, createTenant, HttpError, requireTenant, requireUser, route } from "@/lib/business-phone/server/access";
import { stripeReady } from "@/lib/business-phone/server/billing";
import { rootDb, SetupError } from "@/lib/business-phone/server/db";
import { mailReady } from "@/lib/business-phone/server/mail";
import { phoneReady } from "@/lib/business-phone/server/platform";

export const dynamic = "force-dynamic";

export const GET = route("setup", async () => {
  const user = await caller();
  if (!user) return { signedIn: false };
  const who = { signedIn: true, email: user.email, admin: user.admin };
  try {
    const { tenant, role, ringPhone, plan, sub, limits, db } = await requireTenant();
    const [unread, unheard] = await Promise.all([db.find("bp_messages", { eq: { read: false } }), db.find("bp_calls", { eq: { voicemail: true, heard: false } })]);
    return { ...who, role, ringPhone, plan, limits, badges: { messages: new Set(unread.map((m) => m.contact_e164)).size, voicemail: unheard.length },
      connected: { phone: await phoneReady(), cards: stripeReady(), email: mailReady() }, business: { id: tenant.id, name: tenant.name, email: tenant.email, status: tenant.status, house: tenant.house, texting: tenant.texting, settings: tenant.settings },
      subscription: sub && { status: sub.status, periodEnd: sub.period_end, canceling: sub.cancel_at_period_end } };
  } catch (e) {
    if (e instanceof HttpError && e.code === "no_business") return { ...who, business: null };
    // Without its tables nothing works, and the owner still has to reach the page that says how to add them.
    if (e instanceof SetupError && user.admin) return { ...who, business: null, setup: e.message };
    throw e;
  }
});

export const POST = route("setup", async (req: Request) => {
  const user = await requireUser();
  const t = await createTenant(user, String((await body(req)).name ?? ""));
  return { business: { id: t.id, name: t.name } };
});

/** The phone we ring first when this person presses Call. */
export const PATCH = route("setup", async (req: Request) => {
  const s = await requireTenant(), typed = String((await body(req)).ringPhone ?? "").trim(), phone = toE164(typed);
  if (typed && !safeToDial(phone)) throw new HttpError(400, "Enter a US or Canada phone number.");
  await rootDb().update("bp_members", { tenant_id: s.tenant.id, user_id: s.user.id }, { ring_phone: typed ? phone : "" });
  return { ringPhone: typed ? phone : "" };
});
