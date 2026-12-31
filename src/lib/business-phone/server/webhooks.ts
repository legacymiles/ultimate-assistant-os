// Events from Telnyx. The route has already checked the signature.

import "server-only";
import path from "node:path";
import { createHash } from "node:crypto";
import { putBlob } from "@/lib/server/blobStore";
import { greetingFor } from "../assistant";
import { answerFor, decodeState, finalStatus, minutes, onAnswered, onConversationEnded, onTargetHangup, recordVoicemail, transcriptOf, voicemailCommands, type Command, type FlowContext, type LegState } from "../callflow";
import { consentWord, pretty, toE164 } from "../phone";
import { isOpen, readyAssistant, routeCall } from "../routing";
import type { Assistant, Call, NumberOrder, PhoneNumber, Tenant } from "../types";
import { account, withDefaults } from "./access";
import { periodStart, usageBetween } from "./billing";
import { Conflict, rootDb, tenantDb, type Row } from "./db";
import { alertTeam } from "./alerts";
import { sendAuto, touchContact } from "./messages";
import { log, logError } from "./platform";
import { finish } from "./provision";
import { callAction, TelnyxError } from "./telnyx";

export const BUCKET = "business-phone";
export const BLOBS = path.join(process.cwd(), ".data", "business-phone", "blobs");

/** True when this delivery should be worked. A repeat of finished work is not. */
export async function claim(provider: "telnyx" | "stripe", id: string, type: string): Promise<boolean> {
  const key = `${provider}:${id}`, at = new Date().toISOString();
  try { await rootDb().insert("bp_webhook_events", { id: key, provider, type, status: "processing" }); return true; }
  catch (e) { if (!(e instanceof Conflict)) throw e; }
  const had = await rootDb().one("bp_webhook_events", { id: key });
  if (!had || had.status === "done" || had.status === "ignored") return false;
  if (had.status === "processing" && Date.now() - Date.parse(had.updated_at) < 60_000) return false;
  return (await rootDb().update("bp_webhook_events", { id: key, status: had.status, attempts: had.attempts }, { status: "processing", attempts: had.attempts + 1, updated_at: at })).length > 0;
}
export const settleEvent = (provider: string, id: string, patch: Row) => rootDb().update("bp_webhook_events", { id: `${provider}:${id}` }, { ...patch, updated_at: new Date().toISOString() });

export async function use(tenant_id: string, kind: "call_minutes" | "texts" | "ai_minutes" | "provider_cost", source_id: string, qty: number) {
  if (!(qty > 0)) return;
  await rootDb().insert("bp_usage", { tenant_id, kind, source_id, qty }).catch((e) => { if (!(e instanceof Conflict)) throw e; });
}

interface Loaded { tenant: Tenant; number: PhoneNumber; assistant: Assistant | null; ctx: FlowContext }
async function load(number: PhoneNumber): Promise<Loaded> {
  const row = await rootDb().one<Tenant>("bp_tenants", { id: number.tenant_id });
  if (!row) throw new Error(`Number ${number.id} has no business.`);
  const tenant = withDefaults(row);
  const assistant = await tenantDb(tenant.id).one<Assistant>("bp_assistants", { number_id: number.id });
  return { tenant, number, assistant, ctx: {
    business: tenant.name, number: number.e164, greeting: number.routing?.greeting || tenant.settings.greeting,
    aiGreeting: assistant ? greetingFor(assistant.config, tenant) : "", assistantId: assistant?.telnyx_assistant_id ?? null, record: tenant.settings.recordCalls,
  } };
}
const byE164 = (e164: string) => rootDb().one<PhoneNumber>("bp_numbers", { e164, status: "active" });
const byCall = async (c: Call) => { const n = c.number_id && (await rootDb().one<PhoneNumber>("bp_numbers", { id: c.number_id })); return n ? load(n) : null; };

/** The caller may hang up between an event and our answer to it. That is normal, not a fault. */
const callOver = (e: unknown) => e instanceof TelnyxError && (e.status === 404 || e.status === 422);
async function run(cmds: Command[], eventId: string) {
  for (const c of cmds) {
    try { await callAction(c.control, c.action, { ...c.body, command_id: `${eventId}:${c.action}` }); }
    catch (e) { if (callOver(e) && c.action !== "ai_assistant_start") return; throw e; }
  }
}

export async function handleTelnyx(ev: { id: string; event_type: string; payload: Row }): Promise<{ tenantId: string | null; ours: boolean }> {
  const p = ev.payload ?? {}, type = ev.event_type;
  if (type.startsWith("call.")) return onCall(ev.id, type, p);
  if (type.startsWith("message.")) return onMessage(type, p);
  if (type.startsWith("number_order.")) {
    // Orders placed by hand at Telnyx carry their own reference. A database failure is thrown, so the event is sent again.
    const ref = String(p.customer_reference ?? ""), o = /^[0-9a-f-]{36}$/i.test(ref) ? await rootDb().one<NumberOrder>("bp_number_orders", { id: ref }) : null;
    if (o?.status === "ordered") await finish(o);
    return { tenantId: o?.tenant_id ?? null, ours: Boolean(o) };
  }
  return { tenantId: null, ours: false };
}

async function onCall(eventId: string, type: string, p: Row): Promise<{ tenantId: string | null; ours: boolean }> {
  const state = decodeState(p.client_state), session = state?.s ?? String(p.call_session_id ?? ""), control = String(p.call_control_id ?? "");
  if (type === "call.initiated" && p.direction === "incoming" && !state) return onRing(eventId, p, session, control);

  const call = await rootDb().one<Call>("bp_calls", { session_id: session });
  if (!call) return { tenantId: null, ours: false };
  const db = tenantDb(call.tenant_id), mine = { tenantId: call.tenant_id, ours: true };
  const patch = async (x: Partial<Call>) => { Object.assign(call, x); await db.update("bp_calls", { id: call.id }, x); };

  switch (type) {
    case "call.answered": {
      if (state?.leg === "b" || !state) return mine;
      const l = await byCall(call);
      if (!l || call.ended_at) return mine;
      await patch({ status: "in_progress", control_id: control });
      if (state.f === "ai") await startReceptionist(eventId, onAnswered(state, control, l.ctx), call, control, l.ctx);
      else await run(onAnswered(state, control, l.ctx), eventId);
      return mine;
    }
    case "call.bridged": await patch({ bridged: true, handled_by: call.handled_by || "person" }); return mine;
    case "call.speak.ended": if (state?.f === "voicemail" && !call.ended_at) await run(recordVoicemail(control, state), eventId); return mine;
    case "call.recording.saved": await onRecording(eventId, p, call, state); return mine;
    case "call.conversation.ended": {
      const lines = transcriptOf(p.messages), secs = Number(p.duration_sec) || 0;
      await patch({ ai_secs: secs, conversation_id: p.conversation_id ?? null, ...(lines.length ? { transcript: lines } : {}) });
      await use(call.tenant_id, "ai_minutes", call.id, minutes(secs));
      await run(onConversationEnded(p.messages, call), eventId);
      const l = await byCall(call), f = l?.assistant?.config.followUp;
      if (l && f?.on && call.direction === "incoming") await sendAuto(l.tenant, l.number, call.from_e164, f.body, "follow_up");
      if (l && call.direction === "incoming") await alertTeam(l.tenant, l.number, "ai", `${l.assistant?.config.name ?? "Your receptionist"} took a call from ${pretty(call.from_e164)}.`);
      return mine;
    }
    case "call.conversation_insights.generated": {
      const r = (p.results as { result?: unknown }[] | undefined)?.[0]?.result;
      if (r) await patch({ summary: (typeof r === "string" ? r : JSON.stringify(r)).slice(0, 4000) });
      return mine;
    }
    case "call.cost": await use(call.tenant_id, "provider_cost", `call:${p.call_leg_id ?? eventId}`, Number(p.total_cost)); return mine;
    case "call.hangup": await onHangup(eventId, p, call, state, control); return mine;
    default: return mine;
  }
}

async function aiMinutes(tenant: Tenant) {
  const { sub, limits } = await account(tenant);
  return { limits, aiMinutesUsed: limits?.ai ? (await usageBetween(tenant.id, periodStart(sub))).ai_minutes : 0 };
}
const receptionistReady = async (l: Loaded) => Boolean(readyAssistant({ tenant: l.tenant, assistant: l.assistant, ...(await aiMinutes(l.tenant)) }));

/** If she cannot start, the caller still gets somewhere to speak. */
async function startReceptionist(eventId: string, cmds: Command[], call: Call, control: string, ctx: FlowContext) {
  const save = (x: Partial<Call>) => tenantDb(call.tenant_id).update("bp_calls", { id: call.id }, x);
  try { await run(cmds, eventId); await save({ flow: "ai", handled_by: "ai" }); }
  catch (e) {
    await log("error", "receptionist", `${ctx.number}: the receptionist did not start (${e instanceof Error ? e.message : e}). The caller went to voicemail.`, call.tenant_id);
    await save({ flow: "voicemail" });
    await run(voicemailCommands(control, call.session_id, ctx), eventId);
  }
}

async function onRing(eventId: string, p: Row, session: string, control: string) {
  const number = await byE164(String(p.to));
  if (!number) return { tenantId: null, ours: false };
  const { tenant, assistant } = await load(number);
  const r = routeCall({ tenant, number, assistant, ...(await aiMinutes(tenant)), now: new Date() });
  const from = toE164(String(p.from)) ?? String(p.from ?? "Unknown");
  const db = tenantDb(tenant.id);
  try { await db.insert("bp_calls", { number_id: number.id, session_id: session, control_id: control, direction: "incoming", from_e164: from, to_e164: number.e164, flow: r.flow, status: "ringing", started_at: p.start_time ?? new Date().toISOString() }); }
  catch (e) { if (!(e instanceof Conflict)) throw e; }
  if (toE164(from)) await touchContact(tenant.id, from);
  if (r.flow === "rejected") await log("warn", "calls", `A call to ${number.e164} was turned away: ${r.why}.`, tenant.id);
  await run(answerFor(r, control, session), eventId);
  return { tenantId: tenant.id, ours: true };
}

async function onHangup(eventId: string, p: Row, call: Call, state: LegState | null, control: string) {
  if (state?.leg === "b") {
    const l = await byCall(call);
    if (!l) return;
    const missed = state.f === "forward" && state.a && !call.bridged && !call.ended_at;
    if (missed && l.number.routing?.noAnswer === "ai" && (await receptionistReady(l))) await startReceptionist(eventId, onTargetHangup(state, call, l.ctx, true), call, state.a!, l.ctx);
    else await run(onTargetHangup(state, call, l.ctx), eventId);
    return;
  }
  // The other leg of a transfer the receptionist made carries no state of ours.
  if (call.control_id && control !== call.control_id) return;
  const ended = p.end_time ?? p.occurred_at ?? new Date().toISOString();
  const secs = Math.max(0, Math.round((Date.parse(ended) - Date.parse(p.start_time ?? call.started_at)) / 1000)) || 0;
  const status = finalStatus(call);
  const [done] = await tenantDb(call.tenant_id).update<Call>("bp_calls", { id: call.id, ended_at: null }, { ended_at: ended, duration_secs: secs, status });
  // Recorded even on a repeat, in case the first try stopped halfway.
  if (status !== "missed" && status !== "failed") await use(call.tenant_id, "call_minutes", call.id, minutes(secs));
  if (!done || call.direction !== "incoming" || call.flow === "rejected" || (status !== "missed" && status !== "voicemail")) return;
  const l = await byCall(call);
  // A message left behind sends its own alert when the recording lands.
  if (l && status === "missed") await alertTeam(l.tenant, l.number, "missed", `Missed call from ${pretty(call.from_e164)}.`);
  if (!l?.tenant.settings.textBack.on || !(await account(l.tenant)).limits?.textBack) return;
  const text_back = await sendAuto(l.tenant, l.number, call.from_e164, l.tenant.settings.textBack.body, "text_back");
  if (text_back) await tenantDb(call.tenant_id).update("bp_calls", { id: call.id }, { text_back });
}

async function onRecording(eventId: string, p: Row, call: Call, state: LegState | null) {
  const url = String(p.recording_urls?.mp3 ?? "");
  if (!url.startsWith("https://")) throw new Error("The recording arrived without a link.");
  // The provider's link expires, so the audio is copied into private storage now.
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`The recording could not be fetched (${res.status}).`);
  const key = `${call.tenant_id}/${call.id}.mp3`;
  if (!(await putBlob(BUCKET, key, BLOBS, Buffer.from(await res.arrayBuffer()), "audio/mpeg"))) throw new Error("The recording could not be saved.");
  const vm = state?.f === "voicemail" && !call.handled_by;
  await tenantDb(call.tenant_id).update("bp_calls", { id: call.id }, { recording_key: key, ...(vm ? { voicemail: true, ...(call.ended_at ? { status: "voicemail" } : {}) } : {}) });
  if (vm && call.ended_at) await use(call.tenant_id, "call_minutes", call.id, minutes(call.duration_secs));
  if (vm) { const l = await byCall(call); if (l) await alertTeam(l.tenant, l.number, "voicemail", `New voicemail from ${pretty(call.from_e164)}.`, "/dashboard/voicemail"); }
  if (vm && !call.ended_at) await run([{ control: call.control_id, action: "hangup", body: {} }], eventId);
}

async function onMessage(type: string, p: Row): Promise<{ tenantId: string | null; ours: boolean }> {
  const id = String(p.id ?? "");
  if (type !== "message.received") {
    const m = await rootDb().one("bp_messages", { telnyx_id: id });
    if (!m) {
      const n = await byE164(String(p.from?.phone_number ?? ""));
      if (n) throw new Error("This delivery report arrived before its text was saved."); // Telnyx sends it again
      return { tenantId: null, ours: false };
    }
    const status = String(p.to?.[0]?.status ?? type.split(".")[1]);
    const final = ["delivered", "delivery_failed", "sending_failed", "delivery_unconfirmed"];
    if (!final.includes(m.status)) await tenantDb(m.tenant_id).update("bp_messages", { id: m.id }, { status, error: p.errors?.[0]?.detail ?? p.errors?.[0]?.title ?? null });
    if (type === "message.finalized") {
      if (status !== "sending_failed") await use(m.tenant_id, "texts", id, Number(p.parts) || 1);
      await use(m.tenant_id, "provider_cost", `text:${id}`, Number(p.cost?.amount));
    }
    return { tenantId: m.tenant_id, ours: true };
  }
  const number = await byE164(String(p.to?.[0]?.phone_number ?? "")), from = String(p.from?.phone_number ?? "");
  if (!number || !from) return { tenantId: null, ours: false };
  const { tenant } = await load(number), text = String(p.text ?? ""), word = consentWord(text);
  await touchContact(tenant.id, from, word === "stop" || word === "start" ? { opted_out: word === "stop" } : {});
  const media = (Array.isArray(p.media) ? p.media : []).map((m: Row) => ({ url: m.url, type: m.content_type }));
  try { await tenantDb(tenant.id).insert("bp_messages", { number_id: number.id, contact_e164: from, direction: "incoming", body: text, media, status: "received", read: false, telnyx_id: id }); }
  catch (e) { if (!(e instanceof Conflict)) throw e; }
  await use(tenant.id, "texts", id, Number(p.parts) || 1);
  await use(tenant.id, "provider_cost", `text:${id}`, Number(p.cost?.amount));
  const a = tenant.settings.autoReply;
  const due = a.when === "always" || (a.when === "after_hours" && !isOpen(tenant.settings.hours, tenant.settings.timezone, new Date()));
  if (word === "help" && tenant.status === "active") await sendAuto(tenant, number, from, `${tenant.name}: call ${pretty(number.e164)} for help. Reply STOP to stop texts. Message and data rates may apply.`, "help");
  if (due && !word && tenant.status === "active" && (await account(tenant)).limits) await sendAuto(tenant, number, from, a.body, "auto_reply");
  return { tenantId: tenant.id, ours: true };
}

/** The receptionist saves something mid-call. Telnyx signs these the same way. */
export async function handleTool(b: Row): Promise<{ result: string }> {
  const number = await byE164(String(b.called ?? ""));
  const kind = ({ save_lead: "lead", take_message: "message", request_appointment: "appointment" } as Record<string, string>)[String(b.tool)];
  if (!number || !kind) return { result: "This could not be saved. Offer to have someone call back." };
  const s = (v: unknown, n = 300) => String(v ?? "").trim().slice(0, n);
  const data = Object.fromEntries(["name", "email", "reason", "details", "message", "for_whom", "date", "time", "address"].map((k) => [k, s(b[k], k === "message" || k === "details" ? 2000 : 300)]).filter(([, v]) => v));
  if (kind === "appointment" && !(/^\d{4}-\d{2}-\d{2}$/.test(data.date ?? "") && /^\d{2}:\d{2}$/.test(data.time ?? ""))) return { result: "Ask for the day and the time again, then retry." };
  const from = toE164(s(b.caller)) ?? "";
  const source_id = createHash("sha256").update(JSON.stringify([b.call, kind, data])).digest("hex");
  const db = tenantDb(number.tenant_id);
  const fresh = await db.insert("bp_requests", { kind, source_id, contact_e164: from, data }).catch((e) => { if (!(e instanceof Conflict)) throw e; return null; });
  if (fresh && kind === "appointment") { const { tenant } = await load(number); await alertTeam(tenant, number, "appointment", `${data.name || pretty(from) || "A caller"} asked for ${data.date} at ${data.time}.`, "/dashboard"); }
  if (from) {
    const c = await touchContact(number.tenant_id, from);
    // Fills blanks only: what a person typed about a contact is never replaced.
    const fill = { ...(!c.name && data.name ? { name: data.name } : {}), ...(!c.email && data.email ? { email: data.email } : {}) };
    if (Object.keys(fill).length) await db.update("bp_contacts", { e164: from }, fill);
  }
  return { result: kind === "appointment" ? "Saved. Tell the caller the business will confirm it." : "Saved." };
}

/** Claim, work, record. A failure answers 500 so the sender tries again. */
export async function receive(provider: "telnyx" | "stripe", id: string, type: string, work: () => Promise<{ tenantId: string | null; ours: boolean }>): Promise<Response> {
  if (!(await claim(provider, id, type))) {
    const s = (await rootDb().one("bp_webhook_events", { id: `${provider}:${id}` }))?.status;
    // Still being worked elsewhere: ask for it again in case that worker dies.
    return s === "done" || s === "ignored" ? Response.json({ repeat: true }) : Response.json({ busy: true }, { status: 503 });
  }
  try {
    const r = await work();
    await settleEvent(provider, id, { status: r.ours ? "done" : "ignored", tenant_id: r.tenantId, error: null });
    return Response.json({ received: true });
  } catch (e) {
    await settleEvent(provider, id, { status: "failed", error: (e instanceof Error ? e.message : String(e)).slice(0, 500) });
    await logError("webhooks", e);
    return Response.json({ error: "Not processed. Send it again." }, { status: 500 });
  }
}
