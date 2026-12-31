import { body, HttpError, requireTenant, route } from "@/lib/business-phone/server/access";

export const dynamic = "force-dynamic";

const words = (v: unknown, n: number, what: string) => { const t = String(v ?? "").trim().slice(0, n); if (!t) throw new HttpError(400, what); return t; };

export const GET = route("admin", async () => ({ tickets: await (await requireTenant()).db.find("bp_tickets", { order: "updated_at", limit: 100 }) }));

export const POST = route("admin", async (req: Request) => {
  const s = await requireTenant(), b = await body(req), at = new Date().toISOString();
  const line = { from: "customer", by: s.user.email, text: words(b.text, 4000, "Write your message."), at };
  if (!b.id) return { ticket: await s.db.insert("bp_tickets", { subject: words(b.subject, 120, "Give your question a subject."), urgent: b.urgent === true, thread: [line] }) };
  const t = await s.db.one("bp_tickets", { id: String(b.id) });
  if (!t) throw new HttpError(404, "That request is not on your account.");
  return { ticket: (await s.db.update("bp_tickets", { id: t.id }, { thread: [...t.thread, line], status: "open", updated_at: at }))[0] };
});
