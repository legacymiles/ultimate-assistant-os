"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { admin, to } from "@/lib/business-phone/brand";
import type { NumberOrder } from "@/lib/business-phone/types";
import { useApi } from "./api";
import { many, pretty, usd } from "./format";
import { cap, kept, losing, monthOf, Ready, RetrySheet, stamp, State, stuckOrders, useBusiness, useRetry, type Business, type Connected, type Customer, type LogRow, type Ticket } from "./AdminParts";
import { calm, CORAL, INK, osc, syll, TEAL } from "./line";
import { Empty, Li, St, Trouble } from "./ui";
import "./css/admin.css";

const Wave = ({ flat }: { flat?: boolean }) => <svg className="w" viewBox="0 0 42 26" aria-hidden="true"><path d={flat ? "M1 13h12l3-6 4 12 3-6h18" : "M1 13h7c3 0 3-10 6-10s3 20 7 20 3-16 6-16 3 6 6 6h8"} fill="none" stroke={CORAL} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** Counts up to the figure once, then follows it. */
function Ticker({ cents }: { cents: number }) {
  const [now, setNow] = useState(cents), was = useRef(0);
  useEffect(() => {
    const from = was.current; was.current = cents;
    if (calm() || from === cents) return setNow(cents);
    let raf = 0; const t0 = performance.now();
    const f = (t: number) => { const p = Math.min(1, (t - t0) / 700); setNow(Math.round(from + (cents - from) * (1 - (1 - p) ** 3))); if (p < 1) raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => { cancelAnimationFrame(raf); was.current = 0; };
  }, [cents]);
  return <b className="num" data-component="number-ticker" aria-label={usd(cents)}>{usd(now)}</b>;
}

// ----- one line of money in; it splits in proportion to the dollars -------------------

type Part = "in" | "left" | "calls" | "ai" | "rent" | "card" | "cost";
function costs(d: Business) {
  const r = d.rates, sum = (f: (c: Customer) => number) => d.customers.reduce((a, c) => a + f(c), 0);
  const ai = Math.round(sum((c) => c.usage.ai_minutes) * r.estAiMinuteCents), rent = Math.round(sum((c) => c.numbers) * r.estNumberCents), card = Math.round(sum((c) => (c.revenueCents * r.cardPercent) / 100 + c.charges * r.cardFixedCents));
  return [{ k: "calls", name: "Calls and texts", cents: Math.max(0, d.totals.costCents - ai - rent - card) }, { k: "ai", name: "AI minutes", cents: ai }, { k: "rent", name: "Number rent", cents: rent }, { k: "card", name: "Card fees", cents: card }] as { k: Part; name: string; cents: number }[];
}
const bend = (a: number, y: number, b: number, z: number) => `M${a} ${y}C${(a + b) / 2} ${y} ${(a + b) / 2} ${z} ${b} ${z}`;
const wavy = (a: number, b: number, y: number, amp: number, k: number) => { let d = ""; for (let x = a; x <= b; x += 2) d += `${d ? "L" : "M"}${x} ${(y + amp * Math.min(1, Math.sin((Math.PI * (x - a)) / (b - a)) * 2) * syll(x * 1.9) * osc(x, 0, k)).toFixed(1)}`; return d; };

function Flow({ d, parts, lit }: { d: Business; parts: ReturnType<typeof costs>; lit: Part | "" }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0), t = d.totals;
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width))); o.observe(box.current!); return () => o.disconnect(); }, []);
  const dim = (k: Part) => (lit && lit !== k && !(lit === "cost" && parts.some((p) => p.k === k)) ? "" : undefined);
  const short = t.profitCents < 0, ph = w < 560, h = ph ? 400 : 430, full = ph ? 96 : 128, u = full / Math.max(t.revenueCents, t.costCents, 1), xs = ph ? w * 0.3 : w * 0.36, xl = w - (ph ? 140 : 178), xe = xl - 14, cy = ph ? 218 : 232;
  const pw = Math.max(0, t.profitCents) * u, cw = t.costCents * u, inW = t.revenueCents * u, top = cy - full / 2, pY = ph ? 120 : 108, cY = cy + cw * 0.15 + (ph ? 44 : 52), xm = ph ? xs + 38 : xs + 70, ends = ph ? [210, 262, 314, 366] : [218, 276, 334, 392];
  let y = cY - cw / 2;
  const arms = parts.map((p, i) => { const wide = p.cents * u, m = y + wide / 2; y += wide; return { ...p, wide, d: bend(xm, m, xe, ends[i]), end: ends[i] }; });
  return <div className="flow" ref={box} data-standout="line-that-splits">{w > 0 && <>
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${usd(t.revenueCents)} came in. Costs are about ${usd(t.costCents)}, which leaves ${usd(t.profitCents)}.`}>
      <g data-dim={dim("in")}>{inW > 0 && <rect x="0" y={top} width={xs + 1} height={inW} fill={INK} />}{inW > 40 && <path d={wavy(16, xs - 12, top + inW / 2, inW * 0.3, ph ? 0.2 : 0.13)} stroke="#e3f24f" strokeWidth={ph ? 2.5 : 3.5} strokeLinecap="round" strokeLinejoin="round" />}</g>
      {short && <rect x="0" y={top + inW} width={xs + 1} height={full - inW} fill={CORAL} opacity=".45" />}
      {pw > 0 && <g data-dim={dim("left")}><path d={bend(xs, top + pw / 2, xe, pY)} stroke={TEAL} strokeWidth={pw} /></g>}
      {cw > 0 && <g data-dim={dim("cost")}><path d={bend(xs, top + pw + cw / 2, xm, cY)} stroke={CORAL} strokeWidth={Math.max(2, cw)} /></g>}
      {arms.map((a) => a.cents > 0 && <g key={a.k} data-dim={dim(a.k)}><path d={a.d} stroke={CORAL} strokeWidth={Math.max(2, a.wide - 1.5)} /></g>)}
    </svg>
    <span className="lab big at" data-dim={dim("in")} style={{ left: ph ? 16 : 24, top: ph ? 16 : 22 }}>Paid by customers<b>{usd(t.revenueCents)}</b></span>
    <span className="lab" data-dim={dim("left")} style={{ left: xl, top: pY }}>{short ? "Short by" : "What is left"}<b className={short ? "c" : "t"} style={{ fontSize: ph ? 24 : 32, letterSpacing: "-.04em" }}>{usd(Math.abs(t.profitCents))}</b></span>
    {arms.map((a) => <span key={a.k} className="lab" data-dim={dim(a.k)} style={{ left: xl, top: a.end }}>{a.name}<b>{usd(a.cents)}</b></span>)}
    <span className="lab" data-dim={dim("cost")} style={{ left: ph ? 16 : 24, top: ph ? 348 : 380 }}>{ph ? "Estimated cost" : "Cost, estimated"}<b className="c" style={{ fontSize: ph ? 24 : 32, letterSpacing: "-.04em" }}>{usd(t.costCents)}</b></span></>}</div>;
}

function Money({ d }: { d: Business }) {
  const [lit, setLit] = useState<Part | "">(""), parts = costs(d), t = d.totals, used = d.customers.filter((c) => c.usage.call_minutes + c.usage.texts > 0), real = used.filter((c) => !c.estimated).length;
  const rows: [Part, string, number][] = [["in", "Paid by customers", t.revenueCents], ...parts.map((p): [Part, string, number] => [p.k, p.name, -p.cents]), ["left", t.profitCents < 0 ? "Short by" : "What is left", t.profitCents]];
  const now = rows.find(([k]) => k === lit), payers = d.customers.filter((c) => c.revenueCents > 0).length;
  const words = now && (now[0] === "in" ? `${usd(now[2])}, received from ${many(payers, "customer")}.` : `${now[1]}: ${usd(Math.abs(now[2]))}${t.revenueCents ? `, ${Math.round((Math.abs(now[2]) / t.revenueCents) * 100)}% of the money in` : ""}.`);
  return <section className="box split" aria-label="Where the money goes" onPointerLeave={() => setLit("")}>
    <Flow d={d} parts={parts} lit={lit} />
    <div className="sum2"><h2>Where {monthOf(d.since)}’s money went</h2><table className="tbl"><thead><tr><th>Part</th><th className="r">Amount</th></tr></thead><tbody>
      {rows.map(([k, n, v]) => <tr key={k} className={k === "left" ? "tot" : ""} tabIndex={0} onPointerEnter={() => setLit(k)} onFocus={() => setLit(k)} onBlur={() => setLit("")}><td>{n}</td><td className="r">{usd(v)}</td></tr>)}</tbody></table>
      <p aria-live="polite">{words ?? `${!used.length ? "Nobody has made a call or sent a text yet." : real ? `Calls and texts are Telnyx’s own charge for ${real} of ${used.length} accounts and estimated for the rest.` : "Calls and texts are estimated until Telnyx sends its charges."} AI minutes, number rent and card fees are always estimates.`}</p></div>
  </section>;
}

// ----- what needs the owner -------------------------------------------------------------

interface Todo { id: string; title: string; words: string; act: ReactNode; calls?: boolean }
const go = (href: string, words: string) => <Link className="btn line small" href={href}>{words}</Link>;

function todos(d: Business, tickets: Ticket[], conn: Connected | null, again: (o: NumberOrder) => void): Todo[] {
  const who = (id: string) => d.customers.find((c) => c.id === id)?.name ?? "A customer", out: Todo[] = [], slow = Date.now() - 10 * 60_000;
  const has = (k: string) => conn?.items.find((i) => i.key === k)?.ok;
  const off = conn ? [!has("TELNYX_API_KEY") && "the Telnyx key", !has("TELNYX_PUBLIC_KEY") && "the Telnyx public key", !conn.profiles && "calls and texts set up", !has("BUSINESS_PHONE_STRIPE_SECRET_KEY") && "the Stripe key", !has("BUSINESS_PHONE_STRIPE_WEBHOOK_SECRET") && "the Stripe webhook secret"].filter(Boolean) : [];
  if (off.length) out.push({ id: "conn", title: "Nobody can buy a number yet", words: `Still needed: ${off.join(", ")}.`, act: <Link className="btn teal small" href={admin("connections")}>Finish the setup</Link> });
  for (const t of tickets.filter((x) => x.urgent && x.status === "open")) out.push({ id: t.id, title: `Urgent: ${t.subject}`, words: `${who(t.tenant_id)} is waiting. Last message: ${stamp(t.updated_at)}.`, act: go(admin(`support?t=${t.id}`), "Answer"), calls: true });
  for (const o of stuckOrders(d)) out.push({ id: o.id, title: `${who(o.tenant_id)} is waiting for ${pretty(o.e164)}, and it was not bought`, words: `${o.error ?? "Telnyx gave no reason."} Try again, or ask them to pick another number.`, act: <button type="button" className="btn teal small" onClick={() => again(o)}>Order it again</button> });
  for (const p of d.failedPayments) out.push({ id: p.id, title: `${who(p.tenant_id)}: a ${usd(p.amount_cents)} payment failed`, words: `${stamp(p.at)}${p.detail ? `. ${p.detail}` : ""}. Their line keeps working while Stripe tries the card again.`, act: go(admin(`customers?c=${p.tenant_id}`), "Open customer") });
  for (const o of d.orders.filter((x) => (x.status === "queued" && x.error) || (["queued", "ordering", "ordered"].includes(x.status) && Date.parse(x.updated_at) < slow))) out.push({ id: o.id, title: `${who(o.tenant_id)} is still waiting for ${pretty(o.e164)}`, words: `${o.error ?? "Telnyx has not confirmed it yet."} The timer tries again by itself when it is connected.`, act: go(admin("numbers"), "See the order") });
  for (const c of d.customers.filter(losing)) out.push({ id: `loss-${c.id}`, title: `${c.name} costs about ${usd(-c.profitCents)} more than it pays`, words: c.over.length ? `They went past the plan. About ${usd(c.over.reduce((a, x) => a + x.cents, 0))} of extra use goes on the next bill.` : "Compare their use with the plan’s limits and price.", act: go(admin(`customers?c=${c.id}`), "Open customer"), calls: true });
  const open = tickets.filter((t) => !t.urgent && t.status === "open");
  if (open.length) out.push({ id: "tickets", title: `${many(open.length, "support request")} waiting for an answer`, words: open.slice(0, 2).map((t) => `${who(t.tenant_id)}: ${t.subject}`).join(". "), act: go(admin("support"), "Open support"), calls: true });
  return out;
}

const FIX: Record<string, [string, string]> = { numbers: ["numbers", "Open numbers"], billing: ["customers", "Open customers"], setup: ["connections", "Open connections"], admin: ["support", "Open support"], webhooks: ["logs", "See events"] };
function Problems({ rows, d }: { rows: LogRow[]; d: Business }) {
  const week = rows.filter((r) => Date.now() - Date.parse(r.at) < 7 * 864e5);
  return <section className="box" style={{ marginTop: 20 }}><div className="bh"><h2>Problems in the last 7 days</h2><Link className="btn quiet small" href={admin("logs?view=log")}>Whole log</Link></div>
    {week.length ? <ul className="todo">{week.slice(0, 5).map((r) => { const f = r.tenant_id && r.area !== "numbers" ? [`customers?c=${r.tenant_id}`, "Open customer"] : FIX[r.area] ?? ["logs?view=log", "See the log"]; return <li key={r.id}><Wave flat /><div><b>{r.message}</b><span>{[stamp(r.at), cap(r.area), d.customers.find((c) => c.id === r.tenant_id)?.name].filter(Boolean).join(". ")}</span></div>{go(admin(f[0]), f[1])}</li>; })}</ul>
      : <p style={{ padding: "10px 0 6px", color: "var(--ink-2)" }}>Nothing has gone wrong.</p>}
    {week.length > 5 && <p className="note">{many(week.length - 5, "more")} in the log.</p>}</section>;
}

function Leaves({ d }: { d: Business }) {
  const rank = (c: Customer) => (c.house ? 1e6 : c.percent === null ? (c.costCents ? -1e6 : 1e5) : c.percent), rows = d.customers.filter((c) => c.live).sort((a, b) => rank(a) - rank(b));
  if (!rows.length) return null;
  return <section className="box" style={{ marginTop: 20 }}><div className="bh"><h2>What each customer leaves you</h2><Link className="btn quiet small" href={admin("customers")}>All customers</Link></div>
    <table className="tbl fold tight" id="cust"><thead><tr><th>Customer</th><th>Plan</th><th>Status</th><th className="r">Paid</th><th className="r">Cost</th><th className="r">Left</th><th>Margin</th></tr></thead><tbody>
      {rows.slice(0, 25).map((c) => { const loss = c.profitCents < 0 && !c.house, p = c.percent; return <tr key={c.id} className={loss ? "loss" : ""}><td><Link href={admin(`customers?c=${c.id}`)}>{c.name}</Link></td><td data-l="Plan">{c.house ? "No subscription" : c.plan}</td><td data-l="Status">{losing(c) && c.status === "active" && c.subscription !== "past_due" ? <St kind="bad">Losing money</St> : <State c={c} />}</td>
        <td data-l="Paid" className="r">{usd(c.revenueCents)}</td><td data-l="Cost" className="r"><span>{usd(c.costCents)}{c.estimated ? " est." : ""}</span></td><td data-l="Left" className={`r ${loss ? "c" : ""}`}><b style={{ fontWeight: 600 }}>{usd(c.profitCents)}</b></td>
        <td data-l="Margin"><span>{p === null ? (c.house ? "Not sold" : "No payment yet") : <><span className="bar"><i className={p < 0 ? "neg" : ""} style={p < 0 ? { right: "70%", width: `${Math.min(30, -p * 0.7)}%` } : { left: "calc(30% + 1px)", width: `${p * 0.7}%` }} /></span><span className="num">{kept(p)}</span></>}</span></td></tr>; })}
    </tbody></table><p className="note">Cost is estimated from your rates in Plans. “est.” means Telnyx has not sent its charge for calls and texts yet.{rows.length > 25 ? ` Showing the 25 lowest of ${rows.length}.` : ""}</p></section>;
}

export function AdminOverview() {
  const biz = useBusiness(60), tickets = useApi<{ tickets: Ticket[] }>("admin?view=tickets", 60), logs = useApi<{ logs: LogRow[] }>("admin?view=logs&level=error", 60), conn = useApi<Connected>("admin?view=connections");
  const { busy, retry } = useRetry(biz.reload), [ask, setAsk] = useState<NumberOrder | null>(null);
  return <div className="pg-admin">
    <div className="dbar"><h1>Overview<small>{biz.data ? `${monthOf(biz.data.since)} so far, every customer.` : "This month, every customer."}</small></h1><Link className="btn line small" href={admin("connections")}>Check connections</Link><Link className="btn teal small" href={admin("numbers#import")}>Bring in a number</Link></div>
    <Ready from={biz} rows={4}>{(d) => {
      const t = d.totals, sold = d.customers.filter((c) => c.live && !c.house && !c.canceling && c.status === "active"), plansCents = sold.reduce((a, c) => a + c.planCents, 0), extras = sold.reduce((a, c) => a + c.extraNumbers, 0), out = t.paying - sold.length;
      const list = todos(d, tickets.data?.tickets ?? [], conn.data, setAsk), checking = tickets.loading || conn.loading;
      return <>
        <div className="now"><div><Ticker cents={t.mrrCents} />Monthly recurring revenue</div><div><b>{t.paying}</b>Active subscriptions, {many(t.customers, "customer")}</div><div><b>{t.numbers}</b>Numbers live</div><div>{t.percent === null ? <b>None</b> : <b className={t.percent < 30 ? "c" : "t"}>{kept(t.percent)}</b>}{t.percent === null ? "Margin, no payments yet" : "Estimated margin this month"}</div></div>
        <div className="cols wide" style={{ marginBottom: 20, alignItems: "stretch" }}>
          <section className="box"><div className="bh"><h2>Needs you</h2><span className="num" style={{ color: "var(--ink-2)" }}>{checking ? "Checking" : `${list.length} open`}</span></div>
            {[tickets, conn].map((l, i) => l.error && <div key={i} style={{ margin: "8px 0" }}><Trouble error={l.error} retry={() => void l.reload()} help={<span style={{ fontWeight: 400 }}>{i ? "Connections" : "Support requests"} could not be checked.</span>} /></div>)}
            {list.length ? <ul className="todo" data-component="animated-list">{list.map((x) => <li key={x.id}><Wave flat={!x.calls} /><div><b>{x.title}</b><span>{x.words}</span></div>{x.act}</li>)}</ul> : !checking && !tickets.error && !conn.error && <p style={{ padding: "14px 0", fontSize: 20 }}>Nothing is waiting for you.</p>}</section>
          <section className="box"><h2 style={{ paddingBottom: 10 }}>Use in the last 24 hours</h2>
            <Li a="Call minutes" b={d.today.call_minutes.toLocaleString("en-US")} c={`${t.callMinutes.toLocaleString("en-US")} this month`} /><Li a="Texts" b={d.today.texts.toLocaleString("en-US")} c={`${t.texts.toLocaleString("en-US")} this month`} /><Li a="AI minutes" b={d.today.ai_minutes.toLocaleString("en-US")} c={`${t.aiMinutes.toLocaleString("en-US")} this month`} />
            <h2 style={{ margin: "14px 0 0", paddingBottom: 10 }}>Recurring and received</h2><Li a={many(sold.length, "plan")} b={usd(plansCents)} c={out ? `${many(out, "customer")} leaving or paused ${out === 1 ? "is" : "are"} not counted` : undefined} />{extras > 0 && <Li a={many(extras, "extra number")} b={usd(t.mrrCents - plansCents)} />}
            {d.failedPayments.length > 0 && <Li a={many(d.failedPayments.length, "failed payment")} b={usd(-d.failedPayments.reduce((a, p) => a + p.amount_cents, 0))} />}<div className="li" style={{ fontWeight: 600 }}><span>Received in {monthOf(d.since)}</span><span className="num">{usd(t.revenueCents)}</span></div></section>
        </div>
        {!d.customers.length ? <section className="box" data-standout="line-that-splits"><Empty title="No customers yet" actions={<><Link className="btn teal" href={admin("connections#own")}>Connect my own number</Link><Link className="btn line" href={to("pricing")}>See the public prices</Link></>}><p>Money in, cost and what is left appear here after the first payment. Until then you can put your own number on the line and try everything.</p></Empty></section>
          : t.revenueCents || t.costCents ? <Money d={d} /> : <section className="box" data-standout="line-that-splits"><Empty title="No money in or out yet"><p>The first payment this month appears here, with what it cost you and what is left.</p></Empty></section>}
        {logs.data ? <Problems rows={logs.data.logs} d={d} /> : logs.error && <div style={{ marginTop: 20 }}><Trouble error={logs.error} retry={() => void logs.reload()} help={<span style={{ fontWeight: 400 }}>The problem log could not be read.</span>} /></div>}
        <Leaves d={d} />
        {ask && <RetrySheet order={ask} d={d} busy={busy} retry={retry} onClose={() => setAsk(null)} />}
      </>;
    }}</Ready></div>;
}
