import { toE164 } from "@/lib/business-phone/phone";
import { body, HttpError, requireTenant, route } from "@/lib/business-phone/server/access";
import { buyNumber } from "@/lib/business-phone/server/provision";
import type { NumberOrder, PhoneNumber } from "@/lib/business-phone/types";

export const dynamic = "force-dynamic";

// Wholesale cost and provider ids stay on the server.
const order = (o: NumberOrder) => ({ id: o.id, e164: o.e164, type: o.number_type, status: o.status, error: o.status === "failed" ? o.error : null, at: o.created_at });

export const GET = route("numbers", async (req: Request) => {
  const s = await requireTenant(), id = new URL(req.url).searchParams.get("order");
  const [numbers, orders, one] = await Promise.all([
    s.db.find<PhoneNumber>("bp_numbers", { eq: { status: "active" }, order: "created_at", asc: true }),
    s.db.find<NumberOrder>("bp_number_orders", { in: { status: ["queued", "ordering", "ordered", "failed"] }, order: "created_at", limit: 20 }),
    id ? s.db.one<NumberOrder>("bp_number_orders", { id }) : null,
  ]);
  return { included: s.limits?.numbers ?? 0, orders: orders.map(order), order: one && order(one),
    numbers: numbers.map((n) => ({ id: n.id, e164: n.e164, type: n.number_type, label: n.label, assignedTo: n.assigned_to, routing: n.routing, since: n.created_at })) };
});

export const POST = route("numbers", async (req: Request) => {
  const s = await requireTenant("admin"), b = await body(req), e164 = toE164(String(b.number ?? ""));
  if (!e164) throw new HttpError(400, "Choose a phone number first.");
  return { order: order(await buyNumber(s, e164, b.type === "toll_free" ? "toll_free" : "local", b.acceptExtra === true)) };
});
