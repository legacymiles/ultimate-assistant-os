import "server-only";
import { pretty, safeToDial } from "../phone";
import type { PhoneNumber, Tenant } from "../types";
import { HttpError } from "./access";
import { Conflict, tenantDb } from "./db";
import { requireResources } from "./platform";
import { sendText, TelnyxError } from "./telnyx";

export type Kind = "person" | "auto_reply" | "text_back" | "follow_up" | "help" | "alert";

export async function touchContact(tenantId: string, e164: string, patch: Record<string, unknown> = {}) {
  const db = tenantDb(tenantId);
  try { return await db.insert("bp_contacts", { e164, ...patch }); }
  catch (e) {
    if (!(e instanceof Conflict)) throw e;
    if (Object.keys(patch).length) await db.update("bp_contacts", { e164 }, { ...patch, updated_at: new Date().toISOString() });
    return (await db.one("bp_contacts", { e164 }))!;
  }
}

/** The only way a text leaves. Saved first, so a failed one is still seen. */
export async function send(tenant: Tenant, number: PhoneNumber, to: string, text: string, kind: Kind = "person") {
  const db = tenantDb(tenant.id);
  const clean = text.trim();
  if (!safeToDial(to)) throw new HttpError(400, "That is not a US or Canada number we can text.");
  if (!clean || clean.length > 1600) throw new HttpError(400, "A text needs 1 to 1,600 characters.");
  // An alert goes to the team, so it never adds a teammate to the customer list.
  const contact = kind === "alert" ? await db.one("bp_contacts", { e164: to }) : await touchContact(tenant.id, to);
  if (contact?.opted_out) throw new HttpError(409, `${pretty(to)} replied STOP, so they cannot be texted.`, "opted_out");
  const { messagingProfileId } = await requireResources();
  const m = await db.insert("bp_messages", { number_id: number.id, contact_e164: to, direction: "outgoing", body: clean, status: "sending", kind });
  try {
    const sent = await sendText(number.e164, to, clean, messagingProfileId);
    return (await db.update("bp_messages", { id: m.id }, { telnyx_id: sent.id, status: "queued" }))[0];
  } catch (e) {
    await db.update("bp_messages", { id: m.id }, { status: "failed", error: e instanceof Error ? e.message : "Not sent" });
    if (e instanceof TelnyxError && e.status < 500) throw new HttpError(502, `The text was not sent: ${e.message}`, "not_sent");
    throw e;
  }
}

/** Automatic texts: one of each kind per person every 12 hours, never a loop. */
export async function sendAuto(tenant: Tenant, number: PhoneNumber, to: string, text: string, kind: Exclude<Kind, "person">): Promise<string> {
  if (!text.trim() || !safeToDial(to)) return "";
  const since = new Date(Date.now() - 12 * 3600_000).toISOString();
  if ((await tenantDb(tenant.id).find("bp_messages", { eq: { contact_e164: to, kind }, gte: { created_at: since }, limit: 1 })).length) return "";
  try { await send(tenant, number, to, text, kind); return "sent"; }
  catch (e) { if (e instanceof HttpError) return e.message; throw e; }
}
