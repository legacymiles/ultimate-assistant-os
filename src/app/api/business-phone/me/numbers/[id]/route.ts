import { cleanRouting } from "@/lib/business-phone/settings";
import { body, HttpError, requireLive, requireTenant, route } from "@/lib/business-phone/server/access";
import { release } from "@/lib/business-phone/server/provision";
import type { PhoneNumber } from "@/lib/business-phone/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route("numbers", async (req: Request, { params }: Ctx) => {
  const s = await requireTenant("admin"), limits = requireLive(s), { id } = await params, b = await body(req);
  const n = await s.db.one<PhoneNumber>("bp_numbers", { id, status: "active" });
  if (!n) throw new HttpError(404, "That number is not on your account.");
  const patch: Record<string, unknown> = {};
  if (b.label !== undefined) patch.label = String(b.label).trim().slice(0, 60);
  if (b.assignedTo !== undefined) patch.assigned_to = String(b.assignedTo).trim().slice(0, 60);
  if (b.routing !== undefined) {
    const r = cleanRouting(b.routing, n.e164, limits);
    if ("error" in r) throw new HttpError(400, r.error);
    patch.routing = r.routing;
  }
  if (!Object.keys(patch).length) throw new HttpError(400, "There was nothing to change.");
  const [x] = await s.db.update<PhoneNumber>("bp_numbers", { id: n.id }, patch);
  return { number: { id: x.id, label: x.label, assignedTo: x.assigned_to, routing: x.routing } };
});

export const DELETE = route("numbers", async (req: Request, { params }: Ctx) => {
  const s = await requireTenant("owner");
  await release(s, (await params).id, String((await body(req)).lastFour ?? ""));
});
