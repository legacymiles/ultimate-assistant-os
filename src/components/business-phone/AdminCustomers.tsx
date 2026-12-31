"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { admin, to } from "@/lib/business-phone/brand";
import type { Texting } from "@/lib/business-phone/types";
import { useApi } from "./api";
import { date, many, pretty, usd } from "./format";
import { cap, exact, kept, losing, monthOf, post, Ready, Seek, State, stamp, STEP, useBusiness, type Business, type Connected, type Customer, type LogRow } from "./AdminParts";
import { CORAL, INK, osc, syll, TEAL } from "./line";
import { Empty, Field, Go, Li, Loaded, Sheet, St, Tabs, useDo, useSay } from "./ui";
import "./css/admin-customers.css";

const FILTER = {
  all: ["All", () => true], look: ["Needs a look", (c: Customer) => losing(c) || c.subscription === "past_due" || c.status === "suspended"], ok: ["Active", (c: Customer) => c.live && !c.house && c.subscription !== "past_due" && c.status === "active" && !c.canceling],
  leaving: ["Leaving", (c: Customer) => c.canceling], paused: ["Paused", (c: Customer) => c.status === "suspended"], none: ["No plan", (c: Customer) => !c.live],
} satisfies Record<string, [string, (c: Customer) => boolean]>;
type Filter = keyof typeof FILTER;
const rank = (c: Customer) => (c.house ? 8e9 : !c.live ? 9e9 : c.percent === null ? (c.costCents ? -9e8 : 7e9) : c.percent);
const SORT = { worst: ["Lowest margin first", (a: Customer, b: Customer) => rank(a) - rank(b)], name: ["Name, A to Z", (a: Customer, b: Customer) => a.name.localeCompare(b.name)], pay: ["Paid most first", (a: Customer, b: Customer) => b.revenueCents - a.revenueCents], fresh: ["Newest first", (a: Customer, b: Customer) => Date.parse(b.since) - Date.parse(a.since)] } satisfies Record<string, [string, (a: Customer, b: Customer) => number]>;
type Sort = keyof typeof SORT;

const KIND = [["call_minutes", "Call minutes", "callMinutes"], ["texts", "Texts", "texts"], ["ai_minutes", "AI minutes", "aiMinutes"]] as const;
/** The month's use, or the billing period's when that is what went past the plan. */
const usedOf = (c: Customer, [k, , lim]: (typeof KIND)[number]) => { const over = c.over.find((o) => o.kind === k), of = c.house ? 0 : c.limits?.[lim] ?? 0; return { over, of, n: over ? of + over.qty : Math.round((c.live ? c.billed : c.usage)[k]) }; };
const nearest = (c: Customer) => KIND.map((k) => ({ name: k[1], ...usedOf(c, k) })).filter((x) => x.of).sort((a, b) => b.n / b.of - a.n / a.of)[0];

/** The voice line runs as far as they have used. Past the plan's limit it turns coral. */
const wave = (x0: number, x1: number, h: number, seed: number) => { let d = ""; for (let x = x0; x <= x1; x += 1.5) d += `${d ? "L" : "M"}${x.toFixed(1)} ${(h / 2 + h * 0.4 * Math.min(1, (x - x0) / 12 + 0.05, (x1 - x) / 12 + 0.05) * syll(x * 2.1 + seed) * osc(x, seed, 0.22)).toFixed(1)}`; return d; };
function Used({ w, h, n, of, seed }: { w: number; h: number; n: number; of: number; seed: number }) {
  const max = Math.max(of || 1, n), xu = Math.max(4, (n / max) * (w - 4)), xc = of ? (of / max) * (w - 4) : w - 4;
  return <><path d={`M2 ${h / 2}H${w - 2}`} stroke="#15180e2e" />{n > 0 && <path d={wave(2, Math.min(xu, xc), h, seed)} stroke={TEAL} />}{of > 0 && n > of && <path d={wave(xc, xu, h, seed)} stroke={CORAL} />}{of > 0 && <path d={`M${xc} 2V${h - 2}`} stroke={INK} style={{ strokeWidth: 2 }} />}</>;
}

const TEXTING: [Texting, string][] = [["not_started", "Not started"], ["submitted", "Sent, waiting for the carriers"], ["approved", "Approved"], ["rejected", "Rejected"]];

function Panel({ c, d, test, changed }: { c: Customer; d: Business; test: boolean; changed: (id: string, was: Partial<Customer>) => void }) {
  const logs = useApi<{ logs: LogRow[] }>("admin?view=logs"), { busy, run } = useDo(), { toast } = useSay(), [ask, setAsk] = useState(false), [warning, setWarning] = useState("");
  const paused = c.status === "suspended", month = monthOf(d.since), nums = d.numbers.filter((n) => n.tenant_id === c.id), orders = d.orders.filter((o) => o.tenant_id === c.id && o.status !== "active"), due = c.over.reduce((a, x) => a + x.cents, 0), failed = d.failedPayments.find((p) => p.tenant_id === c.id), bad = orders.find((o) => o.status === "failed");
  const setTexting = (v: Texting, undo = true) => run(async () => { const was = c.texting; await post("texting", { id: c.id, status: v }); changed(c.id, { texting: v }); toast(`${c.name}: texting ${TEXTING.find(([k]) => k === v)![1].toLowerCase()}.`, undo ? () => void setTexting(was, false) : undefined); }, "texting");
  const turn = () => run(async () => {
    const next = paused ? "active" : "suspended", r = await post<{ billing: boolean; warning?: string }>("account", { id: c.id, status: next });
    changed(c.id, { status: next }); setAsk(false); setWarning(r.warning ?? ""); void logs.reload();
    if (!r.warning) toast(`${c.name} is ${paused ? "back on" : "paused"}.${r.billing ? ` Card payments are ${paused ? "running again" : "paused too"}.` : " There was no Stripe plan to change."}`);
  }, "account");
  const shown = KIND.filter((k) => c.house || usedOf(c, k).of || c.usage[k[0]] + c.billed[k[0]] > 0), stripeUrl = c.stripeCustomer && `https://dashboard.stripe.com/${test ? "test/" : ""}customers/${encodeURIComponent(c.stripeCustomer)}`;
  const note = c.status === "suspended" ? <div className="tell bad"><span>Paused. Their calls are turned away and they cannot call, text or buy numbers. Nothing is deleted.</span></div>
    : c.house ? <div className="tell good"><span>This is your own line. It has no subscription and no limits, and Telnyx’s charges for it are yours.</span></div>
    : c.subscription === "past_due" ? <div className="tell bad"><span>{failed ? `A ${usd(failed.amount_cents)} payment failed (${stamp(failed.at)}).` : "Their last payment failed."} Everything keeps working while Stripe tries the card again.</span></div>
    : bad ? <div className="tell bad"><span>{pretty(bad.e164)} was not bought. {bad.error}</span><Link className="btn line small" href={admin("numbers")}>See the order</Link></div>
    : losing(c) ? <div className="tell bad"><span>This customer cost about {usd(-c.profitCents)} more than it paid in {month}.{due ? ` About ${usd(due)} of extra use goes on the ${c.renews ? `${date(c.renews)} ` : "next "}bill.` : ""}</span></div>
    : c.canceling ? <div className="tell"><span>They asked to cancel. {c.renews ? `The plan ends on ${date(c.renews)}, and` : "The plan is ending, and"} no more payments are taken.</span></div> : null;
  return <div className="panel">{warning && <div className="tell bad" role="alert" style={{ marginBottom: 10 }}><span>{warning}</span>{stripeUrl ? <a className="btn fill small" href={stripeUrl} target="_blank" rel="noopener">Open in Stripe</a> : <a className="btn fill small" href="https://dashboard.stripe.com/customers" target="_blank" rel="noopener">Open Stripe</a>}</div>}{note}
    <div className="lines" data-standout="usage-line" style={{ marginTop: 14 }}>{c.live && c.usage.call_minutes + c.usage.texts + c.usage.ai_minutes + c.billed.call_minutes + c.billed.texts + c.billed.ai_minutes + c.over.length > 0 ? shown.map((k, i) => { const u = usedOf(c, k); return <div className="ln" key={k[0]}><span>{k[1]}</span><svg viewBox="0 0 560 58" preserveAspectRatio="none" role="img" aria-label={`${u.n} used${u.of ? ` of ${u.of}` : ""}`}><Used w={560} h={58} n={u.n} of={u.of} seed={c.name.length + i * 7} /></svg>
      <span className="num">{u.n.toLocaleString("en-US")}{u.of ? ` of ${u.of.toLocaleString("en-US")}` : c.house ? ", no limit" : ", not in their plan"}<small className={u.over ? "c" : ""}>{u.over ? `${u.over.qty.toLocaleString("en-US")} over this billing period, about ${usd(u.over.cents)}` : c.live && !c.house ? "Used this billing period" : `Used in ${month}`}</small></span></div>; })
      : <p style={{ padding: "16px 0" }}>{c.live ? `No calls or texts in ${month} yet.` : c.subscription ? "Their plan is not running, so calls to their numbers are not answered." : "Signed up but has not paid. Nothing is charged and nothing is bought."}</p>}</div>
    <div className="three"><div><h3>{c.house ? "Account" : "Subscription"}</h3><Li a="Plan" b={c.house ? "None needed" : c.plan ? `${c.plan}${c.planCents ? `, ${usd(c.planCents)}` : ""}` : "None"} />{c.subscription && !c.house && <Li a="Payment status" b={cap(c.subscription.replace(/_/g, " "))} />}{c.subscription && c.renews && !c.house && <Li a={c.canceling ? "Ends" : "Renews"} b={date(c.renews)} />}{c.extraNumbers > 0 && <Li a={many(c.extraNumbers, "extra number")} b={`${usd(c.monthlyCents - c.planCents)} a month`} />}<Li a="Customer since" b={date(c.since)} />{c.email && <Li a="Email" b={<span style={{ fontWeight: 400 }}>{c.email}</span>} />}</div>
      <div><h3>{month}, estimated</h3><Li a="Paid" b={usd(c.revenueCents)} /><Li a={c.estimated ? "Cost, all estimated" : "Cost, partly Telnyx’s own charge"} b={usd(c.costCents)} /><Li a={c.profitCents < 0 ? "Short by" : "Left"} b={<span className={c.profitCents < 0 && !c.house ? "c" : ""}>{usd(Math.abs(c.profitCents))}{c.percent === null ? "" : `, ${kept(c.percent)}`}</span>} />{due > 0 && <Li a="Extra use on the next bill" b={`about ${usd(due)}`} />}
        <h3 style={{ paddingTop: 18 }}>Numbers and orders</h3>{nums.map((n) => <Li key={n.id} a={pretty(n.e164)} b={n.label || "No label"} />)}{orders.slice(0, 5).map((o) => <Li key={o.id} a={pretty(o.e164)} b={<St kind={STEP[o.status][0]}>{STEP[o.status][1]}</St>} c={o.error} />)}{!nums.length && !orders.length && <p style={{ color: "var(--ink-2)" }}>No numbers.</p>}</div>
      <div><h3>Texting registration</h3><Field label="Where the carriers stand" help={c.house ? "Register your business in Telnyx, then mark it here." : "Register this business in Telnyx, then mark it here. The customer sees it on their pages."}><select value={c.texting} disabled={busy === "texting"} onChange={(e) => void setTexting(e.target.value as Texting)}>{TEXTING.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Field>
        <a className="btn quiet small" style={{ margin: "6px 0 14px -14px" }} href="https://portal.telnyx.com/#/messaging-10dlc/brands" target="_blank" rel="noopener">Open registration in Telnyx</a>
        <h3>Latest log</h3><Loaded from={logs} rows={1}>{(l) => { const mine = l.logs.filter((x) => x.tenant_id === c.id).slice(0, 4); return mine.length ? <>{mine.map((x) => <Li key={x.id} a={x.message} c={exact(x.at)} />)}</> : <p style={{ color: "var(--ink-2)" }}>Nothing recent for this customer.</p>; }}</Loaded></div></div>
    <div className="pact">{stripeUrl && <a className="btn line small" href={stripeUrl} target="_blank" rel="noopener">Open in Stripe</a>}{c.email && !c.house && <a className="btn line small" href={`mailto:${c.email}`}>Email {c.name}</a>}{c.house && <Link className="btn line small" href={admin("numbers#import")}>Bring in another number</Link>}<button type="button" className={`btn small ${paused ? "teal" : "quiet c"}`} onClick={() => setAsk(true)}>{paused ? "Turn service back on" : "Pause service"}</button></div>
    {ask && <Sheet title={paused ? `Turn ${c.name} back on?` : `Pause ${c.name}?`} onClose={() => setAsk(false)}>
      {paused ? <><p>Their numbers start answering again right away, with the same settings as before.</p>{!c.house && <p style={{ marginTop: 12 }}><b>Collecting from their card starts again too.</b> The next bill is charged as normal. Bills that came due while they were paused are not charged.</p>}</>
        : <><p>Calls to their {c.numbers === 1 ? "number" : c.numbers ? `${c.numbers} numbers` : "numbers"} are turned away, and they cannot call, text or buy numbers. Nothing is deleted, and you can turn it back on here.</p>{!c.house && <p style={{ marginTop: 12 }}><b>This also pauses collecting from their card.</b> Bills that come due while they are paused are not charged. Money already paid is not sent back.</p>}</>}
      <div className="acts"><Go type="button" className={`btn ${paused ? "teal" : "danger"}`} busy={busy === "account"} onClick={() => void turn()}>{paused ? "Turn service back on" : "Pause service"}</Go><button type="button" className="btn line" onClick={() => setAsk(false)}>Keep it as it is</button></div></Sheet>}
  </div>;
}

export function AdminCustomers() {
  const biz = useBusiness(60), conn = useApi<Connected>("admin?view=connections"), open = useSearchParams().get("c") ?? "";
  const [f, setF] = useState<Filter>("all"), [q, setQ] = useState(""), [sort, setSort] = useState<Sort>("worst");
  const setOpen = (id: string) => window.history.replaceState(null, "", id ? `?c=${encodeURIComponent(id)}` : window.location.pathname);
  const d = biz.data;
  const hits = useMemo(() => {
    if (!d) return [];
    const s = q.trim().toLowerCase(), n = s.replace(/\D/g, "");
    return d.customers.filter(FILTER[f][1]).filter((c) => !s || `${c.name} ${c.email}`.toLowerCase().includes(s) || (n.length > 2 && d.numbers.some((x) => x.tenant_id === c.id && x.e164.includes(n)))).sort(SORT[sort][1]);
  }, [d, f, q, sort]);
  const changed = (id: string, patch: Partial<Customer>) => { biz.set((was) => ({ ...was, customers: was.customers.map((c) => (c.id === id ? { ...c, ...patch } : c)) })); void biz.reload(); };
  return <div className="pg-admin-customers"><div className="dbar"><h1>Customers<small>{d ? `${monthOf(d.since)} so far. ` : ""}Open a row for everything about it.</small></h1></div>
    <Ready from={biz}>{(b) => !b.customers.length ? <section className="box" data-standout="usage-line" data-component="expandable-card"><Empty title="No customers yet" actions={<Link className="btn teal" href={to("get-started")}>See the sign-up page</Link>}><p>A business appears here as soon as someone signs up, before they pay.</p></Empty></section> : <>
      <div className="tools"><Tabs label="Show" now={f} pick={setF} list={(Object.keys(FILTER) as Filter[]).map((k) => [k, `${FILTER[k][0]} ${b.customers.filter(FILTER[k][1]).length}`])} /><Seek value={q} set={setQ} hint="Name, email or number" label="Find a customer" /><select className="sel" aria-label="Sort customers" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>{(Object.keys(SORT) as Sort[]).map((k) => <option key={k} value={k}>{SORT[k][0]}</option>)}</select></div>
      <section className="box" data-component="expandable-card" data-standout="usage-line">{hits.length ? <table className="tbl fold tight" id="list"><thead><tr><th>Customer</th><th>Plan</th><th>Status</th><th className="r">Numbers</th><th>Closest to its limit</th><th className="r">Paid</th><th className="r">Cost, est.</th><th className="r">Left</th></tr></thead><tbody>
        {hits.map((c) => { const on = open === c.id, t = nearest(c); return [<tr key={c.id} className="cu" aria-expanded={on} onClick={() => setOpen(on ? "" : c.id)}><td><button type="button" className="go" aria-expanded={on} aria-label={`${on ? "Close" : "Open"} ${c.name}`}><svg viewBox="0 0 12 14" aria-hidden="true"><path d="M2 1l8 6-8 6z" fill="currentColor" /></svg>{c.name}</button></td><td data-l="Plan">{c.house ? "Your own" : c.plan ?? "None"}</td><td data-l="Status"><State c={c} /></td><td data-l="Numbers" className="r">{c.numbers}</td>
          <td data-l="Closest to its limit" className="full">{t && t.n ? <><svg className="ul" viewBox="0 0 168 26" preserveAspectRatio="none" aria-hidden="true"><Used w={168} h={26} n={t.n} of={t.of} seed={c.name.length} /></svg><small>{t.name} {t.n.toLocaleString("en-US")} of {t.of.toLocaleString("en-US")}</small></> : <small>{c.house ? `${many(Math.round(c.usage.call_minutes), "call minute")}, no limit` : "Nothing used yet"}</small>}</td>
          <td data-l="Paid" className="r">{usd(c.revenueCents)}</td><td data-l="Cost, est." className="r">{usd(c.costCents)}</td><td data-l="Left" className="r"><b className={c.profitCents < 0 && !c.house ? "c" : ""} style={{ fontWeight: 600 }}>{usd(c.profitCents)}</b><small>{c.percent === null ? "" : kept(c.percent)}</small></td></tr>,
          on && <tr key={`${c.id}-open`} className="det"><td className="open" colSpan={8}><Panel c={c} d={b} test={Boolean(conn.data?.stripeTest)} changed={changed} /></td></tr>]; })}</tbody></table>
        : <Empty actions={<button type="button" className="btn line small" onClick={() => { setQ(""); setF("all"); }}>Show all customers</button>}><p>{q.trim() ? `No customer matches “${q.trim()}”${f === "all" ? "" : ` in ${FILTER[f][0]}`}.` : `No customer is in ${FILTER[f][0]}.`}</p></Empty>}</section></>}</Ready></div>;
}
