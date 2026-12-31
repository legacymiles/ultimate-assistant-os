import type { Plan, PlanLimits, Rates, Subscription, TenantSettings, UsageTotals } from "./types";

/** First-run plans. After that the owner edits the saved rows in Admin. */
export const DEFAULT_PLANS: Plan[] = [
  { id: "starter", name: "Starter Line", tagline: "One business number for calls and texts", price_cents: 1900, active: true, sort: 1,
    limits: { numbers: 1, callMinutes: 500, texts: 250, aiMinutes: 0, businessHours: false, textBack: false, ai: false },
    features: ["1 business number", "500 call minutes", "250 texts", "Voicemail", "Call forwarding"] },
  { id: "business", name: "Business", tagline: "Several lines and a shared inbox", price_cents: 3900, active: true, sort: 2,
    limits: { numbers: 3, callMinutes: 2000, texts: 1000, aiMinutes: 0, businessHours: true, textBack: true, ai: false },
    features: ["3 business numbers", "2,000 call minutes", "1,000 texts", "Business hours", "Missed-call text-back", "Shared inbox"] },
  { id: "ai", name: "AI Receptionist", tagline: "Every call answered, day and night", price_cents: 9900, active: true, sort: 3,
    limits: { numbers: 3, callMinutes: 2000, texts: 1000, aiMinutes: 300, businessHours: true, textBack: true, ai: true },
    features: ["Everything in Business", "300 AI minutes", "Call summaries", "Lead capture", "Appointment requests"] },
];

/** Estimates for the margin view. The owner replaces them with the wholesale rates on their contract. */
export const DEFAULT_RATES: Rates = {
  extraNumberCents: 500, callMinuteCents: 3, textCents: 3, aiMinuteCents: 25,
  estNumberCents: 110, estCallMinuteCents: 1, estTextCents: 1, estAiMinuteCents: 9,
  cardPercent: 2.9, cardFixedCents: 30,
};

export const DEFAULT_SETTINGS: TenantSettings = {
  timezone: "America/New_York",
  hours: { 1: { open: "09:00", close: "17:00" }, 2: { open: "09:00", close: "17:00" }, 3: { open: "09:00", close: "17:00" }, 4: { open: "09:00", close: "17:00" }, 5: { open: "09:00", close: "17:00" } },
  greeting: "",
  recordCalls: false,
  textBack: { on: false, body: "Sorry we missed your call. How can we help?" },
  autoReply: { when: "off", body: "Thanks for your text. We will reply when we open." },
  aiOverage: "stop",
  alerts: [],
};

const HOUSE: PlanLimits = { numbers: 100, callMinutes: 1e9, texts: 1e9, aiMinutes: 1e9, businessHours: true, textBack: true, ai: true };

/** past_due keeps working while Stripe retries the card. */
export const isLive = (s: Pick<Subscription, "status"> | null | undefined) =>
  Boolean(s && ["active", "trialing", "past_due"].includes(s.status));

/** What this business may use right now. Null means no paid plan. */
export function limitsFor(house: boolean, sub: Subscription | null, plan: Plan | null): PlanLimits | null {
  if (house) return HOUSE;
  return isLive(sub) && plan ? plan.limits : null;
}

export interface OverageLine { kind: keyof Pick<UsageTotals, "call_minutes" | "texts" | "ai_minutes">; label: string; qty: number; cents: number }

/** Charges above the plan for one period. Whole units, never negative. */
export function overage(u: UsageTotals, l: PlanLimits, r: Rates): OverageLine[] {
  const rows: [OverageLine["kind"], string, number, number][] = [
    ["call_minutes", "Extra call minutes", l.callMinutes, r.callMinuteCents],
    ["texts", "Extra texts", l.texts, r.textCents],
    ["ai_minutes", "Extra AI minutes", l.aiMinutes, r.aiMinuteCents],
  ];
  return rows
    .map(([kind, label, cap, rate]) => {
      const qty = Math.max(0, Math.ceil(u[kind] - cap));
      return { kind, label, qty, cents: Math.round(qty * rate) };
    })
    .filter((x) => x.cents > 0);
}

export function margin(input: { revenueCents: number; charges: number; numbers: number; usage: UsageTotals; rates: Rates }) {
  const { revenueCents, charges, numbers, usage: u, rates: r } = input;
  // provider_cost is dollars as the provider reported them, call and text
  // costs only. AI and number rental are always estimated from the rates.
  const real = u.provider_cost > 0;
  const metered = real ? u.provider_cost * 100 : u.call_minutes * r.estCallMinuteCents + u.texts * r.estTextCents;
  const costCents = Math.round(metered + numbers * r.estNumberCents + u.ai_minutes * r.estAiMinuteCents
    + (revenueCents * r.cardPercent) / 100 + charges * r.cardFixedCents);
  const profitCents = revenueCents - costCents;
  return { costCents, profitCents, percent: revenueCents > 0 ? Math.round((profitCents / revenueCents) * 100) : null, estimated: !real };
}

const int = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null);

/** Admin edits. Returns the clean plan or the reason in plain words. */
export function cleanPlan(raw: unknown): { plan: Plan } | { error: string } {
  const p = (raw ?? {}) as Partial<Plan>;
  const id = String(p.id ?? "").trim();
  if (!/^[a-z0-9-]{2,30}$/.test(id)) return { error: "The plan id needs 2 to 30 letters, numbers or dashes." };
  const name = String(p.name ?? "").trim().slice(0, 40);
  if (!name) return { error: "Give the plan a name." };
  const price_cents = int(p.price_cents, 1_000_000);
  if (price_cents === null) return { error: "The price must be between $0 and $10,000." };
  const l = (p.limits ?? {}) as Partial<PlanLimits>;
  const numbers = int(l.numbers, 1000), callMinutes = int(l.callMinutes, 1e6), texts = int(l.texts, 1e6), aiMinutes = int(l.aiMinutes, 1e6);
  if (numbers === null || callMinutes === null || texts === null || aiMinutes === null) return { error: "Every usage limit must be a number of zero or more." };
  if (numbers < 1) return { error: "A plan needs at least one phone number." };
  return { plan: {
    id, name, tagline: String(p.tagline ?? "").trim().slice(0, 120), price_cents,
    limits: { numbers, callMinutes, texts, aiMinutes, businessHours: Boolean(l.businessHours), textBack: Boolean(l.textBack), ai: Boolean(l.ai) },
    features: (Array.isArray(p.features) ? p.features : []).map((f) => String(f).trim().slice(0, 80)).filter(Boolean).slice(0, 12),
    active: p.active !== false, sort: int(p.sort, 1000) ?? 0,
  } };
}
