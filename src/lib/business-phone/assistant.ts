import { safeToDial, toE164 } from "./phone";
import type { AssistantConfig, Tenant, WeekHours } from "./types";

export const DEFAULT_ASSISTANT: AssistantConfig = {
  name: "Riley", voice: "Telnyx.KokoroTTS.af_heart", personality: "Warm, calm and brief", instructions: "", greeting: "", about: "",
  faqs: [], services: [], transfers: [], fallbackNumber: "",
  leads: { on: true, ask: ["name", "reason for calling"] },
  booking: { on: false, rules: "" },
  followUp: { on: false, body: "Thanks for calling. We have your request and will be in touch." },
};

const text = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const list = <T,>(v: unknown, n: number, f: (x: Record<string, unknown>) => T | null): T[] =>
  (Array.isArray(v) ? v : []).slice(0, n).map((x) => f((x ?? {}) as Record<string, unknown>)).filter((x): x is NonNullable<typeof x> => x !== null);

export function cleanAssistant(raw: unknown): { config: AssistantConfig } | { error: string } {
  const c = (raw ?? {}) as Partial<AssistantConfig>;
  const name = text(c.name, 40);
  if (!name) return { error: "Give your receptionist a name." };
  const voice = text(c.voice, 120);
  if (!/^[\w.:-]+$/.test(voice)) return { error: "Choose a voice." };
  let bad = "";
  const transfers = list(c.transfers, 10, (t) => {
    const to = toE164(text(t.to, 30));
    if (!safeToDial(to)) { bad ||= text(t.to, 30) || "blank"; return null; }
    return { name: text(t.name, 40) || "Team", to, when: text(t.when, 200) };
  });
  if (bad) return { error: `The transfer number "${bad}" is not a number we can call.` };
  const fb = text(c.fallbackNumber, 30);
  const fallbackNumber = fb ? toE164(fb) : "";
  if (fb && !safeToDial(fallbackNumber)) return { error: "The fallback number is not a number we can call." };
  return { config: {
    name, voice, personality: text(c.personality, 300), instructions: text(c.instructions, 6000), greeting: text(c.greeting, 500),
    about: text(c.about, 4000),
    faqs: list(c.faqs, 50, (f) => (text(f.q, 1) && text(f.a, 1) ? { q: text(f.q, 300), a: text(f.a, 1000) } : null)),
    services: list(c.services, 50, (s) => (text(s.name, 1) ? { name: text(s.name, 100), detail: text(s.detail, 500) } : null)),
    transfers, fallbackNumber: fallbackNumber ?? "",
    leads: { on: Boolean(c.leads?.on), ask: (c.leads?.ask ?? []).map((x) => text(x, 60)).filter(Boolean).slice(0, 8) },
    booking: { on: Boolean(c.booking?.on), rules: text(c.booking?.rules, 1000) },
    followUp: { on: Boolean(c.followUp?.on), body: text(c.followUp?.body, 300) },
  } };
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function hoursText(h: WeekHours): string {
  return DAYS.map((d, i) => { const x = h[i as 0]; return `${d}: ${x ? `${x.open} to ${x.close}` : "closed"}`; }).join("\n");
}

/** Customer text can hold {{...}}, which Telnyx would treat as a template variable. */
const plain = (s: string) => s.replace(/\{\{|\}\}/g, "");

export function instructionsFor(c: AssistantConfig, tenant: Pick<Tenant, "name" | "settings">): string {
  const tz = tenant.settings.timezone;
  const parts = [
    `You are ${c.name}, the receptionist who answers the phone for ${tenant.name}. ${c.personality}`,
    `It is {{telnyx_current_time_${tz}}}. The caller's number is {{telnyx_end_user_target}}.`,
    "Speak in short sentences and ask one question at a time. If asked whether you are a person, say you are an AI receptionist.",
    "Only state facts written below. If you do not know, say so and offer to take a message. Never ask for card numbers, passwords or Social Security numbers. If someone may be in danger, tell them to hang up and call 911.",
    c.about && `About the business:\n${c.about}`,
    `Opening hours (${tz}):\n${hoursText(tenant.settings.hours)}`,
    c.services.length && `Products and services:\n${c.services.map((s) => `- ${s.name}${s.detail ? `: ${s.detail}` : ""}`).join("\n")}`,
    c.faqs.length && `Common questions:\n${c.faqs.map((f) => `Q: ${f.q}\nA: ${f.a}`).join("\n")}`,
    c.leads.on && `Before the call ends, collect: ${c.leads.ask.join(", ") || "name and reason for calling"}. Then use save_lead.`,
    "When the caller wants to leave word for someone, use take_message.",
    c.booking.on
      ? `When the caller wants an appointment, agree a day and time that follows these rules, then use request_appointment. Say the business will confirm it.\nRules: ${c.booking.rules || "inside opening hours only"}`
      : "You cannot book appointments. Offer to take a message instead.",
    c.transfers.length && `You may transfer the call:\n${c.transfers.map((t) => `- ${t.name}: ${t.when || "when the caller asks for them"}`).join("\n")}`,
    c.instructions && `Instructions from the business:\n${c.instructions}`,
  ];
  // Only our own two template variables survive.
  return parts.filter(Boolean).map((p, i) => (i === 1 ? String(p) : plain(String(p)))).join("\n\n");
}

export function greetingFor(c: AssistantConfig, tenant: Pick<Tenant, "name" | "settings">): string {
  const hello = plain(c.greeting) || `${tenant.name}, this is ${c.name}. How can I help?`;
  return tenant.settings.recordCalls ? `This call may be recorded. ${hello}` : hello;
}

export type ToolName = "save_lead" | "take_message" | "request_appointment";
const tool = (origin: string, name: ToolName, description: string, properties: Record<string, string>, required: string[]) => ({
  type: "webhook", timeout_ms: 8000,
  webhook: {
    name, description, method: "POST", url: `${origin}/api/business-phone/webhooks/telnyx/tool`,
    body_parameters: { type: "object", properties: Object.fromEntries(Object.entries(properties).map(([k, d]) => [k, { type: "string", description: d }])), required },
    // Set by us, never by the model or the caller.
    preset_body_fields: { tool: name, called: "{{telnyx_agent_target}}", caller: "{{telnyx_end_user_target}}", call: "{{call_control_id}}" },
  },
});

/** The body for POST /v2/ai/assistants. One assistant per number, so nothing is shared between customers. */
export function assistantPayload(c: AssistantConfig, tenant: Tenant, numberE164: string, origin: string, opts: { model?: string; insightGroupId?: string } = {}) {
  const tools: unknown[] = [
    { type: "hangup", hangup: { description: "End the call after saying goodbye." } },
    tool(origin, "take_message", "Save a message for the business.", { name: "Caller's name", message: "The message", for_whom: "Who it is for" }, ["message"]),
  ];
  if (c.leads.on) tools.push(tool(origin, "save_lead", "Save the caller's details.", { name: "Caller's name", email: "Email if given", reason: "Why they called", details: "Anything else they were asked for" }, ["reason"]));
  if (c.booking.on) tools.push(tool(origin, "request_appointment", "Save an appointment request.", { name: "Caller's name", date: "Date as YYYY-MM-DD", time: "Time as HH:MM, 24 hour", reason: "What it is for", address: "Address if needed" }, ["name", "date", "time"]));
  if (c.transfers.length) tools.push({ type: "transfer", transfer: { from: numberE164, targets: c.transfers.map((t) => ({ name: t.name, to: t.to })) } });
  return {
    name: `${tenant.name.slice(0, 60)} ${numberE164}`,
    instructions: instructionsFor(c, tenant), greeting: greetingFor(c, tenant), tools,
    ...(opts.model ? { model: opts.model } : {}),
    voice_settings: { voice: c.voice },
    enabled_features: ["telephony"],
    telephony_settings: {
      time_limit_secs: 1200, user_idle_timeout_secs: 60, conversation_ended_full_history: true,
      // We record ourselves, and only when the business turned it on.
      recording_settings: { enabled: false },
      ...(c.fallbackNumber ? { fallback_destination: c.fallbackNumber } : {}),
    },
    ...(opts.insightGroupId ? { insight_settings: { insight_group_id: opts.insightGroupId } } : {}),
  };
}
