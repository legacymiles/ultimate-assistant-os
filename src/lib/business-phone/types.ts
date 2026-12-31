// Legacy Line: shapes shared by the server, the pages and the tests.
// Field names match the bp_* columns, so a row needs no mapping layer.

export type NumberType = "local" | "toll_free";
export type Role = "owner" | "admin" | "agent";

export interface DayHours { open: string; close: string }
/** Sunday is 0. A missing or null day is closed. */
export type WeekHours = Partial<Record<0 | 1 | 2 | 3 | 4 | 5 | 6, DayHours | null>>;

export type AlertEvent = "missed" | "voicemail" | "ai" | "appointment";
export interface Alert { name: string; to: string; on: Record<AlertEvent, boolean> }

export type Texting = "not_started" | "submitted" | "approved" | "rejected";

export interface TenantSettings {
  timezone: string;
  hours: WeekHours;
  greeting: string;
  recordCalls: boolean;
  textBack: { on: boolean; body: string };
  autoReply: { when: "off" | "after_hours" | "always"; body: string };
  /** What happens when the plan's included AI minutes run out. */
  aiOverage: "stop" | "charge";
  /** People told when something happens. `to` is an email address or a +1 number. */
  alerts: Alert[];
}

export interface Tenant {
  id: string; owner_user_id: string; name: string; email: string;
  status: "active" | "suspended"; house: boolean;
  stripe_customer_id: string | null; texting: Texting; settings: TenantSettings; created_at: string;
}

export interface PlanLimits {
  numbers: number; callMinutes: number; texts: number; aiMinutes: number;
  businessHours: boolean; textBack: boolean; ai: boolean;
}
export interface Plan {
  id: string; name: string; tagline: string; price_cents: number;
  limits: PlanLimits; features: string[]; active: boolean; sort: number;
}

export interface Rates {
  /** What the customer pays, in cents. */
  extraNumberCents: number; callMinuteCents: number; textCents: number; aiMinuteCents: number;
  /** What the provider is estimated to charge, in cents, until real costs arrive. */
  estNumberCents: number; estCallMinuteCents: number; estTextCents: number; estAiMinuteCents: number;
  /** Card processing: percent plus a fixed fee. */
  cardPercent: number; cardFixedCents: number;
}

export interface Subscription {
  tenant_id: string; plan_id: string; status: string; price_cents: number; stripe_subscription_id: string | null;
  period_start: string | null; period_end: string | null; cancel_at_period_end: boolean;
}

export type OrderStatus = "awaiting_payment" | "queued" | "ordering" | "ordered" | "active" | "failed" | "canceled";
export interface NumberOrder {
  id: string; tenant_id: string; e164: string; number_type: NumberType; status: OrderStatus;
  telnyx_order_id: string | null; stripe_session_id: string | null; monthly_cost: number;
  error: string | null; attempts: number; created_at: string; updated_at: string;
}

export interface Routing {
  /** Who gets the call during open hours, and who gets it after. */
  open: "ai" | "forward" | "voicemail";
  closed: "ai" | "forward" | "voicemail";
  forwardTo: string;
  /** Who takes over when the forwarded phone is not picked up. */
  noAnswer: "ai" | "voicemail";
  greeting: string;
}
export interface PhoneNumber {
  id: string; tenant_id: string; e164: string; telnyx_id: string | null; number_type: NumberType;
  label: string; assigned_to: string; status: "active" | "released"; routing: Routing;
  monthly_cost: number; created_at: string;
}

export interface TranscriptLine { role: "caller" | "receptionist"; text: string; at?: string }
export type CallFlow = "ai" | "forward" | "voicemail" | "click" | "rejected";
export interface Call {
  id: string; tenant_id: string; number_id: string | null; session_id: string; control_id: string;
  direction: "incoming" | "outgoing"; from_e164: string; to_e164: string; flow: CallFlow;
  status: "ringing" | "in_progress" | "completed" | "missed" | "voicemail" | "failed";
  handled_by: "" | "ai" | "person"; bridged: boolean; started_at: string; ended_at: string | null;
  duration_secs: number; ai_secs: number; conversation_id: string | null; transcript: TranscriptLine[];
  summary: string; recording_key: string | null; voicemail: boolean; heard: boolean; text_back: string;
}

export interface AssistantConfig {
  name: string; voice: string; personality: string; instructions: string; greeting: string;
  about: string;
  faqs: { q: string; a: string }[];
  services: { name: string; detail: string }[];
  transfers: { name: string; to: string; when: string }[];
  fallbackNumber: string;
  leads: { on: boolean; ask: string[] };
  booking: { on: boolean; rules: string };
  /** Text the caller a confirmation after the call. */
  followUp: { on: boolean; body: string };
}
export interface Assistant {
  id: string; tenant_id: string; number_id: string; enabled: boolean; config: AssistantConfig;
  telnyx_assistant_id: string | null; sync_status: "draft" | "live" | "error"; sync_error: string | null;
}

export interface UsageTotals { call_minutes: number; texts: number; ai_minutes: number; provider_cost: number }
