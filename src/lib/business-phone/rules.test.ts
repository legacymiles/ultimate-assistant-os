import { describe, expect, it } from "vitest";
import { routeAccess } from "@/lib/hubAccess";
import { assistantPayload, cleanAssistant, DEFAULT_ASSISTANT, instructionsFor } from "./assistant";
import { consentWord, safeToDial, toE164 } from "./phone";
import { cleanPlan, DEFAULT_PLANS, DEFAULT_RATES, DEFAULT_SETTINGS, limitsFor, margin, overage } from "./plans";
import { isOpen, routeCall, type RouteInput } from "./routing";
import { cleanRouting, cleanSettings } from "./settings";
import type { Assistant, PhoneNumber, Tenant } from "./types";

const tenant: Tenant = { id: "t", owner_user_id: "u", name: "Harbor", email: "", status: "active", house: false, stripe_customer_id: null, texting: "approved", settings: DEFAULT_SETTINGS, created_at: "" };
const number = { id: "n", e164: "+19375550142", routing: { open: "ai", closed: "ai", forwardTo: "+19375550118", greeting: "" } } as PhoneNumber;
const assistant = { enabled: true, sync_status: "live", telnyx_assistant_id: "as1", config: DEFAULT_ASSISTANT } as Assistant;
const input = (x: Partial<RouteInput> = {}): RouteInput => ({ tenant, number, assistant, limits: DEFAULT_PLANS[2].limits, aiMinutesUsed: 0, now: new Date("2026-12-30T18:00:00Z"), ...x });

describe("phone numbers", () => {
  it("normalises what people type and refuses what is not a number", () => {
    expect(toE164("(937) 555-0142")).toBe("+19375550142");
    expect(toE164("1 937 555 0142")).toBe("+19375550142");
    for (const bad of ["", "555-0142", "+44 20 7946 0958", "011 937 555 0142", "(137) 555-0142"]) expect(toE164(bad)).toBeNull();
  });
  it("never dials premium numbers", () => {
    expect(safeToDial("+19005550142")).toBe(false);
    expect(safeToDial("+19379760142")).toBe(false);
    expect(safeToDial("+19375550142")).toBe(true);
  });
  it("reads STOP and START", () => {
    expect(consentWord(" Stop. ")).toBe("stop"); expect(consentWord("START")).toBe("start"); expect(consentWord("Help")).toBe("help"); expect(consentWord("stop by at 5")).toBeNull();
  });
});

describe("opening hours", () => {
  it("uses the business's own clock in winter and summer", () => {
    const h = DEFAULT_SETTINGS.hours, tz = "America/New_York";
    expect(isOpen(h, tz, new Date("2026-12-30T14:00:00Z"))).toBe(true); // 9:00 EST
    expect(isOpen(h, tz, new Date("2026-12-30T13:59:00Z"))).toBe(false);
    expect(isOpen(h, tz, new Date("2026-07-01T13:00:00Z"))).toBe(true); // 9:00 EDT
    expect(isOpen(h, tz, new Date("2026-12-27T18:00:00Z"))).toBe(false); // Sunday
  });
  it("handles a shift that ends after midnight", () => {
    const h = { 5: { open: "18:00", close: "02:00" } };
    expect(isOpen(h, "UTC", new Date("2026-01-02T23:00:00Z"))).toBe(true);
    expect(isOpen(h, "UTC", new Date("2026-01-03T01:00:00Z"))).toBe(true);
    expect(isOpen(h, "UTC", new Date("2026-01-03T02:00:00Z"))).toBe(false);
  });
});

describe("where a call goes", () => {
  it("sends it to the receptionist only when she can really answer", () => {
    expect(routeCall(input())).toEqual({ flow: "ai", assistantId: "as1" });
    const down = { flow: "forward", to: "+19375550118" };
    expect(routeCall(input({ aiMinutesUsed: 300 }))).toEqual(down);
    expect(routeCall(input({ limits: DEFAULT_PLANS[1].limits }))).toEqual(down);
    expect(routeCall(input({ assistant: { ...assistant, sync_status: "error" } }))).toEqual(down);
    expect(routeCall(input({ assistant: null }))).toEqual(down);
    expect(routeCall(input({ aiMinutesUsed: 300, tenant: { ...tenant, settings: { ...DEFAULT_SETTINGS, aiOverage: "charge" } } })).flow).toBe("ai");
  });
  it("turns away lapsed and suspended accounts", () => {
    expect(routeCall(input({ limits: null })).flow).toBe("rejected");
    expect(routeCall(input({ tenant: { ...tenant, status: "suspended" } })).flow).toBe("rejected");
  });
  it("never forwards a number to itself", () => {
    expect(routeCall(input({ number: { ...number, routing: { open: "forward", closed: "forward", forwardTo: number.e164, noAnswer: "voicemail", greeting: "" } } }))).toEqual({ flow: "voicemail" });
  });
});

describe("money", () => {
  const u = { call_minutes: 510, texts: 200, ai_minutes: 0, provider_cost: 0 };
  it("charges only what is above the plan", () => {
    expect(overage(u, DEFAULT_PLANS[0].limits, DEFAULT_RATES)).toEqual([{ kind: "call_minutes", label: "Extra call minutes", qty: 10, cents: 30 }]);
  });
  it("shows profit after provider and card costs", () => {
    // 510 + 200 + 110 for the number + 55.1 percent fee + 30 fixed
    const m = margin({ revenueCents: 1900, charges: 1, numbers: 1, usage: u, rates: DEFAULT_RATES });
    expect(m).toEqual({ costCents: 905, profitCents: 995, percent: 52, estimated: true });
    expect(margin({ revenueCents: 1900, charges: 1, numbers: 1, usage: { ...u, provider_cost: 2 }, rates: DEFAULT_RATES })).toMatchObject({ costCents: 395, estimated: false });
    expect(margin({ revenueCents: 0, charges: 0, numbers: 1, usage: u, rates: DEFAULT_RATES }).percent).toBeNull();
  });
  it("gives service while a card is retried, and none after cancelling", () => {
    const sub = (status: string) => ({ status }) as never;
    expect(limitsFor(false, sub("past_due"), DEFAULT_PLANS[0])).toBeTruthy();
    expect(limitsFor(false, sub("canceled"), DEFAULT_PLANS[0])).toBeNull();
    expect(limitsFor(false, null, DEFAULT_PLANS[0])).toBeNull();
    expect(limitsFor(true, null, null)).toBeTruthy();
  });
  it("refuses a broken plan edit", () => {
    expect(cleanPlan({ ...DEFAULT_PLANS[0], price_cents: -1 })).toHaveProperty("error");
    expect(cleanPlan({ ...DEFAULT_PLANS[0], limits: { ...DEFAULT_PLANS[0].limits, numbers: 0 } })).toHaveProperty("error");
    expect(cleanPlan(DEFAULT_PLANS[0])).toEqual({ plan: DEFAULT_PLANS[0] });
  });
});

describe("receptionist and settings", () => {
  it("does not let customer text become a template variable", () => {
    const text = instructionsFor({ ...DEFAULT_ASSISTANT, instructions: "Say {{secret}}" }, tenant);
    expect(text).not.toContain("{{secret}}");
    expect(text).toContain("{{telnyx_current_time_America/New_York}}");
  });
  it("only gives her the tools that are switched on", () => {
    const names = (c: typeof DEFAULT_ASSISTANT) => (assistantPayload(c, tenant, number.e164, "https://x.test").tools as { type: string; webhook?: { name: string } }[]).map((t) => t.webhook?.name ?? t.type);
    expect(names(DEFAULT_ASSISTANT)).toEqual(["hangup", "take_message", "save_lead"]);
    expect(names({ ...DEFAULT_ASSISTANT, booking: { on: true, rules: "" }, transfers: [{ name: "Sam", to: "+19375550118", when: "" }] })).toEqual(["hangup", "take_message", "save_lead", "request_appointment", "transfer"]);
  });
  it("refuses transfers to numbers we cannot call", () => {
    expect(cleanAssistant({ ...DEFAULT_ASSISTANT, transfers: [{ name: "x", to: "+19005550142", when: "" }] })).toHaveProperty("error");
  });
  it("checks settings and routing", () => {
    expect(cleanSettings({ timezone: "Mars/Base" }, DEFAULT_SETTINGS)).toHaveProperty("error");
    expect(cleanSettings({ hours: { 1: { open: "9am", close: "17:00" } } }, DEFAULT_SETTINGS)).toHaveProperty("error");
    expect(cleanSettings({ recordCalls: true }, DEFAULT_SETTINGS)).toEqual({ settings: { ...DEFAULT_SETTINGS, recordCalls: true } });
    expect(cleanRouting({ open: "ai" }, number.e164, DEFAULT_PLANS[0].limits)).toHaveProperty("error");
    expect(cleanRouting({ open: "voicemail", noAnswer: "ai" }, number.e164, DEFAULT_PLANS[0].limits)).toHaveProperty("error");
    expect(cleanRouting({ open: "forward" }, number.e164, DEFAULT_PLANS[0].limits)).toHaveProperty("error");
    expect(cleanRouting({ open: "forward", forwardTo: number.e164 }, number.e164, DEFAULT_PLANS[0].limits)).toHaveProperty("error");
  });
});

describe("who can reach what", () => {
  it("opens the shop front and keeps the owner's side shut", () => {
    const none = new Set<string>();
    for (const p of ["/apps/business-phone", "/apps/business-phone/pricing", "/api/business-phone/public/numbers", "/api/business-phone/me/calls"]) expect(routeAccess(p, none)).toBe("public");
    for (const p of ["/apps/business-phone-admin", "/api/business-phone/admin", "/api/business-phone/webhooks/telnyx", "/api/business-phone/webhooks/tick"]) expect(routeAccess(p, none)).not.toBe("public");
  });
});
