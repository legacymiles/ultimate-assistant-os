import { safeToDial } from "./phone";
import type { Assistant, PlanLimits, PhoneNumber, Routing, Tenant, WeekHours } from "./types";

export const DEFAULT_ROUTING: Routing = { open: "voicemail", closed: "voicemail", forwardTo: "", noAnswer: "voicemail", greeting: "" };

/** Day and minute in the business's own time zone, daylight saving included. */
export function localTime(now: Date, timezone: string): { day: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")), minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

const mins = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

export function isOpen(hours: WeekHours, timezone: string, now: Date): boolean {
  const { day, minute } = localTime(now, timezone);
  const today = hours[day as 0];
  if (today) {
    const a = mins(today.open), b = mins(today.close);
    if (a < b ? minute >= a && minute < b : minute >= a) return true;
  }
  // A night shift that opened yesterday and closes this morning.
  const before = hours[((day + 6) % 7) as 0];
  return Boolean(before && mins(before.open) >= mins(before.close) && minute < mins(before.close));
}

export type Route =
  | { flow: "ai"; assistantId: string }
  | { flow: "forward"; to: string }
  | { flow: "voicemail" }
  | { flow: "rejected"; why: string };

export interface RouteInput {
  tenant: Tenant; number: PhoneNumber; assistant: Assistant | null;
  limits: PlanLimits | null; aiMinutesUsed: number; now: Date;
}

/** The receptionist's id when she can take a call right now, else null. */
export function readyAssistant({ tenant, assistant, limits, aiMinutesUsed }: Pick<RouteInput, "tenant" | "assistant" | "limits" | "aiMinutesUsed">): string | null {
  const minutesLeft = limits && (aiMinutesUsed < limits.aiMinutes || tenant.settings.aiOverage === "charge");
  return limits?.ai && minutesLeft && assistant?.enabled && assistant.sync_status === "live" ? assistant.telnyx_assistant_id : null;
}

/** Where an incoming call goes. A choice that cannot work steps down; it never drops the caller. */
export function routeCall({ tenant, number, assistant, limits, aiMinutesUsed, now }: RouteInput): Route {
  if (tenant.status !== "active") return { flow: "rejected", why: "account suspended" };
  if (!limits) return { flow: "rejected", why: "no active plan" };
  const r = { ...DEFAULT_ROUTING, ...number.routing };
  const open = !limits.businessHours || isOpen(tenant.settings.hours, tenant.settings.timezone, now);
  const want = open ? r.open : r.closed;
  if (want === "ai") {
    const assistantId = readyAssistant({ tenant, assistant, limits, aiMinutesUsed });
    if (assistantId) return { flow: "ai", assistantId };
    const fallback = assistant?.config.fallbackNumber || r.forwardTo;
    return safeToDial(fallback) && fallback !== number.e164 ? { flow: "forward", to: fallback } : { flow: "voicemail" };
  }
  // Forwarding a number to itself would loop until the call limit.
  if (want === "forward" && safeToDial(r.forwardTo) && r.forwardTo !== number.e164) return { flow: "forward", to: r.forwardTo };
  return { flow: "voicemail" };
}
