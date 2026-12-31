// What each phone event does. Pure: event + saved call in, commands + changes
// out. The server runs the commands (server/webhooks.ts). Telnyx may repeat or
// reorder events, so every step reads the saved call before acting.

import type { Route } from "./routing";
import type { Call, TranscriptLine } from "./types";

export interface LegState { s: string; leg: "a" | "b"; f: "ai" | "forward" | "voicemail" | "click"; to?: string; a?: string }
export const encodeState = (s: LegState) => Buffer.from(JSON.stringify(s)).toString("base64");
export function decodeState(raw: unknown): LegState | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const s = JSON.parse(Buffer.from(raw, "base64").toString("utf8")) as LegState;
    return typeof s?.s === "string" && (s.leg === "a" || s.leg === "b") ? s : null;
  } catch { return null; }
}

export interface Command { control: string; action: string; body: Record<string, unknown> }

const cmd = (control: string, action: string, body: Record<string, unknown> = {}): Command => ({ control, action, body });

export const VOICE = "Telnyx.KokoroTTS.af_heart";

export function answerFor(route: Route, control: string, session: string): Command[] {
  if (route.flow === "rejected") return [cmd(control, "reject", { cause: "USER_BUSY" })];
  const state: LegState = { s: session, leg: "a", f: route.flow, ...(route.flow === "forward" ? { to: route.to } : {}) };
  return [cmd(control, "answer", { client_state: encodeState(state) })];
}

export interface FlowContext { business: string; number: string; greeting: string; aiGreeting: string; assistantId: string | null; record: boolean }

export function voicemailCommands(control: string, session: string, ctx: FlowContext): Command[] {
  return [cmd(control, "speak", {
    payload: ctx.greeting || `You have reached ${ctx.business}. Please leave a message after the tone.`, voice: VOICE,
    client_state: encodeState({ s: session, leg: "a", f: "voicemail" }),
  })];
}

export function forwardCommands(control: string, session: string, to: string, from: string, f: LegState["f"] = "forward"): Command[] {
  return [cmd(control, "transfer", {
    to, from, timeout_secs: 25, time_limit_secs: 7200,
    target_leg_client_state: encodeState({ s: session, leg: "b", f, a: control }),
  })];
}

/** Our leg was picked up: start whatever this call is for. */
export function onAnswered(state: LegState, control: string, ctx: FlowContext): Command[] {
  if (state.leg === "b") return [];
  if (state.f === "ai" && ctx.assistantId) {
    return [
      ...(ctx.record ? [cmd(control, "record_start", { format: "mp3", channels: "dual", client_state: encodeState(state) })] : []),
      cmd(control, "ai_assistant_start", { assistant: { id: ctx.assistantId, greeting: ctx.aiGreeting }, client_state: encodeState(state) }),
    ];
  }
  if ((state.f === "forward" || state.f === "click") && state.to) return forwardCommands(control, state.s, state.to, ctx.number, state.f);
  return voicemailCommands(control, state.s, ctx);
}

export const recordVoicemail = (control: string, state: LegState): Command[] => [
  cmd(control, "record_start", { format: "mp3", channels: "single", play_beep: true, max_length: 180, timeout_secs: 6, client_state: encodeState(state) }),
];

/** The person we forwarded to did not pick up. */
export function onTargetHangup(state: LegState, call: Call, ctx: FlowContext, receptionist = false): Command[] {
  if (state.leg !== "b" || !state.a || call.ended_at) return [];
  if (call.bridged || state.f === "click") return [cmd(state.a, "hangup")];
  if (receptionist) return onAnswered({ s: state.s, leg: "a", f: "ai" }, state.a, ctx);
  return voicemailCommands(state.a, state.s, ctx);
}

interface RawMessage { role?: string; content?: unknown; text?: unknown; timestamp?: string; tool_calls?: { function?: { name?: string } }[] }

export function transcriptOf(messages: unknown): TranscriptLine[] {
  return (Array.isArray(messages) ? (messages as RawMessage[]) : [])
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role === "user" ? ("caller" as const) : ("receptionist" as const), text: String(m.content ?? m.text ?? "").trim(), at: m.timestamp }))
    .filter((l) => l.text);
}

/** A finished conversation leaves the line open and billed, unless the call was handed to a person. */
export function onConversationEnded(messages: unknown, call: Call): Command[] {
  const handedOver = call.bridged || (Array.isArray(messages) ? (messages as RawMessage[]) : [])
    .some((m) => m.tool_calls?.some((t) => /transfer/i.test(t.function?.name ?? "")));
  return handedOver || call.ended_at ? [] : [cmd(call.control_id, "hangup")];
}

export function finalStatus(call: Call): Call["status"] {
  if (call.handled_by) return "completed";
  if (call.voicemail) return "voicemail";
  if (call.direction === "outgoing") return "failed";
  return "missed";
}

export const minutes = (secs: number) => (secs > 0 ? Math.ceil(secs / 60) : 0);
