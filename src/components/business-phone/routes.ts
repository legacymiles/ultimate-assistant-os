// Where a call to a number goes, in words. The rules are the server's own
// (lib/business-phone/routing.ts); this only says them out loud.

import { to } from "@/lib/business-phone/brand";
import { safeToDial } from "@/lib/business-phone/phone";
import { DEFAULT_ROUTING } from "@/lib/business-phone/routing";
import type { Routing, WeekHours } from "@/lib/business-phone/types";
import type { Desk } from "./callLog";
import { hour, pretty } from "./format";

export type Pick3 = Routing["open"];
export const routingOf = (r: Partial<Routing> | null | undefined): Routing => ({ ...DEFAULT_ROUTING, ...r });

export interface AiState { ready: boolean; why: string; link: { label: string; href: string } | null }
/** Whether the receptionist can take a call on this number right now, and what to do when not. Null while unknown. */
export function aiState(desk: Desk | null, id: string, connected: boolean): AiState | null {
  if (!desk) return null;
  const r = desk.numbers.find((n) => n.id === id)?.receptionist, page = { label: "Open AI Receptionist", href: to("dashboard/receptionist") }, name = r?.config.name || "Your receptionist";
  const no = (why: string, link: AiState["link"] = page): AiState => ({ ready: false, why, link });
  if (!desk.allowed) return no("Your plan does not include the AI receptionist.", { label: "See plans", href: to("dashboard/billing") });
  if (!r) return no("The AI receptionist is not set up on this number yet.");
  if (!r.enabled) return no(`${name} is switched off on this number.`);
  if (desk.minutes.used >= desk.minutes.included && desk.minutes.whenOver === "stop") return no("Your plan’s AI minutes are used up.", { label: "See billing", href: to("dashboard/billing") });
  if (r.state !== "live") return connected ? no(`${name} is saved but not live on the line yet.`) : no(`${name} starts once phone service is connected.`, null);
  return { ready: true, why: "", link: null };
}

/** Where calls meant for the receptionist go while she cannot take them. */
export function insteadOf(desk: Desk | null, id: string, r: Routing, own: string): string {
  const f = desk?.numbers.find((n) => n.id === id)?.receptionist?.config.fallbackNumber || r.forwardTo;
  return safeToDial(f) && f !== own ? `Calls ring ${pretty(f)} instead.` : "Callers leave a voicemail instead.";
}

/** One sentence for one time of day. */
export function sentence(r: Routing, which: "open" | "closed", ai: string, nameOf: (n: string) => string): string {
  const w = r[which];
  if (w === "ai") return `${ai} answers.`;
  if (w === "voicemail" || !r.forwardTo) return "Callers leave a voicemail.";
  return `It rings ${nameOf(r.forwardTo)}. If nobody picks up, ${r.noAnswer === "ai" ? `${ai} answers` : "callers leave a voicemail"}.`;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Monday to Friday, 8 AM to 5 PM: neighbouring days with the same hours share a line. */
export function hoursRows(h: WeekHours): [string, string][] {
  const out: { from: number; to: number; say: string }[] = [];
  for (const d of [1, 2, 3, 4, 5, 6, 0] as const) {
    const x = h[d], say = x ? `${hour(x.open)} to ${hour(x.close)}` : "Closed", last = out[out.length - 1];
    if (last?.say === say) last.to = d; else out.push({ from: d, to: d, say });
  }
  return out.map((g) => [g.from === g.to ? DAYS[g.from] : `${DAYS[g.from]} to ${DAYS[g.to]}`, g.say]);
}
