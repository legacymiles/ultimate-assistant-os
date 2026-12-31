import { toE164 } from "@/lib/business-phone/phone";
import { body, HttpError, requireLive, requireTenant, route } from "@/lib/business-phone/server/access";
import type { Row } from "@/lib/business-phone/server/db";
import { send } from "@/lib/business-phone/server/messages";
import type { PhoneNumber } from "@/lib/business-phone/types";

export const dynamic = "force-dynamic";

const view = (m: Row) => ({ id: m.id, numberId: m.number_id, direction: m.direction, body: m.body, media: m.media, status: m.status, error: m.error, kind: m.kind, at: m.created_at });

export const GET = route("texts", async (req: Request) => {
  const s = await requireTenant(), q = new URL(req.url).searchParams, typed = q.get("with");
  if (typed) {
    const who = toE164(typed);
    if (!who) throw new HttpError(400, "That is not a phone number.");
    const list = await s.db.find("bp_messages", { eq: { contact_e164: who }, order: "created_at", limit: 200 });
    if (list.some((m) => m.read === false)) await s.db.update("bp_messages", { contact_e164: who, read: false }, { read: true });
    return { contact: await s.db.one("bp_contacts", { e164: who }), messages: list.filter((m) => m.kind !== "alert").reverse().map(view) };
  }
  const text = q.get("q")?.trim();
  const list = await s.db.find("bp_messages", { order: "created_at", limit: 1000, ...(text ? { search: { cols: ["body", "contact_e164"], text } } : {}) });
  const threads = new Map<string, { with: string; last: ReturnType<typeof view>; unread: number }>();
  for (const m of list) {
    if (m.kind === "alert") continue;
    const t = threads.get(m.contact_e164) ?? { with: m.contact_e164, last: view(m), unread: 0 };
    if (m.read === false) t.unread++;
    threads.set(m.contact_e164, t);
  }
  const people = threads.size ? await s.db.find("bp_contacts", { in: { e164: [...threads.keys()].slice(0, 200) } }) : [];
  return { threads: [...threads.values()].slice(0, 200).map((t) => ({ ...t, name: people.find((p) => p.e164 === t.with)?.name ?? "" })) };
});

export const POST = route("texts", async (req: Request) => {
  const s = await requireTenant(), b = await body(req);
  requireLive(s);
  const n = await s.db.one<PhoneNumber>("bp_numbers", { id: String(b.numberId ?? ""), status: "active" });
  if (!n) throw new HttpError(404, "Choose one of your numbers to text from.");
  const to = toE164(String(b.to ?? ""));
  if (!to) throw new HttpError(400, "That is not a US or Canada number we can text.");
  return { message: view(await send(s.tenant, n, to, String(b.text ?? ""))) };
});
