import { body, HttpError, requireLive, requireTenant, route } from "@/lib/business-phone/server/access";
import type { Row } from "@/lib/business-phone/server/db";
import { send } from "@/lib/business-phone/server/messages";
import type { PhoneNumber } from "@/lib/business-phone/types";

export const dynamic = "force-dynamic";

const view = ({ id, kind, contact_e164, data, status, created_at }: Row) => ({ id, kind, from: contact_e164, data, status, at: created_at });

/** Leads, messages and appointment requests the receptionist took. */
export const GET = route("receptionist", async () => ({ requests: (await (await requireTenant()).db.find("bp_requests", { order: "created_at", limit: 200 })).map(view) }));

/** status: new, confirmed or done. With `text`, the caller is told first, so "confirmed" is never shown for a text that failed. */
export const PATCH = route("receptionist", async (req: Request) => {
  const s = await requireTenant(), b = await body(req), status = String(b.status ?? ""), text = String(b.text ?? "").trim();
  if (!["new", "confirmed", "done"].includes(status)) throw new HttpError(400, "Choose new, confirmed or done.");
  const r = await s.db.one("bp_requests", { id: String(b.id ?? "") });
  if (!r) throw new HttpError(404, "That request is not on your account.");
  if (text) {
    requireLive(s);
    if (!r.contact_e164) throw new HttpError(400, "This caller's number was hidden, so they cannot be texted.");
    const n = await s.db.one<PhoneNumber>("bp_numbers", { id: String(b.numberId ?? ""), status: "active" });
    if (!n) throw new HttpError(404, "Choose one of your numbers to text from.");
    await send(s.tenant, n, r.contact_e164, text);
  }
  return { request: view((await s.db.update("bp_requests", { id: r.id }, { status }))[0]) };
});
