// Stripe. Plans live in our database; a matching Stripe price is made the
// first time it is needed, so changing a price in Admin needs no code and no
// trip to Stripe. People already subscribed keep the price they signed up at.

import "server-only";
import Stripe from "stripe";
import { overage } from "../plans";
import type { NumberOrder, NumberType, Plan, Subscription, Tenant, UsageTotals } from "../types";
import { account, HttpError, withDefaults, type Session } from "./access";
import { Conflict, findAll, rootDb, type Row } from "./db";
import { log, plans, rates, requireResources, siteOrigin } from "./platform";
import { NotConnected, searchNumbers } from "./telnyx";

const SECRET = () => (process.env.BUSINESS_PHONE_STRIPE_SECRET_KEY ?? process.env.STRIPE_SECRET_KEY ?? "").trim();
export const stripeWebhookSecret = () => (process.env.BUSINESS_PHONE_STRIPE_WEBHOOK_SECRET ?? "").trim();
export const stripeReady = () => Boolean(SECRET() && stripeWebhookSecret());
export const stripeKey = () => Boolean(SECRET());
export const stripeTest = () => /^(sk|rk)_test_/.test(SECRET());

let client: Stripe | null = null;
export function stripe(): Stripe {
  if (!SECRET()) throw new NotConnected("Card payment");
  return (client ??= new Stripe(SECRET(), { apiVersion: "2025-08-27.basil", appInfo: { name: "Business phone platform" }, timeout: 20_000 }));
}

async function priceFor(kind: "plan" | "number", id: string, name: string, cents: number): Promise<string> {
  const lookup = `bp_${kind}_${id}_${cents}`;
  const found = (await stripe().prices.list({ lookup_keys: [lookup], active: true, limit: 1 })).data[0];
  if (found) return found.id;
  return (await stripe().prices.create({ currency: "usd", unit_amount: cents, recurring: { interval: "month" }, lookup_key: lookup,
    product_data: { name }, metadata: { bp_kind: kind, bp_plan: kind === "plan" ? id : "" } }, { idempotencyKey: lookup })).id;
}

async function customerFor(t: Tenant): Promise<string> {
  if (t.stripe_customer_id) return t.stripe_customer_id;
  const c = await stripe().customers.create({ name: t.name, email: t.email || undefined, metadata: { tenant: t.id } }, { idempotencyKey: `bp_customer_${t.id}` });
  await rootDb().update("bp_tenants", { id: t.id }, { stripe_customer_id: c.id });
  return c.id;
}

const back = (path: string) => {
  const o = siteOrigin();
  if (!o) throw new NotConnected("The site address (BUSINESS_PHONE_ORIGIN)");
  return `${o}/apps/business-phone${path}`;
};

/** Refuses a number that Telnyx no longer has, before anyone pays for it. */
export async function assertAvailable(e164: string, type: NumberType) {
  const hit = (await searchNumbers({ type, exact: e164 })).find((n) => n.e164 === e164);
  if (!hit) throw new HttpError(409, "Someone else just took that number. Pick another one.", "number_taken");
  return hit;
}

/** One payment page at a time, so nobody pays twice while the first payment is still being confirmed. */
async function closeOpenCheckouts(s: Session) {
  for (const o of await s.db.find<NumberOrder>("bp_number_orders", { eq: { status: "awaiting_payment" } })) {
    if (!o.stripe_session_id) continue;
    const { status } = await stripe().checkout.sessions.retrieve(o.stripe_session_id);
    if (status === "complete") throw new HttpError(409, "Your payment went through and your number is being set up. Give it a minute, then open your dashboard.", "has_plan");
    if (status === "open") await stripe().checkout.sessions.expire(o.stripe_session_id);
    await s.db.update("bp_number_orders", { id: o.id, status: "awaiting_payment" }, { status: "canceled", updated_at: new Date().toISOString() });
  }
}

/** First purchase: plan and number together on Stripe's own page. */
export async function startCheckout(s: Session, planId: string, e164: string, type: NumberType): Promise<{ url: string }> {
  if (s.tenant.status !== "active") throw new HttpError(403, "This account is paused. Contact support.", "suspended");
  if (s.limits) throw new HttpError(409, "You already have a plan. Change it in Billing.", "has_plan");
  // Taking money before we can deliver a number would be a promise we cannot keep.
  if (!stripeReady()) throw new NotConnected("Card payment");
  await requireResources();
  const plan = (await plans()).find((p) => p.id === planId);
  if (!plan) throw new HttpError(404, "That plan is no longer sold. Pick another one.");
  await closeOpenCheckouts(s);
  const hit = await assertAvailable(e164, type);
  const order = await s.db.insert<NumberOrder>("bp_number_orders", { e164, number_type: type, status: "awaiting_payment", monthly_cost: hit.monthlyCost });
  const metadata = { tenant: s.tenant.id, plan: plan.id, order: order.id };
  const session = await stripe().checkout.sessions.create({
    mode: "subscription", customer: await customerFor(s.tenant),
    line_items: [{ price: await priceFor("plan", plan.id, plan.name, plan.price_cents), quantity: 1 }],
    metadata, subscription_data: { metadata: { tenant: s.tenant.id } },
    success_url: back(`/get-started?order=${order.id}`), cancel_url: back("/get-started?canceled=1"),
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
  }, { idempotencyKey: `bp_checkout_${order.id}` });
  if (!session.url) throw new Error("Stripe did not return a payment page.");
  await s.db.update("bp_number_orders", { id: order.id }, { stripe_session_id: session.id });
  return { url: session.url };
}

/** Cards, invoices and cancelling, on Stripe's own pages. */
export async function portalUrl(s: Session): Promise<string> {
  if (!s.tenant.stripe_customer_id) throw new HttpError(409, "There is no billing yet. Choose a plan first.", "no_plan");
  return (await stripe().billingPortal.sessions.create({ customer: s.tenant.stripe_customer_id, return_url: back("/dashboard/billing") })).url;
}

const paidSub = (s: Session) => {
  if (!s.sub?.stripe_subscription_id) throw new HttpError(409, "There is no paid plan on this account.", "no_plan");
  return s.sub.stripe_subscription_id;
};
const itemOf = (sub: Stripe.Subscription, kind: string) => sub.items.data.find((i) => i.price.metadata?.bp_kind === kind);

export async function changePlan(s: Session, planId: string) {
  const id = paidSub(s);
  const plan = (await plans()).find((p) => p.id === planId);
  if (!plan) throw new HttpError(404, "That plan is no longer sold.");
  const sub = await stripe().subscriptions.retrieve(id);
  const item = itemOf(sub, "plan");
  if (!item) throw new Error(`Subscription ${id} has no plan item.`);
  const next = await stripe().subscriptions.update(id, { items: [{ id: item.id, price: await priceFor("plan", plan.id, plan.name, plan.price_cents), quantity: 1 }], proration_behavior: "create_prorations" });
  await saveSubscription(next);
  await syncExtraNumbers(s.tenant.id);
}

export async function setCancel(s: Session, cancel: boolean) {
  await saveSubscription(await stripe().subscriptions.update(paidSub(s), { cancel_at_period_end: cancel }));
}

/** No service, no charge: a suspended account's invoices are voided until it is restored. */
export async function pauseBilling(tenantId: string, paused: boolean): Promise<boolean> {
  const sub = await rootDb().one<Subscription>("bp_subscriptions", { tenant_id: tenantId });
  if (!sub?.stripe_subscription_id || ["canceled", "incomplete_expired"].includes(sub.status)) return false;
  await stripe().subscriptions.update(sub.stripe_subscription_id, { pause_collection: paused ? { behavior: "void" } : "" });
  return true;
}

/** Bills numbers above the plan. Safe to call any time: it sets the count, it does not add to it. */
export async function syncExtraNumbers(tenantId: string) {
  const t = await rootDb().one<Tenant>("bp_tenants", { id: tenantId });
  if (!t || t.house) return;
  const { sub, limits } = await account(t);
  if (!limits || !sub?.stripe_subscription_id) return;
  const live = await rootDb().find("bp_numbers", { eq: { tenant_id: tenantId, status: "active" } });
  const extra = Math.max(0, live.length - limits.numbers);
  const remote = await stripe().subscriptions.retrieve(sub.stripe_subscription_id);
  const item = itemOf(remote, "number");
  if ((item?.quantity ?? 0) === extra) return;
  const cents = (await rates()).extraNumberCents;
  await stripe().subscriptions.update(remote.id, { items: [item ? (extra ? { id: item.id, quantity: extra } : { id: item.id, deleted: true }) : { price: await priceFor("number", "extra", "Extra phone number", cents), quantity: extra }] });
}

export async function usageBetween(tenantId: string, from: string, to?: string): Promise<UsageTotals> {
  const rows = await findAll<Row>(rootDb(), "bp_usage", { eq: { tenant_id: tenantId }, gte: { at: from }, ...(to ? { lt: { at: to } } : {}) });
  const out: UsageTotals = { call_minutes: 0, texts: 0, ai_minutes: 0, provider_cost: 0 };
  for (const r of rows) out[r.kind as keyof UsageTotals] += Number(r.qty);
  return out;
}
export const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
export const periodStart = (sub: Subscription | null) => sub?.period_start ?? monthStart();

const iso = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null);

export async function saveSubscription(sub: Stripe.Subscription): Promise<Subscription | null> {
  const tenant_id = sub.metadata?.tenant;
  const item = itemOf(sub, "plan"), plan_id = item?.price.metadata?.bp_plan;
  if (!tenant_id || !item || !plan_id) return null; // another product on the same Stripe account
  const row = { plan_id, status: sub.status, price_cents: item.price.unit_amount ?? 0, stripe_subscription_id: sub.id, period_start: iso(item.current_period_start), period_end: iso(item.current_period_end), cancel_at_period_end: sub.cancel_at_period_end, updated_at: new Date().toISOString() };
  const had = await rootDb().one<Subscription>("bp_subscriptions", { tenant_id });
  // An old, ended subscription must not switch off the one that replaced it.
  if (had?.stripe_subscription_id && had.stripe_subscription_id !== sub.id && ["canceled", "incomplete_expired"].includes(sub.status)) return had;
  const changed = await rootDb().update<Subscription>("bp_subscriptions", { tenant_id }, row);
  if (changed.length) return changed[0];
  try { return await rootDb().insert<Subscription>("bp_subscriptions", { tenant_id, ...row }); }
  catch (e) { if (!(e instanceof Conflict)) throw e; return (await rootDb().update<Subscription>("bp_subscriptions", { tenant_id }, row))[0]; }
}

const subIdOf = (inv: Stripe.Invoice) => { const x = inv.parent?.subscription_details?.subscription; return typeof x === "string" ? x : x?.id ?? null; };

/** Returns an order to provision, or null. Every branch can run twice with the same result. */
export async function handleStripe(event: Stripe.Event): Promise<{ provision: string | null; tenantId: string | null; ours: boolean }> {
  const none = { provision: null, tenantId: null, ours: false };
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const cs = event.data.object, { tenant, order } = cs.metadata ?? {};
      if (!tenant || !order || typeof cs.subscription !== "string") return none;
      await saveSubscription(await stripe().subscriptions.retrieve(cs.subscription));
      if (cs.payment_status === "unpaid") return { provision: null, tenantId: tenant, ours: true };
      await rootDb().update("bp_number_orders", { id: order, tenant_id: tenant, status: "awaiting_payment" }, { status: "queued", updated_at: new Date().toISOString() });
      return { provision: order, tenantId: tenant, ours: true };
    }
    case "checkout.session.expired": {
      const { tenant, order } = event.data.object.metadata ?? {};
      if (!tenant || !order) return none;
      await rootDb().update("bp_number_orders", { id: order, tenant_id: tenant, status: "awaiting_payment" }, { status: "canceled", updated_at: new Date().toISOString() });
      return { provision: null, tenantId: tenant, ours: true };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      // Read it fresh: events can arrive out of order.
      const row = await saveSubscription(await stripe().subscriptions.retrieve(event.data.object.id));
      return row ? { provision: null, tenantId: row.tenant_id, ours: true } : none;
    }
    case "invoice.created":
    case "invoice.paid":
    case "invoice.payment_failed": {
      const inv = event.data.object, subId = subIdOf(inv);
      const sub = subId && inv.id ? await rootDb().one<Subscription>("bp_subscriptions", { stripe_subscription_id: subId }) : null;
      if (!sub || !inv.id) {
        // The first invoice can beat the checkout event. A retry will find it.
        if (subId && (await stripe().subscriptions.retrieve(subId)).metadata?.tenant) throw new Error("This invoice arrived before its subscription was saved.");
        return none;
      }
      const done = { provision: null, tenantId: sub.tenant_id, ours: true };
      if (event.type === "invoice.created") {
        if (inv.billing_reason === "subscription_cycle" && inv.status === "draft") await addOverage(inv, sub.tenant_id);
        return done;
      }
      const paid = event.type === "invoice.paid";
      const row = { tenant_id: sub.tenant_id, amount_cents: paid ? inv.amount_paid : inv.amount_due, status: paid ? "paid" : "failed", detail: inv.number ?? "" };
      // A late "failed" never overwrites "paid".
      const had = await rootDb().one("bp_payments", { id: inv.id });
      if (!had) await rootDb().insert("bp_payments", { id: inv.id, ...row });
      else if (paid) await rootDb().update("bp_payments", { id: inv.id }, row);
      if (!paid) await log("warn", "billing", `A payment of $${(inv.amount_due / 100).toFixed(2)} failed.`, sub.tenant_id);
      return done;
    }
    default: return none;
  }
}

/** Usage above the plan, added to the renewal invoice while it is still a draft. */
async function addOverage(inv: Stripe.Invoice, tenantId: string) {
  const row = await rootDb().one<Tenant>("bp_tenants", { id: tenantId });
  if (!row || row.house || !inv.id) return;
  const { plan } = await account(withDefaults(row));
  if (!plan) return;
  const used = await usageBetween(tenantId, iso(inv.period_start)!, iso(inv.period_end)!);
  for (const l of overage(used, plan.limits, await rates())) {
    await stripe().invoiceItems.create({ customer: typeof inv.customer === "string" ? inv.customer : inv.customer!.id, invoice: inv.id, currency: "usd", amount: l.cents, description: `${l.label}: ${l.qty.toLocaleString("en-US")}` }, { idempotencyKey: `bp_over_${inv.id}_${l.kind}` });
  }
}

export async function invoices(s: Session) {
  if (!s.tenant.stripe_customer_id || !SECRET()) return [];
  const r = await stripe().invoices.list({ customer: s.tenant.stripe_customer_id, limit: 24 });
  return r.data.map((i) => ({ id: i.id, number: i.number, status: i.status, cents: i.total, at: iso(i.created), url: i.hosted_invoice_url }));
}
export type { Plan };
