import { encodeState } from "@/lib/business-phone/callflow";
import { safeToDial, toE164 } from "@/lib/business-phone/phone";
import { body, HttpError, requireLive, requireTenant, route } from "@/lib/business-phone/server/access";
import { rootDb } from "@/lib/business-phone/server/db";
import { requireResources } from "@/lib/business-phone/server/platform";
import { dial } from "@/lib/business-phone/server/telnyx";
import type { Call, PhoneNumber } from "@/lib/business-phone/types";

export const dynamic = "force-dynamic";

const view = (c: Call) => ({ id: c.id, numberId: c.number_id, direction: c.direction, from: c.from_e164, to: c.to_e164, status: c.status, handledBy: c.handled_by, at: c.started_at, secs: c.duration_secs,
  aiSecs: c.ai_secs, summary: c.summary, transcript: c.transcript, hasRecording: Boolean(c.recording_key), voicemail: c.voicemail, heard: c.heard, textBack: c.text_back });

export const GET = route("calls", async (req: Request) => {
  const s = await requireTenant(), q = new URL(req.url).searchParams, show = q.get("show"), before = q.get("before");
  if (before && Number.isNaN(Date.parse(before))) throw new HttpError(400, "That page of calls does not exist.");
  const eq = { ...(q.get("number") ? { number_id: q.get("number") } : {}), ...(show === "incoming" || show === "outgoing" ? { direction: show } : show === "voicemail" ? { voicemail: true } : show === "ai" ? { handled_by: "ai" } : {}) };
  const calls = await s.db.find<Call>("bp_calls", { eq, ...(show === "missed" ? { in: { status: ["missed", "voicemail"] } } : {}), ...(before ? { lt: { started_at: before } } : {}),
    ...(q.get("q") ? { search: { cols: ["from_e164", "to_e164", "summary"], text: q.get("q")! } } : {}), order: "started_at", limit: 51 });
  return { calls: calls.slice(0, 50).map(view), more: calls.length > 50 };
});

/** Rings the person's own phone first, then connects the customer, who sees the business number. */
export const POST = route("calls", async (req: Request) => {
  const s = await requireTenant(), b = await body(req);
  requireLive(s);
  const n = await s.db.one<PhoneNumber>("bp_numbers", { id: String(b.numberId ?? ""), status: "active" });
  if (!n) throw new HttpError(404, "Choose one of your numbers to call from.");
  const to = toE164(String(b.to ?? "")), mine = toE164(String(b.myPhone ?? s.ringPhone));
  if (!safeToDial(to)) throw new HttpError(400, "That is not a US or Canada number we can call.");
  if (!safeToDial(mine) || mine === n.e164 || mine === to) throw new HttpError(400, "Enter the phone you want us to ring, such as your cell.");
  const { connectionId } = await requireResources();
  const session = `click:${crypto.randomUUID()}`;
  const call = await s.db.insert<Call>("bp_calls", { number_id: n.id, session_id: session, control_id: "", direction: "outgoing", from_e164: n.e164, to_e164: to, flow: "click", status: "ringing", started_at: new Date().toISOString() });
  try {
    const leg = await dial({ to: mine, from: n.e164, connection_id: connectionId, timeout_secs: 30, time_limit_secs: 7200, client_state: encodeState({ s: session, leg: "a", f: "click", to }) });
    await s.db.update("bp_calls", { id: call.id }, { control_id: leg.call_control_id });
  } catch (e) {
    await s.db.update("bp_calls", { id: call.id }, { status: "failed", ended_at: new Date().toISOString() });
    throw e;
  }
  if (mine !== s.ringPhone) await rootDb().update("bp_members", { tenant_id: s.tenant.id, user_id: s.user.id }, { ring_phone: mine });
  return { id: call.id };
});
