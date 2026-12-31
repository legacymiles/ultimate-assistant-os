import { body, HttpError, requireTenant, route } from "@/lib/business-phone/server/access";

export const dynamic = "force-dynamic";

export const PATCH = route("calls", async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const s = await requireTenant(), heard = (await body(req)).heard === true;
  if (!(await s.db.update("bp_calls", { id: (await params).id }, { heard })).length) throw new HttpError(404, "That call is not on your account.");
});
