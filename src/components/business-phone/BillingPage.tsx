"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { admin, to } from "@/lib/business-phone/brand";
import { isLive } from "@/lib/business-phone/plans";
import type { Plan, PlanLimits } from "@/lib/business-phone/types";
import { useApi } from "./api";
import { useDash } from "./Dash";
import { ask, endless, NotYours, plain, useStill, type Storefront } from "./DeskParts";
import { date, many, price, usd } from "./format";
import { CORAL, fit, INK, osc, syll, TEAL } from "./line";
import { Go, Li, Loaded, Sheet, St, Trouble, useDo, useSay } from "./ui";
import "./css/billing.css";

interface Bill {
  connected: boolean; house: boolean; plans: Plan[]; plan: Plan | null; limits: PlanLimits | null;
  invoices: { id: string; number: string | null; status: string | null; cents: number; at: string | null; url: string | null }[];
  subscription: { status: string; periodStart: string | null; periodEnd: string | null; canceling: boolean; priceCents?: number } | null;
  usage: { callMinutes: number; texts: number; aiMinutes: number }; extraNumbers: { count: number; cents: number };
}
interface Row { key: "call" | "text" | "ai"; name: string; unit: string; used: number; cap: number; end: number; over: number; rate: number; stops: boolean }

/** Every date here is within a month, so the year is left out. */
const near = (iso: string, tz?: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: tz });
const DAY = 864e5, num = (n: number) => Math.round(n).toLocaleString("en-US");
const includes = (p: Plan) => [many(p.limits.numbers, "number"), `${num(p.limits.callMinutes)} call minutes`, `${num(p.limits.texts)} texts`, p.limits.aiMinutes > 0 && `${num(p.limits.aiMinutes)} AI minutes`, p.limits.businessHours && "business hours", p.limits.textBack && "missed-call text-back", p.limits.ai && "AI receptionist"].filter(Boolean).join(", ");

export function BillingPage() {
  const { me } = useDash(), bill = useApi<Bill>(me.role === "agent" ? null : "me/billing"), store = useApi<Storefront>("public");
  if (me.role === "agent") return <div className="pg-billing"><div className="dbar"><h1>Billing<small>Plan, use and invoices</small></h1></div><NotYours title="Billing is for the account owner">Your login can use the phone, but it cannot see the plan or the invoices. Ask the account owner if something about the bill needs changing.</NotYours></div>;
  const d = bill.data, end = d?.subscription?.periodEnd, live = d && isLive(d.subscription as { status: "active" } | null);
  return <div className="pg-billing"><div className="dbar"><h1>Billing<small>{!d ? "Plan, use and invoices" : d.house ? "This account has no bill" : !live || !d.plan ? "No plan yet" : `${d.plan.name} plan${end ? `, ${d.subscription!.canceling ? "ends" : "renews"} ${near(end, me.business.settings.timezone)}` : ""}`}</small></h1></div>
    <Loaded from={bill} rows={3}>{(b) => <Body b={b} rates={store.data} ratesBad={store.error ? <Trouble error={store.error} retry={() => void store.reload()} /> : null} reload={bill.reload} />}</Loaded></div>;
}

function Body({ b, rates, ratesBad, reload }: { b: Bill; rates: Storefront | null; ratesBad: React.ReactNode; reload: () => Promise<void> }) {
  const { me, numbers, reloadMe, tz } = useDash(), { busy, run } = useDo(), { toast } = useSay();
  const [next, setNext] = useState<Plan | null>(null), [stopping, setStopping] = useState(false);
  const sub = b.subscription, live = isLive(sub as { status: "active" } | null), plan = live ? b.plan : null, l = b.limits, owner = me.role === "owner", paid = Boolean(plan && sub), may = owner && b.connected, over = me.business.settings.aiOverage;
  const end = sub?.periodEnd ?? "", start = Date.parse(sub?.periodStart ?? "") || Date.now(), fin = Date.parse(end) || Date.now(), gone = Math.min(1, Math.max(0, (Date.now() - start) / Math.max(DAY, fin - start))), left = Math.max(0, Math.ceil((fin - Date.now()) / DAY)), when = end ? near(end, tz) : "the end of the month";
  // A day or two of use says little about a month, so the guess waits for a tenth of it.
  const early = gone < 0.1, pace = (n: number) => (early ? n : Math.round(n / gone));
  const rows: Row[] = l && paid ? ([["call", "Call minutes", "call minutes", b.usage.callMinutes, l.callMinutes], ["text", "Texts", "texts", b.usage.texts, l.texts], ...(l.aiMinutes ? [["ai", "AI minutes", "AI minutes", b.usage.aiMinutes, l.aiMinutes] as const] : [])] as const).map(([key, name, unit, used, cap]) => { const stops = key === "ai" && over === "stop", to2 = stops ? Math.max(used, Math.min(cap, pace(used))) : pace(used); return { key, name, unit, used, cap, end: to2, over: Math.max(0, Math.ceil(to2 - cap)), rate: rates?.overage[key] ?? 0, stops }; }) : [];
  const extra = rows.reduce((n, r) => n + r.over * r.rate, 0), base = sub?.priceCents ?? plan?.price_cents ?? 0, ends = Boolean(sub?.canceling), total = (ends ? 0 : base + b.extraNumbers.cents) + extra, mine = numbers.data?.numbers.length;
  const act = (body: Record<string, unknown>, words: string, name: string) => run(async () => { await ask("me/billing", "POST", body); await Promise.all([reload(), reloadMe()]); setNext(null); setStopping(false); toast(words); scrollTo({ top: 0 }); }, name);
  const portal = () => void run(async () => { const { url } = await ask<{ url: string }>("me/billing", "POST", { action: "portal" }); location.assign(url); }, "portal");
  const resume = () => void act({ action: "resume" }, `Your plan stays on. It renews ${when}.`, "resume");
  const setOver = (aiOverage: "stop" | "charge") => void run(async () => { const r = await ask<{ warning: string | null }>("me/settings", "PATCH", { settings: { aiOverage } }); await reloadMe(); toast(r.warning ? plain(r.warning) : "Saved."); }, "over");
  const who = me.business.name;
  return <div className="stack">
    {sub?.status === "past_due" && may && <div className="tell bad"><span>The last payment did not go through. Your numbers keep working while the card is tried again.</span><Go type="button" className="btn fill small" busy={busy === "portal"} onClick={portal}>Update card</Go></div>}
    {ends && paid && <div className="tell"><span>Your plan ends on {when}. Calls and texts work until then.</span>{may && <Go type="button" className="btn fill small" busy={busy === "resume"} onClick={resume}>Keep my plan</Go>}</div>}
    {!b.connected && !b.house && <div className="tell"><span>Card payments are not connected yet, so a plan cannot be bought, changed or cancelled on this page.</span>{me.admin ? <Link className="btn fill small" href={admin("connections")}>Connect card payments</Link> : <Link className="btn fill small" href={to("dashboard/support")}>Ask support</Link>}</div>}
    {!owner && paid && <div className="tell"><span>Only the account owner can change the plan, the card or cancel.</span></div>}
    <section className="top2"><div className="plan1"><h2>{b.house ? "No plan needed" : plan?.name ?? "No plan"}</h2><p className="price num"><span data-component="number-ticker"><Count cents={b.house || !plan ? 0 : base} /></span><small>a month</small></p>
        <p>{b.house ? `${who} is run by the people who run this service, so it is not billed.` : !paid ? "Choose a plan to get a number and take calls." : ends ? `Everything works until ${when}, then it stops.` : `Renews ${when}.`}</p>
        <div className="acts">{!b.house && (paid ? may && <><a className="btn small" href="#plans">Change plan</a>{ends ? <Go type="button" className="btn small ghost" busy={busy === "resume"} onClick={resume}>Keep my plan</Go> : <button type="button" className="btn small ghost" onClick={() => setStopping(true)}>Cancel plan</button>}</> : <Link className="btn small" href={to("get-started")}>Get started</Link>)}</div></div>
      <div className="bill">{b.house ? <><h2>Used this month</h2><p>There is no limit and nothing to pay.</p><div style={{ marginTop: 10 }}><Li a="Call minutes" b={num(b.usage.callMinutes)} /><Li a="Texts" b={num(b.usage.texts)} /><Li a="AI minutes" b={num(b.usage.aiMinutes)} /><Li a="Phone numbers" b={mine === undefined ? "" : num(mine)} /></div></>
        : !paid ? <><h2>What a plan includes</h2><p>Pay by the month. There is no contract.</p><div style={{ marginTop: 10 }}>{b.plans.map((p) => <Li key={p.id} a={p.name} b={`${price(p.price_cents)} a month`} c={p.tagline} />)}</div></>
        : <><h2>{ends ? "Your last bill" : "Your next bill"}, {when}</h2><p>{early ? "The plan price and what is used so far. Extras are counted on the day." : "An estimate at the pace you are going. Extras are counted on the day."}</p>
          <div style={{ marginTop: 10 }}>{!ends && <Li a={`${plan!.name} plan`} b={usd(base)} />}{!ends && <Li a={b.extraNumbers.count ? many(b.extraNumbers.count, "extra number") : "Extra numbers"} b={usd(b.extraNumbers.cents)} c={b.extraNumbers.count ? rates && `${price(rates.extraNumberCents)} a month each` : `${l!.numbers} included${mine === undefined ? "" : `, ${mine} in use`}.`} />}
            {rows.filter((r) => r.over).map((r) => <Li key={r.key} a={`${early ? "" : "About "}${num(r.over)} extra ${r.unit}`} b={rates ? usd(r.over * r.rate) : ""} c={rates && `${usd(r.rate)} each above ${num(r.cap)}`} />)}{!rows.some((r) => r.over) && <Li a="Extra minutes and texts" b={usd(0)} c="You are inside your plan." />}
            <p className="sum2"><span>{early || !extra ? "Total" : "About"}</span><b className="num">{rates || !extra ? usd(total) : ""}</b></p></div>{ratesBad}<p className="note" style={{ fontSize: 16, margin: "8px 0 0" }}>Tax and credits are not in this total.</p></>}</div></section>
    {paid && <section className="box uses2"><div className="bh" style={{ margin: "0 0 4px" }}><h2>Used since {sub!.periodStart ? near(sub!.periodStart, tz) : "the last renewal"}</h2><span style={{ color: "var(--ink-2)", whiteSpace: "nowrap" }}>{many(left, "day")} left</span></div><div data-standout="usage-lines">{rows.map((r, i) => <Use key={r.key} r={r} seed={31 + i * 57} when={when} early={early} known={Boolean(rates)} />)}
      <div className="u nums"><div><b>Phone numbers</b><span className="num">{mine === undefined ? `${l!.numbers} included` : `${mine} in use, ${l!.numbers} included`}{b.extraNumbers.count > 0 && `, ${b.extraNumbers.count} extra at ${usd(b.extraNumbers.cents)} a month`}</span></div><Link className="btn line small" href={to("dashboard/numbers")}>Add a number{rates && mine !== undefined && mine >= l!.numbers ? `, ${price(rates.extraNumberCents)} a month` : ""}</Link></div></div></section>}
    {!b.house && <section className="box" id="plans" style={{ scrollMarginTop: 20 }}><h2 style={{ marginBottom: 12 }}>Plans</h2>{[...b.plans].map((p) => { const up = p.price_cents > base; return <div className="pr" key={p.id}><h3>{p.name}</h3><p className="p num" style={{ color: "var(--ink)" }}>{price(p.price_cents)}<small>a month</small></p><p>{includes(p)}</p>{p.id === plan?.id ? <St>Your plan</St> : !paid ? <Link className="btn teal small" href={to(`get-started?plan=${p.id}`)}>Choose {p.name}</Link> : may ? <button type="button" className={`btn ${up ? "teal" : "line"} small`} onClick={() => setNext(p)}>{up ? "Upgrade" : "Move down"} to {p.name.split(" ")[0]}</button> : <span />}</div>; })}
      {rates && <p className="note" style={{ marginTop: 4, fontSize: 16 }}>Extra call minutes are {usd(rates.overage.call)} each, extra texts {usd(rates.overage.text)} each, and an extra number is {price(rates.extraNumberCents)} a month. No contract.</p>}</section>}
    <div className="cols"><div className="stack">
        {paid && l!.ai && <section className="box"><h2 style={{ marginBottom: 6 }}>When AI minutes run out</h2><div role="radiogroup" aria-label="When AI minutes run out">{([["stop", "Stop the receptionist until the plan renews"], ["charge", rates ? `Keep going at ${usd(rates.overage.ai)} a minute` : "Keep going and pay for each minute"]] as const).map(([v, w]) => <label key={v} className="radio" style={{ paddingTop: 8, paddingBottom: 8 }}><input type="radio" name="over" checked={over === v} disabled={Boolean(busy) || !rates} onChange={() => setOver(v)} />{w}</label>)}</div>
          <p className="note" style={{ fontSize: 16 }}>{over === "stop" ? "Calls then go to your fallback phone or voicemail. No extra charge." : "The receptionist keeps answering. Extra minutes are added to your next bill."}</p></section>}
        {!b.house && <section className="box"><h2>Payment method</h2>{b.connected && paid ? <><p style={{ marginTop: 6, color: "var(--ink-2)" }}>Your card is kept by our card processor, not by us. See it or change it on their secure page, and you come back here after.</p>{owner && <Go type="button" className="btn line small" busy={busy === "portal"} onClick={portal}><span>See or update card</span></Go>}</> : <p style={{ marginTop: 6, color: "var(--ink-2)" }}>{b.connected ? "No card saved. You add one when you choose a plan." : "No card can be saved until card payments are connected."}</p>}</section>}</div>
      {!b.house && <section className="box"><h2 style={{ marginBottom: 6 }}>Invoices</h2>{b.invoices.length ? <table className="tbl fold"><thead><tr><th>Date</th><th>Invoice</th><th>Status</th><th className="r">Total</th><th><span className="hid">Open</span></th></tr></thead><tbody>{b.invoices.map((i) => { const [w, k] = ({ paid: ["Paid", ""], open: ["Not paid", "bad"], draft: ["Being made", "off"], uncollectible: ["Not paid", "bad"], void: ["Cancelled", "off"] } as Record<string, [string, "" | "bad" | "off"]>)[i.status ?? ""] ?? ["Being made", "off"], on = i.at ? date(i.at, tz) : "Not dated"; return <tr key={i.id}><td style={{ whiteSpace: "nowrap" }}>{on}</td><td data-l="Invoice" className="num">{i.number ?? "No number yet"}</td><td data-l="Status"><St kind={k}>{w}</St></td><td className="r num" data-l="Total">{usd(i.cents)}</td><td className="r">{i.url && <a className="btn quiet small" href={i.url} target="_blank" rel="noreferrer" aria-label={`${i.status === "open" ? "Pay" : "View"} invoice, ${on}`}>{i.status === "open" ? "Pay now" : "View"}</a>}</td></tr>; })}</tbody></table> : <p style={{ color: "var(--ink-2)" }}>{b.connected ? "No invoices yet. The first one appears after you choose a plan." : "Invoices appear here once card payments are connected."}</p>}</section>}</div>
    {next && plan && <Change from={plan} next={next} base={base} b={b} mine={mine ?? 0} rates={rates} when={when} busy={busy === "change"} go={() => void act({ action: "change", plan: next.id }, `You are on ${next.name} now.`, "change")} onClose={() => setNext(null)} />}
    {stopping && plan && <Sheet title="Cancel your plan?" onClose={() => setStopping(false)}><ul className="chg"><Step a={`Until ${when}`} b="Everything keeps working. You can change your mind any day before then." /><Step a={when} lose b={`Your ${mine ? many(mine, "number") : "numbers"} stop${mine === 1 ? "s" : ""} taking calls and texts${l!.ai ? ", and the receptionist stops answering" : ""}.`} /><Step a="Refunds" b="The days left are not refunded, because they keep working." /></ul><div className="acts"><Go type="button" className="btn danger" busy={busy === "cancel"} onClick={() => void act({ action: "cancel" }, `Your plan ends on ${when}.`, "cancel")}>Cancel on {when}</Go><button type="button" className="btn line" onClick={() => setStopping(false)}>Keep my plan</button></div></Sheet>}
  </div>;
}

const Step = ({ a, b, lose }: { a: string; b: string; lose?: boolean }) => <li className={lose ? "lose" : ""}><b>{a}</b><span>{b}</span></li>;

/** Says what the server really does: limits change now, the price difference is worked out by the card processor. */
function Change({ from, next, base, b, mine, rates, when, busy, go, onClose }: { from: Plan; next: Plan; base: number; b: Bill; mine: number; rates: Storefront | null; when: string; busy: boolean; go: () => void; onClose: () => void }) {
  const up = next.price_cents > base, a = from.limits, z = next.limits, gain = [z.ai && !a.ai && "an AI receptionist you can set up next", z.businessHours && !a.businessHours && "business hours", z.textBack && !a.textBack && "missed-call text-back"].filter(Boolean) as string[], lose = [a.businessHours && !z.businessHours && "business hours", a.textBack && !z.textBack && "missed-call text-back"].filter(Boolean) as string[];
  const extra = Math.max(0, mine - z.numbers), wide = `${many(z.numbers, "number")}, ${num(z.callMinutes)} call minutes and ${num(z.texts)} texts${z.aiMinutes ? `, ${num(z.aiMinutes)} AI minutes` : ""}`, past = [[b.usage.callMinutes, z.callMinutes, "call minutes"], [b.usage.texts, z.texts, "texts"]].filter(([u, c]) => (u as number) > (c as number)) as [number, number, string][];
  return <Sheet title={`${up ? "Upgrade" : "Move down"} to ${next.name}`} onClose={onClose}><ul className="chg"><Step a="Right away" b={`${wide}${gain.length ? `. You also get ${gain.join(", ")}` : ""}.`} />
    {a.ai && !z.ai && <Step a="You lose" lose b="The receptionist stops answering on all your numbers. Those calls go to your fallback phone or voicemail. Its setup is kept." />}{lose.length > 0 && <Step a="You lose" lose b={`${lose.join(" and ").replace(/^./, (c) => c.toUpperCase())}.`} />}
    {extra > 0 && <Step a="Your numbers" b={`${next.name} includes ${z.numbers}. You have ${mine}, so ${extra} ${extra === 1 ? "is" : "are"} billed as extra${rates ? ` at ${price(rates.extraNumberCents)} a month each` : ""}.`} />}{past.length > 0 && <Step a="Already used" lose b={`${past.map(([u, c, w]) => `${num(u)} ${w}, above the ${num(c)} included`).join(", and ")}. The extra is charged at your next renewal.`} />}
    <Step a={when} b={`${price(next.price_cents)} a month from then on. The price difference for the days left is worked out by the card processor and ${up ? "added to" : "taken off"} that bill.`} />{b.subscription?.canceling && <Step a="Still ending" lose b={`Your plan is set to end on ${when}. Changing it does not undo that. Press Keep my plan to stay.`} />}</ul>
    <div className="acts"><Go type="button" busy={busy} onClick={go}>{up ? "Upgrade" : "Move down"} now</Go><button type="button" className="btn line" onClick={onClose}>Keep {from.name}</button></div></Sheet>;
}

/** Counts up to the price once. */
function Count({ cents }: { cents: number }) {
  const [n, setN] = useState(cents);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setN(cents);
    let raf = 0, t0 = 0; const f = (t: number) => { t0 ||= t; const u = Math.min(1, (t - t0) / 700); setN(u < 1 ? Math.round((cents * (1 - (1 - u) ** 3)) / 100) * 100 : cents); if (u < 1) raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf);
  }, [cents]);
  return <><span aria-hidden="true">{price(n)}</span><span className="hid">{price(cents)}</span></>;
}

function Use({ r, seed, when, early, known }: { r: Row; seed: number; when: string; early: boolean; known: boolean }) {
  const cv = useStill((el) => {
    const w = el.clientWidth, h = el.clientHeight, g = fit(el, w, h, 2); if (!g) return;
    const top = Math.max(r.cap, r.end, 1) * 1.02, u1 = r.used / top, u2 = r.end / top, uc = r.cap / top; let col = "";
    for (let x = 3; x <= w - 3; x += 1.5) {
      const u = x / w, past = u > uc, on = r.used > 0 && u <= u1, soon = !on && u <= u2 && r.end > r.used, amp = on ? h * 0.4 * Math.min(1, x / 40) * syll(x * 1.8 + seed) : soon ? h * (past ? 0.26 : 0.2 * syll(x * 1.8 + seed)) : 0, y = h / 2 + amp * osc(x, seed, past ? 0.42 : 0.2), c = past ? (on || soon ? CORAL : "#15180e30") : on ? TEAL : soon ? "#8fc3b8" : "#15180e40";
      if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.lineWidth = on ? 3.4 : soon ? 2.6 : 2.4; g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y);
    }
    g.stroke(); g.fillStyle = INK; g.fillRect(Math.min(w - 2, uc * w) - 1.5, 8, 3, h - 16); if (r.used) { g.beginPath(); g.arc(Math.max(8, u1 * w), h / 2, 7, 0, 7); g.fill(); }
  });
  const out = r.stops && r.used >= r.cap, soonOut = r.stops && !out && r.end >= r.cap;
  return <div className="u"><div><b>{r.name}</b><span className="num">{num(r.used)} of {num(r.cap)}</span></div><canvas ref={cv} role="img" aria-label={`${r.name}: ${num(r.used)} used of ${num(r.cap)}${early ? "" : `, about ${num(r.end)} by ${when}`}`} />
    <div>{!r.used ? <span>Nothing used yet</span> : out ? <b className="over">Used up, so it has stopped</b> : soonOut ? <b className="over">The receptionist may stop early</b> : r.over ? <><b className="over num">{early ? "" : "About "}{num(r.over)} over{known ? `, ${usd(r.over * r.rate)}` : ""}</b>{!early && <span className="num">{num(r.end)} by {when}</span>}</> : <><b>Inside your plan</b>{!early && <span className="num">About {num(r.end)} by {when}</span>}</>}</div></div>;
}
