// From "paid" to "ringing". An order moves one way:
//   awaiting_payment > queued > ordering > ordered > active   (or failed)
// Each step is claimed by changing the status, so two workers cannot both buy.
// Our order id travels to Telnyx as customer_reference: before buying we look
// for an order already placed under it, so a crash never buys twice.

import "server-only";
import { DEFAULT_ROUTING } from "../routing";
import type { Assistant, NumberOrder, NumberType, PhoneNumber } from "../types";
import { HttpError, requireLive, type Session } from "./access";
import { assertAvailable, syncExtraNumbers } from "./billing";
import { Conflict, rootDb } from "./db";
import { log, logError, rates, requireResources } from "./platform";
import { connectNumber, deleteAssistant, findOrder, findOwned, getOrder, NotConnected, orderNumber, releaseNumber, TelnyxError, type TelnyxOrder } from "./telnyx";

const now = () => new Date().toISOString();
const set = (id: string, patch: Partial<NumberOrder>) => rootDb().update("bp_number_orders", { id }, { ...patch, updated_at: now() });

export async function provision(orderId: string): Promise<void> {
  const seen = await rootDb().one<NumberOrder>("bp_number_orders", { id: orderId });
  if (!seen) return;
  if (seen.status === "ordered") return finish(seen);
  if (seen.status !== "queued") return;
  const [o] = await rootDb().update<NumberOrder>("bp_number_orders", { id: orderId, status: "queued" }, { status: "ordering", attempts: seen.attempts + 1, error: null, updated_at: now() });
  if (!o) return; // another worker has it
  try {
    const r = await requireResources();
    const placed = (await findOrder(o.id)) ?? (await orderNumber(o.e164, o.id, r.connectionId, r.messagingProfileId));
    const [saved] = (await set(o.id, { status: "ordered", telnyx_order_id: placed.id })) as unknown as NumberOrder[];
    await settle(saved, placed);
  } catch (e) {
    const refused = e instanceof TelnyxError && e.status >= 400 && e.status < 500 && ![401, 403, 408, 429].includes(e.status);
    if (refused) return failOrder(o, e.message);
    // Not the customer's problem: keep it queued and try again on the next tick.
    await set(o.id, { status: "queued", error: e instanceof Error ? e.message : "Unknown error" });
    if (!(e instanceof NotConnected)) await logError("numbers", e, o.tenant_id);
  }
}

async function settle(o: NumberOrder, t: TelnyxOrder) {
  if (t.status === "failure") return failOrder(o, "The phone network could not complete the order.");
  if (t.status === "success") return finish(o);
}

export async function failOrder(o: NumberOrder, why: string) {
  await set(o.id, { status: "failed", error: why });
  await logError("numbers", new Error(`Buying ${o.e164} failed: ${why}`), o.tenant_id);
}

/** Ordered: active once the number is really in the Telnyx account. */
export async function finish(o: NumberOrder): Promise<void> {
  const owned = await findOwned(o.e164);
  if (!owned) {
    if (o.telnyx_order_id && (await getOrder(o.telnyx_order_id)).status === "failure") await failOrder(o, "The phone network could not complete the order.");
    return;
  }
  const r = await requireResources();
  await connectNumber(owned.id, r.connectionId, r.messagingProfileId);
  await addNumber(o.tenant_id, o.e164, owned.id, o.number_type, o.monthly_cost);
  await set(o.id, { status: "active", error: null });
  await log("info", "numbers", `${o.e164} is active.`, o.tenant_id);
  await syncExtraNumbers(o.tenant_id);
}

async function addNumber(tenant_id: string, e164: string, telnyx_id: string, number_type: NumberType, monthly_cost: number) {
  try { return await rootDb().insert<PhoneNumber>("bp_numbers", { tenant_id, e164, telnyx_id, number_type, monthly_cost, routing: DEFAULT_ROUTING }); }
  catch (e) {
    if (!(e instanceof Conflict)) throw e;
    const had = await rootDb().one<PhoneNumber>("bp_numbers", { e164, status: "active" });
    if (had?.tenant_id !== tenant_id) throw new Error(`${e164} already belongs to another customer.`);
    return had;
  }
}

/** Another number on a live plan, or on the owner's own account. */
export async function buyNumber(s: Session, e164: string, type: NumberType, acceptExtra: boolean): Promise<NumberOrder> {
  const limits = requireLive(s);
  await requireResources();
  const held = await s.db.find("bp_numbers", { eq: { status: "active" } });
  const coming = await s.db.find<NumberOrder>("bp_number_orders", { in: { status: ["queued", "ordering", "ordered"] } });
  if (coming.some((o) => o.e164 === e164)) throw new HttpError(409, "You are already getting that number.");
  if (held.length + coming.length >= limits.numbers && !acceptExtra) {
    const cents = (await rates()).extraNumberCents;
    throw new HttpError(409, `Your plan includes ${limits.numbers}. This one adds $${(cents / 100).toFixed(2)} a month.`, "extra_charge");
  }
  const hit = await assertAvailable(e164, type);
  const o = await s.db.insert<NumberOrder>("bp_number_orders", { e164, number_type: type, status: "queued", monthly_cost: hit.monthlyCost });
  await provision(o.id);
  return (await s.db.one<NumberOrder>("bp_number_orders", { id: o.id })) ?? o;
}

/** A number the owner already has in Telnyx (bought there or ported in). */
export async function importNumber(tenantId: string, e164: string): Promise<PhoneNumber> {
  const r = await requireResources();
  const owned = await findOwned(e164);
  if (!owned) throw new HttpError(404, "That number is not in your Telnyx account.");
  const n = await addNumber(tenantId, e164, owned.id, /toll/.test(owned.phone_number_type ?? "") ? "toll_free" : "local", 0);
  await connectNumber(owned.id, r.connectionId, r.messagingProfileId);
  await log("info", "numbers", `${e164} was connected from the Telnyx account.`, tenantId);
  await syncExtraNumbers(tenantId);
  return n;
}

export async function release(s: Session, numberId: string, typed: string): Promise<void> {
  const n = await s.db.one<PhoneNumber>("bp_numbers", { id: numberId, status: "active" });
  if (!n) throw new HttpError(404, "That number is not on your account.");
  if (typed !== n.e164.slice(-4)) throw new HttpError(400, "Type the last four digits of the number to release it.");
  const a = await s.db.one<Assistant>("bp_assistants", { number_id: n.id });
  const gone = (e: unknown) => { if (!(e instanceof TelnyxError && e.status === 404)) throw e; };
  if (n.telnyx_id) await releaseNumber(n.telnyx_id).catch(gone);
  await s.db.update("bp_numbers", { id: n.id }, { status: "released", released_at: now() });
  if (a) {
    if (a.telnyx_assistant_id) await deleteAssistant(a.telnyx_assistant_id).catch((e) => logError("receptionist", e, s.tenant.id));
    await s.db.remove("bp_assistants", { id: a.id });
  }
  await log("info", "numbers", `${n.e164} was released.`, s.tenant.id);
  await syncExtraNumbers(s.tenant.id);
}

/** Every few minutes: carry on with anything that stalled. */
export async function tick(): Promise<{ tried: number }> {
  const stale = new Date(Date.now() - 5 * 60_000).toISOString();
  for (const o of await rootDb().find<NumberOrder>("bp_number_orders", { eq: { status: "ordering" }, lt: { updated_at: stale } })) {
    await rootDb().update("bp_number_orders", { id: o.id, status: "ordering", updated_at: o.updated_at }, { status: "queued", updated_at: now() });
  }
  const open = await rootDb().find<NumberOrder>("bp_number_orders", { in: { status: ["queued", "ordered"] }, order: "created_at", asc: true, limit: 20 });
  for (const o of open) await provision(o.id).catch((e) => logError("numbers", e, o.tenant_id));
  return { tried: open.length };
}
