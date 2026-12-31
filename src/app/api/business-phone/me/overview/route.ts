import { requireTenant, route } from "@/lib/business-phone/server/access";
import { monthStart, periodStart, usageBetween } from "@/lib/business-phone/server/billing";
import { findAll } from "@/lib/business-phone/server/db";
import type { Call } from "@/lib/business-phone/types";

export const dynamic = "force-dynamic";

export const GET = route("calls", async () => {
  const s = await requireTenant(), from = monthStart();
  const [numbers, calls, messages, usage, requests, unread] = await Promise.all([
    s.db.find("bp_numbers", { eq: { status: "active" } }),
    findAll<Call>(s.db, "bp_calls", { gte: { started_at: from } }),
    findAll(s.db, "bp_messages", { gte: { created_at: from } }).then((l) => l.filter((m) => m.kind !== "alert")),
    usageBetween(s.tenant.id, periodStart(s.sub)),
    s.db.find("bp_requests", { eq: { status: "new" }, order: "created_at", limit: 20 }),
    s.db.find("bp_messages", { eq: { read: false } }),
  ]);
  const count = (f: (c: Call) => boolean) => calls.filter(f).length;
  const recent = [
    ...calls.map((c) => ({ kind: "call" as const, id: c.id, at: c.started_at, who: c.direction === "incoming" ? c.from_e164 : c.to_e164, direction: c.direction, status: c.status, handledBy: c.handled_by, secs: c.duration_secs, summary: c.summary, voicemail: c.voicemail, hasRecording: Boolean(c.recording_key) })),
    ...messages.map((m) => ({ kind: "text" as const, id: m.id as string, at: m.created_at as string, who: m.contact_e164 as string, direction: m.direction, status: m.status, body: String(m.body).slice(0, 120) })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 12);
  return {
    since: from, activeNumbers: numbers.length, unreadTexts: unread.length, requests, recent, limits: s.limits,
    calls: { total: calls.length, missed: count((c) => c.status === "missed" || c.status === "voicemail"), incoming: count((c) => c.direction === "incoming"), outgoing: count((c) => c.direction === "outgoing"), ai: count((c) => c.handled_by === "ai") },
    texts: messages.length,
    // One entry per call: the page groups them into days in the shop's own time zone.
    timeline: calls.map((c) => ({ at: c.started_at, ai: c.handled_by === "ai", missed: c.direction === "incoming" && (c.status === "missed" || c.status === "voicemail") })),
    people: (await s.db.find("bp_contacts", { limit: 1000, order: "updated_at" })).filter((p) => p.name).map((p) => ({ e164: p.e164, name: p.name })),
    usage: { since: periodStart(s.sub), callMinutes: usage.call_minutes, texts: usage.texts, aiMinutes: usage.ai_minutes },
  };
});
