import { cleanPlan, DEFAULT_RATES, isLive, limitsFor, margin, overage } from "@/lib/business-phone/plans";
import { toE164 } from "@/lib/business-phone/phone";
import { body, createTenant, HttpError, requireAdmin, route } from "@/lib/business-phone/server/access";
import { monthStart, pauseBilling, periodStart, stripe, stripeKey, stripeTest, stripeWebhookSecret } from "@/lib/business-phone/server/billing";
import { Conflict, findAll, rootDb, SetupError, type Row } from "@/lib/business-phone/server/db";
import { mail, mailReady } from "@/lib/business-phone/server/mail";
import { log, logError, plans, rates, resources, setupTelnyx, siteOrigin, writeConfig } from "@/lib/business-phone/server/platform";
import { importNumber, provision } from "@/lib/business-phone/server/provision";
import { listOwned, telnyxReady, telnyxSigned } from "@/lib/business-phone/server/telnyx";
import type { NumberOrder, PhoneNumber, Subscription, Tenant, UsageTotals } from "@/lib/business-phone/types";

export const dynamic = "force-dynamic";

const zero = (): UsageTotals => ({ call_minutes: 0, texts: 0, ai_minutes: 0, provider_cost: 0 });

async function business() {
  const from = monthStart(), db = rootDb();
  const subsNow = await findAll<Subscription & Row>(db, "bp_subscriptions", {}, "tenant_id");
  // Bills run by each customer's own period, which can start before the 1st.
  const earliest = subsNow.reduce((a, s) => (isLive(s) && s.period_start && Date.parse(s.period_start) < Date.parse(a) ? s.period_start : a), from);
  const today = Date.now() - 24 * 3600_000, day = zero();
  const [tenants, subs, numbers, orders, used, payments, allPlans, r] = await Promise.all([
    findAll<Tenant & Row>(db, "bp_tenants", {}), subsNow, findAll<PhoneNumber & Row>(db, "bp_numbers", { eq: { status: "active" } }),
    db.find<NumberOrder>("bp_number_orders", { order: "created_at", limit: 200 }), findAll(db, "bp_usage", { gte: { at: earliest } }), findAll(db, "bp_payments", { gte: { at: from } }), plans(true), rates()]);
  const fromMs = Date.parse(from);
  for (const x of used) if (Date.parse(x.at) >= today) day[x.kind as keyof UsageTotals] += Number(x.qty);
  const customers = tenants.map((t) => {
    const u = zero(), billed = zero(), start = Date.parse(periodStart(subs.find((x) => x.tenant_id === t.id) ?? null));
    for (const x of used) if (x.tenant_id === t.id) {
      const ms = Date.parse(x.at), k = x.kind as keyof UsageTotals;
      if (ms >= fromMs) u[k] += Number(x.qty);
      if (ms >= start) billed[k] += Number(x.qty);
    }
    const paid = payments.filter((p) => p.tenant_id === t.id && p.status === "paid" && p.amount_cents > 0);
    const revenueCents = paid.reduce((a, p) => a + p.amount_cents, 0), sub = subs.find((x) => x.tenant_id === t.id) ?? null, plan = allPlans.find((p) => p.id === sub?.plan_id) ?? null;
    const held = numbers.filter((n) => n.tenant_id === t.id).length;
    const live = Boolean(limitsFor(t.house, sub, plan)), priceCents = live && !t.house ? sub?.price_cents || plan?.price_cents || 0 : 0, extraNumbers = live && !t.house && plan ? Math.max(0, held - plan.limits.numbers) : 0;
    return { id: t.id, name: t.name, email: t.email, status: t.status, texting: t.texting, stripeCustomer: t.stripe_customer_id, renews: sub?.period_end ?? null, limits: plan?.limits ?? null,
      extraNumbers, monthlyCents: priceCents + extraNumbers * r.extraNumberCents, over: live && !t.house && plan ? overage(billed, plan.limits, r) : [], house: t.house, since: t.created_at, plan: plan?.name ?? null, planCents: priceCents, subscription: sub?.status ?? null, canceling: sub?.cancel_at_period_end ?? false,
      live, numbers: held, usage: u, billed, revenueCents, charges: paid.length, ...margin({ revenueCents, charges: paid.length, numbers: held, usage: u, rates: r }) };
  });
  const sum = (f: (c: (typeof customers)[number]) => number) => customers.reduce((a, c) => a + f(c), 0);
  const revenueCents = sum((c) => c.revenueCents), costCents = sum((c) => c.costCents);
  return { since: from, customers, orders, numbers, plans: allPlans, rates: r, failedPayments: payments.filter((p) => p.status === "failed"),
    today: day,
    totals: { mrrCents: sum((c) => (c.canceling || c.status !== "active" ? 0 : c.monthlyCents)), customers: customers.length, paying: customers.filter((c) => c.live && !c.house).length, numbers: numbers.length, revenueCents, costCents, profitCents: revenueCents - costCents,
      percent: revenueCents ? Math.round(((revenueCents - costCents) / revenueCents) * 100) : null, callMinutes: sum((c) => c.usage.call_minutes), texts: sum((c) => c.usage.texts), aiMinutes: sum((c) => c.usage.ai_minutes) } };
}

async function connections() {
  // This page explains how to add the tables, so it opens without them.
  const r = await resources().catch((e) => { if (e instanceof SetupError) return {} as Awaited<ReturnType<typeof resources>>; throw e; });
  // Set up from another address means events still go to the old one.
  const moved = Boolean(r.origin && r.origin !== siteOrigin());
  const yes = (v: string | undefined) => Boolean(v?.trim());
  return { items: [
    { key: "TELNYX_API_KEY", ok: telnyxReady(), what: "Buys numbers, places calls, sends texts" },
    { key: "TELNYX_PUBLIC_KEY", ok: telnyxSigned(), what: "Proves an event really came from Telnyx" },
    { key: "BUSINESS_PHONE_ORIGIN", ok: siteOrigin().startsWith("https://"), what: "The address Telnyx and Stripe send events to" },
    { key: "BUSINESS_PHONE_STRIPE_SECRET_KEY", ok: stripeKey(), what: "Takes card payments" },
    { key: "BUSINESS_PHONE_STRIPE_WEBHOOK_SECRET", ok: Boolean(stripeWebhookSecret()), what: "Tells this site a payment went through" },
    { key: "RESEND_API_KEY and BUSINESS_PHONE_EMAIL_FROM", ok: mailReady(), what: "Email alerts and support replies" },
    { key: "BUSINESS_PHONE_TICK_SECRET", ok: yes(process.env.BUSINESS_PHONE_TICK_SECRET), what: "Retries number orders that stalled" },
    { key: "SUPABASE_SERVICE_ROLE_KEY", ok: yes(process.env.SUPABASE_SERVICE_ROLE_KEY), what: "Keeps customer data" },
  ], stripeTest: stripeTest(), profiles: Boolean(r.connectionId && r.messagingProfileId) && !moved, moved,
    webhooks: { telnyx: `${siteOrigin()}/api/business-phone/webhooks/telnyx`, stripe: `${siteOrigin()}/api/business-phone/webhooks/stripe`, tick: `${siteOrigin()}/api/business-phone/webhooks/tick` } };
}

/** Asks the service itself wherever it can, instead of only checking that a key is present. */
async function test(what: string): Promise<{ ok: boolean; message: string }> {
  const has = (ok: boolean, name: string, good = "It is saved on the server.") => ({ ok, message: ok ? good : `${name} is not on the server yet.` });
  try {
    switch (what) {
      case "database": await rootDb().find("bp_config", { limit: 1 }); return process.env.SUPABASE_SERVICE_ROLE_KEY ? { ok: true, message: "The database answered." } : { ok: false, message: "SUPABASE_SERVICE_ROLE_KEY is not on the server yet. Data is only kept on this computer." };
      case "origin": return has(siteOrigin().startsWith("https://"), "An https BUSINESS_PHONE_ORIGIN", `Events are sent to ${siteOrigin()}.`);
      case "telnyx": { if (!telnyxReady()) return has(false, "TELNYX_API_KEY"); const n = (await listOwned()).length; return { ok: true, message: `Telnyx answered. ${n} ${n === 1 ? "number is" : "numbers are"} in your account.` }; }
      case "telnyx_key": return has(telnyxSigned(), "TELNYX_PUBLIC_KEY", "It is saved. The first call or text proves it is the right one.");
      case "profiles": { const c = await connections(); return c.moved ? { ok: false, message: "The site address changed since this was set up. Press Set up again." } : { ok: c.profiles, message: c.profiles ? "Calls and texts point at this site." : "The profiles are not made yet. Press Set up." }; }
      case "stripe": if (!stripeKey()) return has(false, "BUSINESS_PHONE_STRIPE_SECRET_KEY"); await stripe().prices.list({ limit: 1 }); return { ok: true, message: stripeTest() ? "Stripe answered with a test key. No real money moves." : "Stripe answered with a live key. Real cards are charged." };
      case "stripe_webhook": return has(Boolean(stripeWebhookSecret()), "BUSINESS_PHONE_STRIPE_WEBHOOK_SECRET", "It is saved. The first payment event proves it is the right one.");
      case "tick": return has(Boolean(process.env.BUSINESS_PHONE_TICK_SECRET?.trim()), "BUSINESS_PHONE_TICK_SECRET");
      case "email": return has(mailReady(), "RESEND_API_KEY or BUSINESS_PHONE_EMAIL_FROM", "It is saved. Support replies and alerts can be emailed.");
      default: throw new HttpError(400, "That test does not exist.");
    }
  } catch (e) { if (e instanceof HttpError) throw e; await logError("setup", e); return { ok: false, message: e instanceof Error ? e.message : "It did not answer." }; }
}

export const GET = route("admin", async (req: Request) => {
  await requireAdmin();
  const q = new URL(req.url).searchParams, db = rootDb(), level = q.get("level"), status = q.get("status");
  switch (q.get("view")) {
    case "logs": return { logs: await db.find("bp_logs", { ...(level ? { eq: { level } } : {}), order: "at", limit: 300 }) };
    case "webhooks": return { events: await db.find("bp_webhook_events", { ...(status ? { eq: { status } } : {}), order: "received_at", limit: 300 }) };
    case "tickets": return { tickets: await db.find("bp_tickets", { order: "updated_at", limit: 300 }) };
    case "connections": return connections();
    case "owned": {
      const [owned, live] = await Promise.all([listOwned(), findAll(db, "bp_numbers", { eq: { status: "active" } })]);
      return { numbers: owned.map((n) => ({ e164: n.phone_number, status: n.status, usedBy: live.find((x) => x.e164 === n.phone_number)?.tenant_id ?? null })) };
    }
    default: return business();
  }
});

export const POST = route("admin", async (req: Request) => {
  const admin = await requireAdmin(), b = await body(req), db = rootDb(), id = String(b.id ?? ""), at = new Date().toISOString();
  switch (b.action) {
    case "test": return test(String(b.what ?? ""));
    case "texting": {
      if (!["not_started", "submitted", "approved", "rejected"].includes(String(b.status))) throw new HttpError(400, "Choose where the registration stands.");
      if (!(await db.update("bp_tenants", { id }, { texting: b.status })).length) throw new HttpError(404, "That customer does not exist.");
      await log("info", "admin", `Texting registration marked ${String(b.status).replace("_", " ")}.`, id);
      return { ok: true };
    }
    case "setup": return { resources: await setupTelnyx() };
    case "house": {
      const t = await createTenant(admin, String(b.name ?? ""), true), sub = await db.one<Subscription>("bp_subscriptions", { tenant_id: t.id });
      if (!t.house && isLive(sub)) throw new HttpError(409, "This account pays for a plan. Cancel it under Billing first, or the card keeps being charged.");
      if (!t.house) await db.update("bp_tenants", { id: t.id }, { house: true });
      return { id: t.id };
    }
    case "import": {
      const e164 = toE164(String(b.number ?? ""));
      if (!e164) throw new HttpError(400, "Enter the number to connect.");
      if (!(await db.one("bp_tenants", { id }))) throw new HttpError(404, "Choose the business this number belongs to.");
      return { number: await importNumber(id, e164) };
    }
    case "account": {
      if (b.status !== "active" && b.status !== "suspended") throw new HttpError(400, "Choose active or suspended.");
      if (!(await db.update("bp_tenants", { id }, { status: b.status })).length) throw new HttpError(404, "That customer does not exist.");
      await log("warn", "admin", `Account ${b.status === "active" ? "reactivated" : "suspended"} by the platform owner.`, id);
      // The service switch above always holds; Stripe not answering is reported, not hidden.
      try { return { ok: true, billing: await pauseBilling(id, b.status === "suspended") }; }
      catch (e) { await logError("billing", e, id); return { ok: true, billing: false, warning: `Service is ${b.status === "suspended" ? "off, but Stripe is still charging the card" : "back on, but billing is still paused"}. Change it in Stripe.` }; }
    }
    case "plan": {
      const r = cleanPlan(b.plan);
      if ("error" in r) throw new HttpError(400, r.error);
      const row = { ...r.plan, updated_at: at }, had = await db.update("bp_plans", { id: r.plan.id }, row);
      if (!had.length) await db.insert("bp_plans", row).catch((e) => { if (!(e instanceof Conflict)) throw e; });
      await log("info", "admin", `Plan ${r.plan.name} saved.`);
      return { plan: r.plan };
    }
    case "rates": {
      const next: Record<string, number> = { ...(await rates()) }, sent = (b.rates ?? {}) as Record<string, unknown>;
      for (const k of Object.keys(DEFAULT_RATES)) {
        if (sent[k] === undefined) continue;
        const v = Number(sent[k]);
        if (!Number.isFinite(v) || v < 0 || v > 100_000) throw new HttpError(400, "Every rate must be a number of zero or more.");
        next[k] = v;
      }
      await writeConfig("rates", next);
      return { rates: next };
    }
    case "reviews": {
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 30).map((x: Row) => ({ name: String(x?.name ?? "").trim().slice(0, 80), business: String(x?.business ?? "").trim().slice(0, 80), text: String(x?.text ?? "").trim().slice(0, 600) })).filter((x) => x.name && x.text);
      await writeConfig("reviews", { items });
      return { items };
    }
    case "retry": {
      const o = await db.one<NumberOrder>("bp_number_orders", { id });
      if (!o || !["queued", "ordered", "failed"].includes(o.status)) throw new HttpError(409, "That order cannot be tried again.");
      if (o.status === "failed") await db.update("bp_number_orders", { id, status: "failed" }, { status: "queued", error: null, updated_at: at });
      await provision(id);
      return { order: await db.one("bp_number_orders", { id }) };
    }
    case "reply": {
      const t = await db.one("bp_tickets", { id }), text = String(b.text ?? "").trim().slice(0, 4000);
      if (!t) throw new HttpError(404, "That request does not exist.");
      if (!text && b.close !== true) throw new HttpError(400, "Write your reply.");
      const ticket = (await db.update("bp_tickets", { id }, { thread: text ? [...t.thread, { from: "support", by: "Support", text, at }] : t.thread, status: b.close === true ? "closed" : "answered", updated_at: at }))[0];
      const to = text ? (await db.one<Tenant>("bp_tenants", { id: t.tenant_id }))?.email : "";
      const emailed = to ? await mail(to, `Reply: ${t.subject}`, [text], { label: "Open the conversation", path: "/dashboard/support" }).catch(async (e) => { await logError("admin", e, t.tenant_id); return false; }) : false;
      return { ticket, emailed };
    }
    default: throw new HttpError(400, "That action does not exist.");
  }
});
