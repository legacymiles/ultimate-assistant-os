import { toE164 } from "@/lib/business-phone/phone";
import { body, HttpError, requireTenant, route } from "@/lib/business-phone/server/access";
import { Conflict } from "@/lib/business-phone/server/db";

export const dynamic = "force-dynamic";

export const GET = route("texts", async (req: Request) => {
  const s = await requireTenant(), q = new URL(req.url).searchParams, id = q.get("id");
  if (id) {
    const contact = await s.db.one("bp_contacts", { id });
    if (!contact) throw new HttpError(404, "That contact is not on your account.");
    const [from, to, texts, requests] = await Promise.all([
      s.db.find("bp_calls", { eq: { from_e164: contact.e164 }, order: "started_at", limit: 50 }), s.db.find("bp_calls", { eq: { to_e164: contact.e164 }, order: "started_at", limit: 50 }),
      s.db.find("bp_messages", { eq: { contact_e164: contact.e164 }, order: "created_at", limit: 50 }), s.db.find("bp_requests", { eq: { contact_e164: contact.e164 }, order: "created_at", limit: 50 })]);
    return { contact, requests,
      calls: [...from, ...to].map((c) => ({ id: c.id, direction: c.direction, status: c.status, at: c.started_at, secs: c.duration_secs, summary: c.summary })).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
      texts: texts.filter((m) => m.kind !== "alert").map((m) => ({ id: m.id, direction: m.direction, kind: m.kind, body: m.body, at: m.created_at })) };
  }
  const text = q.get("q")?.trim();
  return { contacts: await s.db.find("bp_contacts", { ...(q.get("show") === "stopped" ? { eq: { opted_out: true } } : {}), ...(text ? { search: { cols: ["name", "e164", "email", "notes"], text } } : {}), order: "updated_at", limit: 500 }) };
});

const fields = (b: Record<string, unknown>) => {
  const out: Record<string, string> = {};
  for (const [k, n] of [["name", 80], ["email", 120], ["notes", 4000]] as const) if (b[k] !== undefined) out[k] = String(b[k]).trim().slice(0, n);
  if (out.email && !/^\S+@\S+\.\S+$/.test(out.email)) throw new HttpError(400, "That email address does not look right.");
  return out;
};

export const POST = route("texts", async (req: Request) => {
  const s = await requireTenant(), b = await body(req), e164 = toE164(String(b.number ?? ""));
  if (!e164) throw new HttpError(400, "Enter a US or Canada phone number.");
  try { return { contact: await s.db.insert("bp_contacts", { e164, ...fields(b) }) }; }
  catch (e) { if (e instanceof Conflict) throw new HttpError(409, "You already have a contact with that number."); throw e; }
});

export const PATCH = route("texts", async (req: Request) => {
  const s = await requireTenant(), b = await body(req);
  const [contact] = await s.db.update("bp_contacts", { id: String(b.id ?? "") }, { ...fields(b), updated_at: new Date().toISOString() });
  if (!contact) throw new HttpError(404, "That contact is not on your account.");
  return { contact };
});

export const DELETE = route("texts", async (req: Request) => {
  const s = await requireTenant("admin"), c = await s.db.one("bp_contacts", { id: String((await body(req)).id ?? "") });
  if (!c) throw new HttpError(404, "That contact is not on your account.");
  if (c.opted_out) throw new HttpError(409, "This person replied STOP. Keep the contact so they are never texted again.");
  await s.db.remove("bp_contacts", { id: c.id });
});
