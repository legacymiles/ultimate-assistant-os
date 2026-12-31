"use client";

// What the owner's pages share: the shapes the admin route returns, the words
// for each state, and the three jobs that more than one page can start.

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import { admin, to } from "@/lib/business-phone/brand";
import { toE164 } from "@/lib/business-phone/phone";
import type { OverageLine } from "@/lib/business-phone/plans";
import type { NumberOrder, OrderStatus, PhoneNumber, Plan, PlanLimits, Rates, Tenant, Texting, UsageTotals } from "@/lib/business-phone/types";
import { api, useApi, type Load } from "./api";
import type { Me } from "./Dash";
import { clock, date, day, pretty, usd } from "./format";
import { Icon } from "./icons";
import { fit } from "./line";
import { Field, Go, Loaded, Sheet, St, useDo, useSay } from "./ui";

export interface Customer {
  id: string; name: string; email: string; status: Tenant["status"]; texting: Texting; stripeCustomer: string | null; renews: string | null; limits: PlanLimits | null;
  extraNumbers: number; monthlyCents: number; over: OverageLine[]; house: boolean; since: string; plan: string | null; planCents: number; subscription: string | null; canceling: boolean;
  live: boolean; numbers: number; usage: UsageTotals; billed: UsageTotals; revenueCents: number; charges: number; costCents: number; profitCents: number; percent: number | null; estimated: boolean;
}
export interface Payment { id: string; tenant_id: string; amount_cents: number; detail: string; at: string }
export interface Business {
  since: string; customers: Customer[]; orders: NumberOrder[]; numbers: PhoneNumber[]; plans: Plan[]; rates: Rates; failedPayments: Payment[]; today: UsageTotals;
  totals: { mrrCents: number; customers: number; paying: number; numbers: number; revenueCents: number; costCents: number; profitCents: number; percent: number | null; callMinutes: number; texts: number; aiMinutes: number };
}
export interface Connected { items: { key: string; ok: boolean; what: string }[]; stripeTest: boolean; profiles: boolean; moved: boolean; webhooks: { telnyx: string; stripe: string; tick: string } }
export interface Ticket { id: string; tenant_id: string; subject: string; status: "open" | "answered" | "closed"; urgent: boolean; thread: { from: "customer" | "support"; by?: string; text: string; at: string }[]; created_at: string; updated_at: string }
export interface LogRow { id: string; level: "info" | "warn" | "error"; area: string; message: string; tenant_id: string | null; at: string }

export const post = <T = unknown>(action: string, more: Record<string, unknown> = {}) => api<T>("admin", "POST", { action, ...more });
export const useBusiness = (every = 0) => useApi<Business>("admin", every);

/** The month the figures cover. It starts at midnight UTC, so it is named in UTC. */
export const monthOf = (since: string) => new Date(since).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
/** "Today, 2:36 PM" or "December 2". */
export const stamp = (iso: string) => { const d = day(iso); return d === "Today" || d === "Yesterday" ? `${d}, ${clock(iso)}` : d; };
export const exact = (iso: string) => `${day(iso)}, ${clock(iso)}`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const kept = (p: number) => `${p < 0 ? "−" : ""}${Math.abs(p)}%`;

export const losing = (c: Customer) => c.profitCents < 0 && !c.house && c.revenueCents > 0;
export function State({ c }: { c: Customer }) {
  return c.status === "suspended" ? <St kind="bad">Paused</St> : c.house ? <St>Your own</St> : !c.subscription ? <St kind="off">No plan yet</St> : c.subscription === "past_due" ? <St kind="bad">Payment failed</St>
    : !c.live ? <St kind="off">{c.subscription.startsWith("incomplete") ? "Payment not finished" : "Plan ended"}</St> : c.canceling ? <St kind="warn">{c.renews ? `Ends ${date(c.renews)}` : "Leaving"}</St> : <St>Active</St>;
}

export const STEP: Record<OrderStatus, ["" | "warn" | "bad" | "off", string]> = { awaiting_payment: ["off", "Awaiting payment"], queued: ["warn", "Queued"], ordering: ["warn", "Ordering"], ordered: ["warn", "Ordered"], active: ["", "Active"], failed: ["bad", "Failed"], canceled: ["off", "Canceled"] };
/** Failed orders nobody has dealt with: the customer has not bought another number since, and does not hold this one. */
export const stuckOrders = (d: Pick<Business, "orders" | "numbers">) => d.orders.filter((o) => o.status === "failed" && !d.numbers.some((n) => n.e164 === o.e164)
  && !d.orders.some((x) => x.tenant_id === o.tenant_id && x.created_at > o.created_at && ["queued", "ordering", "ordered", "active"].includes(x.status)));

/** Every load here fails the same way, and Connections is where most of it is fixed. */
export const CheckLink = () => <Link className="btn quiet small" href={admin("connections")}>Check connections</Link>;
export const Ready = <T,>({ from, children, rows = 3 }: { from: Load<T>; rows?: number; children: (d: T) => ReactNode }) => <Loaded from={from} rows={rows} help={<CheckLink />}>{children}</Loaded>;
export const Seek = ({ value, set, hint, label }: { value: string; set: (v: string) => void; hint: string; label: string }) => <label className="seek"><Icon n="seek" /><input type="search" placeholder={hint} aria-label={label} value={value} onChange={(e) => set(e.target.value)} /></label>;

export function CopyBox({ text, name }: { text: string; name: string }) {
  const [said, setSaid] = useState("Copy"), code = useRef<HTMLElement>(null);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setSaid("Copied"); }
    catch (e) {
      reportCaught(e, "business-phone/copy");
      const r = document.createRange(); r.selectNodeContents(code.current!); getSelection()?.removeAllRanges(); getSelection()?.addRange(r);
      setSaid("Selected, now copy it");
    }
    setTimeout(() => setSaid("Copy"), 2200);
  };
  return <div className="copy"><code ref={code}>{text}</code><button type="button" className="btn line small" aria-label={`Copy ${name}`} onClick={() => void copy()}>{said}</button></div>;
}

/** A still drawing that is redrawn when its box or its data changes. */
export function useStill(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const ref = useRef<HTMLCanvasElement>(null), now = useRef(draw);
  const paint = () => { const c = ref.current, g = c && fit(c, c.clientWidth, c.clientHeight, 2); if (c && g) now.current(g, c.clientWidth, c.clientHeight); };
  useEffect(() => { now.current = draw; paint(); });
  useEffect(() => { const o = new ResizeObserver(paint); o.observe(ref.current!); return () => o.disconnect(); }, []);
  return ref;
}

// ----- buying a number again ---------------------------------------------------

/** What an order really came to, in words. Never says more than the server did. */
export function orderSays(o: NumberOrder): { good: boolean; words: string } {
  const n = pretty(o.e164);
  if (o.status === "active") return { good: true, words: `${n} is live.` };
  if (o.status === "ordered") return { good: true, words: `${n} is ordered. It turns active when Telnyx confirms it.` };
  if (o.status === "ordering") return { good: true, words: `${n} is being bought right now.` };
  return { good: false, words: `${n} was not bought. ${o.error ?? "Telnyx gave no reason."}` };
}
export function useRetry(done: () => Promise<unknown>) {
  const { busy, run } = useDo(), { toast, fail } = useSay();
  const retry = (o: NumberOrder) => run(async () => {
    const r = await post<{ order: NumberOrder }>("retry", { id: o.id }), s = orderSays(r.order);
    if (s.good) toast(s.words); else fail(new Error(s.words));
    await done();
  }, o.id);
  return { busy, retry };
}
export function RetrySheet({ order: o, d, onClose, busy, retry }: { order: NumberOrder; d: Business; onClose: () => void; busy: string; retry: (o: NumberOrder) => Promise<boolean> }) {
  const c = d.customers.find((x) => x.id === o.tenant_id), past = c && !c.house && c.limits && c.numbers >= c.limits.numbers;
  return <Sheet title={`Order ${pretty(o.e164)} again?`} onClose={onClose}>
    <p>This buys the number at Telnyx for <b>{c?.name ?? "this customer"}</b>, about {usd(o.monthly_cost ? o.monthly_cost * 100 : d.rates.estNumberCents)} a month on your Telnyx bill. An order Telnyx already took is never placed twice.</p>
    <p style={{ marginTop: 12 }}>{past ? `They already hold every number in their plan, so ${usd(d.rates.extraNumberCents)} a month is added to their bill.` : c?.house ? "Your own line has no subscription, so nothing is charged to a card here." : "Their card is not charged again."}</p>
    <div className="acts"><Go type="button" busy={busy === o.id} onClick={async () => { if (await retry(o)) onClose(); }}>Order it again</Go><button type="button" className="btn line" onClick={onClose}>Not now</button></div>
  </Sheet>;
}

// ----- the owner's own business ---------------------------------------------------

/** Makes the owner's own business, or turns the one they have into it. */
export function HouseForm({ me, onDone }: { me: Me; onDone: (name: string) => Promise<unknown> }) {
  const had = me.business, { busy, run } = useDo(), [name, setName] = useState(""), [bad, setBad] = useState(""), [ask, setAsk] = useState(false);
  const make = async () => {
    const as = had?.name ?? name.trim();
    if (await run(async () => { await post("house", { name: as }); await onDone(as); }, "house", (e) => { if (e.status !== 400) return; setBad(e.message); return true; })) setAsk(false);
  };
  const go = (e: FormEvent) => { e.preventDefault(); if (had) return setAsk(true); if (name.trim().length < 2) return setBad("Enter your business name."); void make(); };
  const paid = had && me.subscription && !["canceled", "incomplete_expired"].includes(me.subscription.status);
  return <><form className="fg" noValidate onSubmit={go}>
    {had ? <p>You already have <b>{had.name}</b> on this sign-in. Make it your own line and it runs with no subscription and no limits.</p>
      : <Field label="Business name" help="Callers hear this name when nobody picks up." error={bad}><input value={name} autoComplete="organization" maxLength={80} aria-invalid={Boolean(bad)} onChange={(e) => { setName(e.target.value); setBad(""); }} /></Field>}
    <Go className="btn fill" busy={busy === "house"}>{had ? `Use ${had.name} as my own line` : "Set up my business"}</Go></form>
    {ask && had && <Sheet title={`Make ${had.name} your own line?`} onClose={() => setAsk(false)}>
      <p>It keeps its numbers, calls and settings, and stops counting as a customer.</p>
      {paid && <p style={{ marginTop: 12 }}><b>Cancel its plan first.</b> {had.name} pays for a plan, and its card would keep being charged.</p>}
      <p style={{ marginTop: 12 }}>This page cannot turn it back into a paying customer.</p>
      <div className="acts">{paid ? <Link className="btn teal" href={to("dashboard/billing")}>Open Billing</Link> : <Go type="button" busy={busy === "house"} onClick={() => void make()}>Make it my own line</Go>}<button type="button" className="btn line" onClick={() => setAsk(false)}>Keep it as it is</button></div></Sheet>}</>;
}

// ----- numbers already owned at Telnyx ---------------------------------------------

export interface Owned { e164: string; status: string; usedBy: string | null }
/** The numbers in the owner's Telnyx account that nobody uses here, and a box to type one. */
export function useBring() {
  const owned = useApi<{ numbers: Owned[] }>("admin?view=owned"), free = owned.data?.numbers.filter((n) => !n.usedBy) ?? [];
  const [pick, setPick] = useState(""), [typed, setTyped] = useState(""), [bad, setBad] = useState(""), box = useRef<HTMLInputElement>(null);
  const chosen = typed ? "" : free.some((n) => n.e164 === pick) ? pick : free[0]?.e164 ?? "";
  const no = (words: string) => { setBad(words); box.current?.focus(); return null; };
  return {
    owned, no, clear: () => { setTyped(""); setPick(""); setBad(""); void owned.reload(); },
    /** The number to connect, or null after saying what is wrong. */
    number: () => { const n = typed ? toE164(typed) : chosen; if (!n) return no("Enter a 10 digit number, or choose one from the list."); return n; },
    list: <Loaded from={owned} rows={1} help={owned.error?.notConnected ? <Link className="btn fill small" href={admin("connections")}>Finish the setup</Link> : undefined}>{(d) => free.length
      ? <fieldset><legend style={{ fontWeight: 600 }}>In your Telnyx account, not used here yet</legend><div style={{ maxHeight: 420, overflow: "auto", padding: 3 }}>{free.map((n) => <label key={n.e164} className="radio num"><input type="radio" name="own" checked={chosen === n.e164} onChange={() => { setPick(n.e164); setTyped(""); setBad(""); }} />{pretty(n.e164)}<span>{/^\+18(00|33|44|55|66|77|88)/.test(n.e164) ? "Toll-free" : "Local"}{n.status !== "active" ? `, ${n.status.replace(/[-_]/g, " ")}` : ""}</span></label>)}</div></fieldset>
      : <div className="tell good"><span>{d.numbers.length ? "Every number in your Telnyx account is already used here." : "Your Telnyx account has no numbers yet."}</span></div>}</Loaded>,
    input: <Field label={free.length ? "Or type the number" : "Number you own at Telnyx"} error={bad}><input ref={box} inputMode="tel" autoComplete="off" placeholder="(937) 555-0100" value={typed} aria-invalid={Boolean(bad)} onChange={(e) => { setTyped(e.target.value); setBad(""); }} /></Field>,
  };
}
