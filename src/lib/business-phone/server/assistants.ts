// Saving a receptionist: our row first, then the live copy at Telnyx. The row
// says honestly whether the live copy matches.

import "server-only";
import { assistantPayload, cleanAssistant, DEFAULT_ASSISTANT } from "../assistant";
import type { Assistant, AssistantConfig, PhoneNumber, Tenant } from "../types";
import { HttpError, requireLive, type Session } from "./access";
import { Conflict, tenantDb } from "./db";
import { logError, siteOrigin } from "./platform";
import { saveAssistant, telnyxReady } from "./telnyx";

async function sync(tenant: Tenant, number: PhoneNumber, a: Assistant): Promise<Assistant> {
  const db = tenantDb(tenant.id), at = new Date().toISOString();
  const put = async (patch: Partial<Assistant>) => (await db.update<Assistant>("bp_assistants", { id: a.id }, { ...patch, updated_at: at }))[0];
  if (!telnyxReady() || !siteOrigin()) return put({ sync_status: "draft", sync_error: "Saved. It goes live when the phone network is connected." });
  try {
    const id = await saveAssistant(a.telnyx_assistant_id, assistantPayload(a.config, tenant, number.e164, siteOrigin(), { insightGroupId: process.env.TELNYX_INSIGHT_GROUP_ID?.trim() || undefined }));
    return await put({ telnyx_assistant_id: id, sync_status: "live", sync_error: null });
  } catch (e) {
    await logError("receptionist", e, tenant.id);
    return put({ sync_status: "error", sync_error: e instanceof Error ? e.message : "Not saved at the phone network." });
  }
}

export async function saveFor(s: Session, numberId: string, raw: unknown, enabled: boolean): Promise<Assistant> {
  if (!requireLive(s).ai) throw new HttpError(402, "The AI receptionist is on the AI Receptionist plan.", "needs_ai_plan");
  const number = await s.db.one<PhoneNumber>("bp_numbers", { id: numberId, status: "active" });
  if (!number) throw new HttpError(404, "That number is not on your account.");
  const clean = cleanAssistant(raw);
  if ("error" in clean) throw new HttpError(400, clean.error);
  const patch = { config: clean.config, enabled };
  let row: Assistant | undefined;
  try { row = await s.db.insert<Assistant>("bp_assistants", { number_id: number.id, ...patch }); }
  catch (e) { if (!(e instanceof Conflict)) throw e; row = (await s.db.update<Assistant>("bp_assistants", { number_id: number.id }, patch))[0]; }
  if (!row) throw new HttpError(404, "That number is not on your account.");
  return sync(s.tenant, number, row);
}

/** Hours, business name and recording are part of what the receptionist knows. */
export async function resyncAll(tenant: Tenant): Promise<number> {
  const db = tenantDb(tenant.id);
  let failed = 0;
  for (const a of await db.find<Assistant>("bp_assistants")) {
    const n = await db.one<PhoneNumber>("bp_numbers", { id: a.number_id, status: "active" });
    if (n && (await sync(tenant, n, a)).sync_status === "error") failed++;
  }
  return failed;
}

export const starter = (tenant: Tenant): AssistantConfig => ({ ...DEFAULT_ASSISTANT, greeting: `${tenant.name}, this is ${DEFAULT_ASSISTANT.name}. How can I help?` });
