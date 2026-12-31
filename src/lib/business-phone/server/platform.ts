// Settings the owner controls, the Telnyx resources the platform needs, and the system log.

import "server-only";
import { reportServer } from "@/lib/site-errors/store";
import { DEFAULT_PLANS, DEFAULT_RATES } from "../plans";
import type { Plan, Rates } from "../types";
import { HttpError } from "./access";
import { Conflict, rootDb, type Row } from "./db";
import { NotConnected, telnyx, telnyxReady, telnyxSigned } from "./telnyx";

export async function readConfig<T extends Row>(id: string, fallback: T): Promise<T> {
  const row = await rootDb().one<{ data: T }>("bp_config", { id });
  return row ? { ...fallback, ...row.data } : fallback;
}
export async function writeConfig(id: string, data: Row): Promise<void> {
  const patch = { data, updated_at: new Date().toISOString() };
  if ((await rootDb().update("bp_config", { id }, patch)).length) return;
  try { await rootDb().insert("bp_config", { id, data }); }
  catch (e) { if (!(e instanceof Conflict)) throw e; await rootDb().update("bp_config", { id }, patch); }
}

export const rates = () => readConfig<Rates & Row>("rates", { ...DEFAULT_RATES });

export async function plans(includeHidden = false): Promise<Plan[]> {
  let rows = await rootDb().find<Plan>("bp_plans", { order: "sort", asc: true });
  if (!rows.length) {
    for (const p of DEFAULT_PLANS) await rootDb().insert("bp_plans", { ...p }).catch((e) => { if (!(e instanceof Conflict)) throw e; });
    rows = await rootDb().find<Plan>("bp_plans", { order: "sort", asc: true });
  }
  return includeHidden ? rows : rows.filter((p) => p.active);
}

export type Area = "numbers" | "calls" | "texts" | "receptionist" | "billing" | "webhooks" | "admin" | "setup";
export async function log(level: "info" | "warn" | "error", area: Area, message: string, tenant_id: string | null = null): Promise<void> {
  try { await rootDb().insert("bp_logs", { level, area, message: message.slice(0, 1000), tenant_id }); }
  catch (e) { console.error("[business-phone] log failed", e); }
}
/** A failure someone must see: the system log in Admin and the site error log. */
export async function logError(area: Area, err: unknown, tenant_id: string | null = null): Promise<void> {
  await log("error", area, err instanceof Error ? err.message : String(err), tenant_id);
  await reportServer(err, `business-phone/${area}`).catch((e) => console.error("[business-phone] report failed", e));
}

export function siteOrigin(): string {
  const v = (process.env.BUSINESS_PHONE_ORIGIN ?? process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(v) ? v : "";
}

export interface Resources extends Row { connectionId: string; messagingProfileId: string; voiceProfileId: string; origin: string }
const NONE: Resources = { connectionId: "", messagingProfileId: "", voiceProfileId: "", origin: "" };
export const resources = () => readConfig<Resources>("telnyx", { ...NONE });

/** True when calls and texts can really happen. */
export async function phoneReady(): Promise<boolean> { const r = await resources(); return telnyxReady() && Boolean(r.connectionId && r.messagingProfileId); }

/** The ids a purchase or a text needs, or a plain reason why not. */
export async function requireResources(): Promise<Resources> {
  if (!telnyxReady()) throw new NotConnected();
  const r = await resources();
  if (!r.connectionId || !r.messagingProfileId) throw new NotConnected("The phone network setup in Admin");
  return r;
}

/**
 * One press in Admin: makes the outbound profile, the call application and the
 * texting profile in the owner's Telnyx account and points them here. Each id
 * is saved as soon as it exists, so pressing again after a failure carries on.
 */
export async function setupTelnyx(): Promise<Resources> {
  const origin = siteOrigin();
  if (!telnyxReady()) throw new NotConnected();
  if (!telnyxSigned()) throw new HttpError(400, "Add TELNYX_PUBLIC_KEY first. Without it no call or text event can be trusted.");
  if (!origin.startsWith("https://")) throw new HttpError(400, "Set BUSINESS_PHONE_ORIGIN to this site's https address first.");
  const r = await resources();
  const hook = `${origin}/api/business-phone/webhooks/telnyx`;
  const save = async (patch: Partial<Resources>) => { Object.assign(r, patch); await writeConfig("telnyx", r); };
  if (!r.voiceProfileId) {
    // A daily ceiling, so a stolen login cannot run up an open-ended bill.
    const v = await telnyx<{ data: { id: string } }>("POST", "/outbound_voice_profiles", { name: "Business phone platform", traffic_type: "conversational", service_plan: "global", whitelisted_destinations: ["US", "CA"], daily_spend_limit: "50.00", daily_spend_limit_enabled: true });
    await save({ voiceProfileId: v.data.id });
  }
  const app = { application_name: "Business phone platform", webhook_event_url: hook, webhook_api_version: "2", call_cost_in_webhooks: true, outbound: { outbound_voice_profile_id: r.voiceProfileId } };
  if (!r.connectionId) await save({ connectionId: (await telnyx<{ data: { id: string } }>("POST", "/call_control_applications", app)).data.id });
  else await telnyx("PATCH", `/call_control_applications/${r.connectionId}`, app);
  const profile = { name: "Business phone platform", enabled: true, webhook_url: hook, webhook_api_version: "2", whitelisted_destinations: ["US", "CA"] };
  if (!r.messagingProfileId) await save({ messagingProfileId: (await telnyx<{ data: { id: string } }>("POST", "/messaging_profiles", profile)).data.id });
  else await telnyx("PATCH", `/messaging_profiles/${r.messagingProfileId}`, profile);
  await save({ origin });
  await log("info", "setup", "Telnyx call and texting profiles are connected to this site.");
  return r;
}
