"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { admin } from "@/lib/business-phone/brand";
import type { NumberOrder, OrderStatus } from "@/lib/business-phone/types";
import { useApi } from "./api";
import type { Me } from "./Dash";
import { date, pretty, usd } from "./format";
import { HouseForm, post, Ready, RetrySheet, Seek, stamp, STEP, stuckOrders, useBring, useBusiness, useRetry, useStill, type Business } from "./AdminParts";
import { CORAL, ends, INK, osc, syll, TEAL } from "./line";
import { Empty, Field, Go, Sheet, St, Tabs, useDo, useSay } from "./ui";
import "./css/admin-numbers.css";

const STOPS = ["awaiting_payment", "queued", "ordering", "ordered", "active"] as const;
type Stop = (typeof STOPS)[number];
const SAYS: Record<OrderStatus, string> = { awaiting_payment: "On Stripe’s payment page", queued: "Next to be bought", ordering: "Asking Telnyx for it now", ordered: "Waiting for Telnyx to confirm", active: "Bought and connected", failed: "Telnyx refused it", canceled: "Never paid" };
const WHY: Record<OrderStatus, string> = { awaiting_payment: "Nothing is bought until they pay", queued: "Next to be bought", ordering: "Being bought", ordered: "Telnyx has it and has not confirmed yet", active: "Bought and connected", failed: "Telnyx gave no reason", canceled: "The payment page closed before anyone paid" };

/** One line through the five steps. It moves where an order is being worked and is flat where nothing waits. */
function Track({ d, pick, setPick }: { d: Business; pick: Stop | ""; setPick: (s: Stop | "") => void }) {
  const at = STOPS.map((s) => d.orders.filter((o) => o.status === s)), late = at[1].some((o) => o.error), name = (id: string) => d.customers.find((c) => c.id === id)?.name ?? "A customer";
  const cv = useStill((g, w, h) => {
    const col = ["#8b9465", late ? CORAL : TEAL, TEAL, TEAL, TEAL], one = w / 5; g.lineWidth = 4;
    at.forEach((o, i) => { g.beginPath(); g.strokeStyle = o.length ? col[i] : "#15180e40"; for (let x = 0; x <= one; x += 2) { const X = i * one + x, a = o.length && i ? h * (i === 4 ? 0.44 : 0.3) * ends(x / one) * syll(X * 1.7 + 4) : 0; g.lineTo(X, h / 2 + a * osc(X, i, i === 1 ? 0.4 : 0.15)); } g.stroke(); });
    at.forEach((o, i) => { g.beginPath(); g.arc(i * one + 14, h / 2, 8, 0, 7); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); if (o.length) { g.beginPath(); g.arc(i * one + 14, h / 2, 3.5, 0, 7); g.fillStyle = INK; g.fill(); } });
  });
  return <><h2>Where every order is</h2><div className="stops" role="group" aria-label="Filter orders by step"><canvas ref={cv} aria-hidden="true" />{STOPS.map((s, i) => <button key={s} type="button" className="stop" aria-pressed={pick === s} onClick={() => setPick(pick === s ? "" : s)}><b>{at[i].length}</b><em>{STEP[s][1]}</em>{at[i][0] && <span className="num">{pretty(at[i][0].e164)}</span>}<small>{at[i][0] ? `${name(at[i][0].tenant_id)}. ${SAYS[s]}` : "None here"}</small></button>)}</div></>;
}

function Bring({ d, me, reload }: { d: Business; me: Me | null; reload: () => Promise<unknown> }) {
  const b = useBring(), { busy, run } = useDo(), { toast } = useSay(), [own, setOwn] = useState(false), [ask, setAsk] = useState("");
  const live = d.customers.filter((c) => c.live).sort((x, y) => Number(y.house) - Number(x.house)), house = d.customers.find((c) => c.house), [picked, setTo] = useState(""), c = live.find((x) => x.id === picked) ?? live[0];
  const past = c && !c.house && c.limits && c.numbers >= c.limits.numbers, fee = usd(d.rates.extraNumberCents);
  const connect = (n: string) => run(async () => { await post("import", { id: c.id, number: n }); setAsk(""); toast(`${pretty(n)} is connected for ${c.name}. Callers reach voicemail until they choose who answers.`); b.clear(); await reload(); }, "bring", (e) => { if (e.status !== 400 && e.status !== 404) return; setAsk(""); b.no(e.message); return true; });
  const go = (e: FormEvent) => {
    e.preventDefault(); const n = b.number(); if (!n) return;
    const had = d.numbers.find((x) => x.e164 === n);
    if (had) return void b.no(`${pretty(n)} is already connected to ${d.customers.find((x) => x.id === had.tenant_id)?.name ?? "another customer"}.`);
    if (c.house) void connect(n); else setAsk(n);
  };
  return <section className="box" id="import" style={{ marginTop: 20, paddingTop: 26, paddingBottom: 28 }}><div className="own"><div><h2 className="big">Bring in a number you already own at Telnyx</h2><p style={{ color: "var(--ink-2)", maxWidth: "36em" }}>Bought there or moved there from another phone company. Connecting it points its calls and texts at this service. Telnyx keeps billing you for it as before.</p><div style={{ marginTop: 18 }}>{b.list}</div></div>
    <div className="fg">{c ? <form className="fg" noValidate onSubmit={go}>{b.input}<Field label="Who is it for?"><select value={c.id} onChange={(e) => setTo(e.target.value)}>{live.map((x) => <option key={x.id} value={x.id}>{x.name}{x.house ? " (your own)" : ""}</option>)}</select><span>{c.house ? "Your own line has no subscription, so nothing is added to a bill." : past ? `They already hold every number in their plan. This one adds ${fee} a month to their bill.` : `Included in their plan (${c.numbers + 1} of ${c.limits?.numbers ?? 0}).`}</span></Field><Go busy={busy === "bring"} disabled={Boolean(b.owned.error?.notConnected)}>Connect number</Go></form> : <p>Nobody here can hold a number yet. Set up your own line first.</p>}
      {!house && me && <div className="tell" style={{ marginTop: 6 }}><span>Use your own line here with no subscription.</span><button type="button" className="btn line small" onClick={() => setOwn(true)}>Set up my own line</button></div>}</div></div>
    {own && me && <Sheet title="Set up my own line" onClose={() => setOwn(false)}><HouseForm me={me} onDone={async (name) => { await reload(); setOwn(false); toast(`${name} is your own line. Choose a number for it.`); }} /></Sheet>}
    {ask && c && <Sheet title={`Connect ${pretty(ask)} for ${c.name}?`} onClose={() => setAsk("")}><p>Its calls and texts go to {c.name} from now on, and {c.name} decides who answers.</p><p style={{ marginTop: 12 }}>{past ? <b>{fee} a month is added to their bill, because their plan is full.</b> : "It fits in their plan, so their bill stays the same."}</p><div className="acts"><Go type="button" busy={busy === "bring"} onClick={() => void connect(ask)}>Connect number</Go><button type="button" className="btn line" onClick={() => setAsk("")}>Not now</button></div></Sheet>}
  </section>;
}

export function AdminNumbers() {
  const biz = useBusiness(20), me = useApi<Me>("me"), { busy, retry } = useRetry(biz.reload), [ask, setAsk] = useState<NumberOrder | null>(null);
  const [pick, setPick] = useState<Stop | "">(""), [tab, setTab] = useState<"orders" | "numbers">("orders"), [q, setQ] = useState("");
  const press = (o: NumberOrder) => (o.status === "ordered" ? void retry(o) : setAsk(o));
  return <div className="pg-admin-numbers"><div className="dbar"><h1>Numbers and orders<small>From paid to ringing.</small></h1><a className="btn teal small" href="#import">Bring in a number</a></div>
    <Ready from={biz}>{(d) => {
      const stuck = stuckOrders(d), lost = d.orders.filter((o) => o.status === "failed").length, who = (id: string) => d.customers.find((c) => c.id === id), s = q.trim().toLowerCase(), n = s.replace(/\D/g, ""), hit = (e164: string, id: string, label = "") => !s || `${who(id)?.name ?? ""} ${label}`.toLowerCase().includes(s) || (n.length > 1 && e164.includes(n));
      const orders = d.orders.filter((o) => (!pick || o.status === pick) && hit(o.e164, o.tenant_id)).sort((a, b) => Number(stuck.includes(b)) - Number(stuck.includes(a))), live = d.numbers.filter((x) => hit(x.e164, x.tenant_id, x.label)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      const owner = (id: string) => <Link href={admin(`customers?c=${id}`)}>{who(id)?.name ?? "Unknown customer"}</Link>, none = <Empty actions={<button type="button" className="btn line small" onClick={() => { setQ(""); setPick(""); }}>Show everything</button>}><p>Nothing matches{q.trim() ? ` “${q.trim()}”` : " this step"}.</p></Empty>;
      return <>{!d.orders.length && !d.numbers.length ? <section className="box" data-standout="number-line"><Empty title="No numbers and no orders" actions={<Link className="btn teal" href={admin("connections#own")}>Connect my own number</Link>}><p>Orders appear here the moment a customer goes to pay. You can also start with a number you already own at Telnyx.</p></Empty></section> : <>
        <section className="box track" data-standout="number-line" data-component="animated-beam">{lost > 0 && !pick && !d.orders.some((o) => (STOPS as readonly string[]).includes(o.status)) ? <h2>{lost === 1 ? "One order failed" : `${lost} orders failed`}<small style={{ display: "block", fontSize: 17, fontWeight: 400, letterSpacing: 0, color: "var(--ink-2)", marginTop: 4 }}>No other order is on its way.</small></h2> : <Track d={d} pick={pick} setPick={(p) => { setPick(p); setTab("orders"); }} />}
          {stuck.map((o) => { const c = who(o.tenant_id), room = c?.limits && c.numbers < c.limits.numbers; return <div className="brk" key={o.id}><b className="num c">{pretty(o.e164)}</b><p><b>{c?.name ?? "A customer"} is waiting, and this order failed.</b><br />{o.error ?? "Telnyx gave no reason."}{room ? " They can also pick a different number from their own page at no extra charge." : ""}</p><button type="button" className="btn fill small" onClick={() => setAsk(o)}>Order it again</button></div>; })}</section>
        <section className="box" style={{ marginTop: 20 }}><div className="tools" style={{ marginBottom: 8 }}><Tabs label="Show" now={tab} pick={(t) => { setTab(t); setPick(""); }} list={[["orders", `Orders ${d.orders.length}`], ["numbers", `Numbers live ${d.numbers.length}`]]} />{pick && <button type="button" className="btn quiet small" onClick={() => setPick("")}>Showing {STEP[pick][1].toLowerCase()}. Show all</button>}<Seek value={q} set={setQ} hint="Number or customer" label="Find a number or customer" /></div>
          {tab === "orders" ? (orders.length ? <><table className="tbl fold tight" id="ot"><thead><tr><th>Number</th><th>Customer</th><th>Step</th><th className="r">Tries</th><th>Last change</th><th>What happened</th><th><span className="hid">Action</span></th></tr></thead><tbody>
            {orders.map((o) => <tr key={o.id}><td className="num"><b style={{ fontWeight: 600 }}>{pretty(o.e164)}</b></td><td data-l="Customer">{owner(o.tenant_id)}</td><td data-l="Step"><St kind={STEP[o.status][0]}>{STEP[o.status][1]}</St></td><td data-l="Tries" className="r">{o.attempts}</td><td data-l="Last change" className="full num">{stamp(o.updated_at)}</td><td data-l="What happened" className="full">{(o.status === "failed" || o.status === "queued") && o.error ? o.error : WHY[o.status]}</td><td className="r full">{["queued", "ordered", "failed"].includes(o.status) && <Go type="button" className={`btn ${o.status === "failed" ? "teal" : "line"} small`} busy={busy === o.id} aria-label={`${o.status === "ordered" ? "Check" : o.status === "failed" ? "Order again" : "Retry"} ${pretty(o.e164)}`} onClick={() => press(o)}>{o.status === "ordered" ? "Check now" : o.status === "failed" ? "Order it again" : "Retry"}</Go>}</td></tr>)}</tbody></table>
            <p className="note">The timer carries on with queued and ordered numbers by itself once it is connected. A failed order waits for you.{d.orders.length >= 200 ? " These are the newest 200 orders." : ""}</p></> : d.orders.length ? none : <Empty><p>No orders yet. They appear the moment a customer goes to pay.</p></Empty>)
            : live.length ? <table className="tbl fold tight" id="nt"><thead><tr><th>Number</th><th>Customer</th><th>Label</th><th>Type</th><th>Here since</th><th>Status</th><th className="r">Telnyx rent</th></tr></thead><tbody>{live.map((x) => { const c = who(x.tenant_id), on = c?.live && c.status === "active"; return <tr key={x.id}><td className="num"><b style={{ fontWeight: 600 }}>{pretty(x.e164)}</b></td><td data-l="Customer">{owner(x.tenant_id)}</td><td data-l="Label">{x.label || "None yet"}</td><td data-l="Type">{x.number_type === "toll_free" ? "Toll-free" : "Local"}</td><td data-l="Here since">{date(x.created_at)}</td><td data-l="Status">{on ? <St>Live</St> : <St kind="bad">{c?.status === "suspended" ? "Paused" : "No plan"}</St>}</td><td data-l="Telnyx rent" className="r">{x.monthly_cost ? `${usd(x.monthly_cost * 100)} a month` : "See Telnyx"}</td></tr>; })}</tbody></table> : d.numbers.length ? none : <Empty><p>No number is live yet.</p></Empty>}
        </section></>}
        <Bring d={d} me={me.data} reload={() => Promise.all([biz.reload(), me.reload()])} />
        {ask && <RetrySheet order={ask} d={d} busy={busy} retry={retry} onClose={() => setAsk(null)} />}</>;
    }}</Ready></div>;
}
