import { safeToDial, toE164 } from "./phone";
import type { Alert, DayHours, PlanLimits, Routing, TenantSettings, WeekHours } from "./types";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const text = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
type Result<K extends string, T> = Record<K, T> | { error: string };

export function cleanSettings(raw: unknown, was: TenantSettings): Result<"settings", TenantSettings> {
  const r = (raw ?? {}) as Partial<TenantSettings>;
  const timezone = r.timezone === undefined ? was.timezone : text(r.timezone, 60);
  try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }); } catch { return { error: "Choose a time zone from the list." }; }
  let hours = was.hours;
  if (r.hours !== undefined) {
    hours = {} as WeekHours;
    for (const d of [0, 1, 2, 3, 4, 5, 6] as const) {
      const x = (r.hours as Record<number, DayHours | null> | null)?.[d];
      if (!x) continue;
      if (!HHMM.test(x.open) || !HHMM.test(x.close) || x.open === x.close) return { error: "Each open day needs an opening and a closing time that differ." };
      hours[d] = { open: x.open, close: x.close };
    }
  }
  const textBack = r.textBack ? { on: Boolean(r.textBack.on), body: text(r.textBack.body, 300) } : was.textBack;
  if (textBack.on && !textBack.body) return { error: "Write the text that goes to people you missed." };
  const when = r.autoReply?.when;
  const autoReply = r.autoReply ? { when: when === "after_hours" || when === "always" ? when : ("off" as const), body: text(r.autoReply.body, 300) } : was.autoReply;
  if (autoReply.when !== "off" && !autoReply.body) return { error: "Write the automatic reply." };
  let alerts = was.alerts;
  if (r.alerts !== undefined) {
    alerts = [];
    for (const x of (Array.isArray(r.alerts) ? r.alerts : []).slice(0, 20) as Partial<Alert>[]) {
      const typed = text(x?.to, 120), phone = toE164(typed), to = /^\S+@\S+\.\S+$/.test(typed) ? typed.toLowerCase() : safeToDial(phone) ? phone : "";
      if (!text(x?.name, 60)) return { error: "Each person who gets alerts needs a name." };
      if (!to) return { error: `"${typed}" is not an email address or a phone number we can text.` };
      if (alerts.some((a) => a.to === to)) return { error: `${typed} is on the alert list twice.` };
      const on = (x.on ?? {}) as Partial<Alert["on"]>;
      alerts.push({ name: text(x.name, 60), to, on: { missed: on.missed === true, voicemail: on.voicemail === true, ai: on.ai === true, appointment: on.appointment === true } });
    }
  }
  return { settings: {
    timezone, hours, textBack, autoReply,
    greeting: r.greeting === undefined ? was.greeting : text(r.greeting, 500),
    recordCalls: r.recordCalls === undefined ? was.recordCalls : r.recordCalls === true,
    alerts,
    aiOverage: r.aiOverage === undefined ? was.aiOverage : r.aiOverage === "charge" ? "charge" : "stop",
  } };
}

export function cleanRouting(raw: unknown, own: string, limits: PlanLimits): Result<"routing", Routing> {
  const r = (raw ?? {}) as Partial<Routing>;
  const pick = (v: unknown): Routing["open"] => (v === "ai" || v === "forward" ? v : "voicemail");
  const open = pick(r.open), closed = pick(r.closed);
  const noAnswer = r.noAnswer === "ai" ? ("ai" as const) : ("voicemail" as const);
  if ((open === "ai" || closed === "ai" || noAnswer === "ai") && !limits.ai) return { error: "The AI receptionist is on the AI Receptionist plan." };
  const typed = text(r.forwardTo, 30), forwardTo = typed ? toE164(typed) : "";
  if (typed && !safeToDial(forwardTo)) return { error: "The forwarding number is not a number we can call." };
  if ((open === "forward" || closed === "forward") && !forwardTo) return { error: "Enter the number to forward calls to." };
  if (forwardTo === own) return { error: "A number cannot forward to itself." };
  return { routing: { open, closed, forwardTo: forwardTo ?? "", noAnswer, greeting: text(r.greeting, 500) } };
}
