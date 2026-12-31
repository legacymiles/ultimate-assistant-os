import { overage } from "@/lib/business-phone/plans";
import { body, HttpError, requireTenant, route } from "@/lib/business-phone/server/access";
import { changePlan, invoices, periodStart, portalUrl, setCancel, stripeReady, usageBetween } from "@/lib/business-phone/server/billing";
import { plans, rates } from "@/lib/business-phone/server/platform";

export const dynamic = "force-dynamic";

export const GET = route("billing", async () => {
  const s = await requireTenant("admin");
  const [all, r, u, list, numbers] = await Promise.all([plans(), rates(), usageBetween(s.tenant.id, periodStart(s.sub)), invoices(s), s.db.find("bp_numbers", { eq: { status: "active" } })]);
  const extra = s.limits ? Math.max(0, numbers.length - s.limits.numbers) : 0;
  return { connected: stripeReady(), house: s.tenant.house, plans: all, plan: s.plan, invoices: list, limits: s.limits,
    subscription: s.sub && { status: s.sub.status, periodStart: s.sub.period_start, periodEnd: s.sub.period_end, canceling: s.sub.cancel_at_period_end, priceCents: s.sub.price_cents },
    usage: { callMinutes: u.call_minutes, texts: u.texts, aiMinutes: u.ai_minutes }, extraNumbers: { count: extra, cents: extra * r.extraNumberCents },
    extraCharges: s.limits && !s.tenant.house ? overage(u, s.limits, r) : [] };
});

export const POST = route("billing", async (req: Request) => {
  const s = await requireTenant("owner"), b = await body(req);
  switch (b.action) {
    case "portal": return { url: await portalUrl(s) };
    case "change": await changePlan(s, String(b.plan ?? "")); return { ok: true };
    case "cancel": await setCancel(s, true); return { ok: true };
    case "resume": await setCancel(s, false); return { ok: true };
    default: throw new HttpError(400, "That billing action does not exist.");
  }
});
