"use client";

// The estimate uses the same overage() that writes the real bill.

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { to } from "@/lib/business-phone/brand";
import { DEFAULT_RATES, overage } from "@/lib/business-phone/plans";
import type { Storefront } from "@/lib/business-phone/server/storefront";
import type { Plan, PlanLimits, Rates } from "@/lib/business-phone/types";
import { many, price, usd } from "./format";
import { Icon } from "./icons";
import { burst, calm, CORAL, INK, TEAL } from "./line";
import { names, startPlan } from "./SiteFacts";
import { Li } from "./ui";
import { useTrace, Voice } from "./Voice";
import "./css/pricing.css";

type Props = Pick<Storefront, "plans" | "extraNumberCents"> & { over: Storefront["overage"] };
const DAYS = 22, LIM = { calls: [1, 60, 1], mins: [1, 10, 1], texts: [0, 9950, 50], nums: [1, 20, 1] } as const;
type Key = keyof typeof LIM;
type Want = Record<Key, number> & { share: number; stop: boolean };
const n0 = (n: number) => n.toLocaleString("en-US"), EACH: Record<string, string> = { call_minutes: "extra call minute", texts: "extra text", ai_minutes: "extra AI minute" };

export function estimate(p: Plan, s: Want, extraNumber: number, r: Rates) {
  const l = p.limits, min = s.calls * s.mins * DAYS, ai = Math.ceil(min * s.share), nums = Math.max(0, s.nums - l.numbers);
  // Stopping Riley at the limit means those minutes are never used.
  const lines = overage({ call_minutes: min, texts: s.texts, ai_minutes: l.ai ? (s.stop ? Math.min(ai, l.aiMinutes) : ai) : 0, provider_cost: 0 }, l, r);
  const extra = [...(nums ? [{ words: `${many(nums, "extra number")}, ${usd(extraNumber)} each`, cents: nums * extraNumber }] : []), ...lines.map((x) => ({ words: `${many(x.qty, EACH[x.kind])}, ${usd(x.cents / x.qty)} each`, cents: x.cents }))];
  return { p, extra, min, ai, ok: !s.share || l.ai, total: p.price_cents + extra.reduce((a, x) => a + x.cents, 0) };
}

const Minus = () => <svg viewBox="0 0 22 22" aria-hidden="true"><path d="M2 11h18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></svg>;
function Step({ k, now, set, less, more, label }: { k: Key; now: number; set: (k: Key, v: number) => void; less: string; more: string; label: string }) {
  const [draft, setDraft] = useState<string | null>(null), [lo, hi, by] = LIM[k];
  const move = (d: number) => { setDraft(null); set(k, now + d * by); };
  return <span className={`stp ${k === "texts" ? "wide" : ""}`}><button type="button" aria-label={less} disabled={now <= lo} onClick={() => move(-1)}><Minus /></button>
    <input name={k} className="num" inputMode="numeric" aria-label={label} maxLength={k === "texts" ? 4 : 2} value={draft ?? now} onFocus={(e) => e.currentTarget.select()} onBlur={() => setDraft(null)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setDraft(v); if (v) set(k, +v); }} onKeyDown={(e) => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); move(d); } }} />
    <button type="button" aria-label={more} disabled={now >= hi} onClick={() => move(1)}><Icon n="plus" /></button></span>;
}

/** The figure rolls to its new value. Screen readers get the sentence beside it instead. */
function Total({ cents }: { cents: number }) {
  const [now, setNow] = useState(cents), last = useRef(cents);
  useEffect(() => {
    const from = last.current, t0 = performance.now(); let raf = 0;
    if (calm() || from === cents) { last.current = cents; setNow(cents); return; }
    const step = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / 420)); last.current = Math.round(from + (cents - from) * (1 - (1 - k) ** 3)); setNow(last.current); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [cents]);
  const [a, b] = usd(now).split(".");
  return <p className="tot num" data-component="number-ticker" aria-hidden="true"><span>{a}</span><sup>.{b}</sup></p>;
}

const SHARES: [number, string][] = [[0, "none of them"], [0.25, "1 in 4"], [0.5, "half"], [1, "all of them"]];

function Estimate({ plans, extraNumberCents, over }: Props) {
  const [s, setS] = useState<Want>({ calls: 12, mins: 3, texts: 200, nums: 1, share: 0, stop: false }), [drag, setDrag] = useState(false);
  const rates: Rates = { ...DEFAULT_RATES, extraNumberCents, callMinuteCents: over.call, textCents: over.text, aiMinuteCents: over.ai };
  const set = (k: Key, v: number) => setS((w) => ({ ...w, [k]: Math.max(LIM[k][0], Math.min(LIM[k][1], Math.round(v) || 0)) }));
  const all = plans.map((p) => estimate(p, s, extraNumberCents, rates)), best = all.filter((b) => b.ok).sort((a, b) => a.total - b.total)[0], { p: plan, min, ai } = best, l = plan.limits;
  const talks = plans.some((p) => p.limits.ai), top = Math.max(5000, 1.25 * Math.max(...plans.map((p) => p.limits.callMinutes)));

  // A month of calls laid out by minutes, on a square-root scale so small shops can still aim.
  const pos = (m: number) => 0.045 + 0.91 * Math.sqrt(Math.min(m, top) / top), inv = (u: number) => top * Math.max(0, (u - 0.045) / 0.91) ** 2;
  const end = useRef(pos(min)), aim = useRef(pos(min)), tag = useRef<HTMLParagraphElement>(null);
  const { ref, wake } = useTrace({
    at: (u) => {
      const g = 0.043, i = Math.floor((u - 0.045) / g), a = 0.045 + i * g, to1 = end.current;
      if (u <= 0.045 || u >= to1) return { a: 0, c: u <= 0.045 ? INK : "#15180e4d" };
      return { a: burst(u, a + 0.003, Math.min(a + g - 0.003, to1)), c: inv(u) > l.callMinutes ? CORAL : s.share && (i * 0.618) % 1 < s.share ? TEAL : INK };
    },
    over: (g, w, h) => {
      end.current = calm() || drag ? aim.current : end.current + (aim.current - end.current) * 0.22;
      const x = end.current * w; g.fillStyle = INK; g.fillRect(x - 1.5, h * 0.2, 3, h * 0.6); g.beginPath(); g.arc(x, h / 2, 15, 0, 7); g.fill(); g.fillStyle = "#fff";
      for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x + d * 9, h / 2); g.lineTo(x + d * 3.5, h / 2 - 5); g.lineTo(x + d * 3.5, h / 2 + 5); g.fill(); }
      const n = tag.current; if (n) n.style.left = `${Math.max(20, Math.min(w - n.offsetWidth - 20, x - n.offsetWidth / 2))}px`;
    },
  });
  useEffect(() => { if (!drag) aim.current = pos(min); wake(900); }, [min, s.share, drag, wake]); // eslint-disable-line react-hooks/exhaustive-deps
  const slide = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(), u = Math.max(pos(DAYS * s.mins), Math.min(pos(60 * s.mins * DAYS), (e.clientX - r.left) / r.width)); aim.current = u; set("calls", inv(u) / DAYS / s.mins); wake(600); };
  const keys = (e: KeyboardEvent) => { const d = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 } as Record<string, number>)[e.key]; if (d) { e.preventDefault(); set("calls", s.calls + d); } if (e.key === "Home" || e.key === "End") { e.preventDefault(); set("calls", e.key === "Home" ? 1 : 60); } };
  const pick = (e: KeyboardEvent<HTMLElement>) => { const d = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]; if (!d) return; e.preventDefault(); const i = (SHARES.findIndex(([v]) => v === s.share) + d + SHARES.length) % SHARES.length; setS({ ...s, share: SHARES[i][0] }); (e.currentTarget.children[i] as HTMLElement).focus(); };
  const ticks = [...new Set(plans.map((p) => p.limits.callMinutes))].sort((a, b) => a - b).map((m) => { const w = plans.filter((p) => p.limits.callMinutes === m); return { m, words: w.length === plans.length ? "in every plan" : w.length === 1 ? `in ${w[0].name}` : w.length === 2 && plans.length === 3 ? "in the other two" : `in ${names(w)}` }; });
  const uses = [`${n0(min)} of ${many(l.callMinutes, "call minute")}`, `${n0(s.texts)} of ${many(l.texts, "text")}`, `${s.nums} of ${many(l.numbers, "number")}`, ...(s.share ? [`${n0(s.stop ? Math.min(ai, l.aiMinutes) : ai)} of ${many(l.aiMinutes, "AI minute")}`] : [])];
  const hint = "Drag it, or change the numbers above.";
  return <section className="est" id="estimate"><div className="in"><h1>See the whole bill before you pay it.</h1>
    <div className="ask">We take <Step k="calls" now={s.calls} set={set} label="Calls a day" less="Fewer calls a day" more="More calls a day" /> calls a&nbsp;day, about <Step k="mins" now={s.mins} set={set} label="Minutes each call" less="Fewer minutes each" more="More minutes each" /> minutes&nbsp;each. We send and get <Step k="texts" now={s.texts} set={set} label="Texts a month" less="Fewer texts a month" more="More texts a month" /> texts a&nbsp;month and need <Step k="nums" now={s.nums} set={set} label="Phone numbers" less="Fewer numbers" more="More numbers" /> phone&nbsp;{s.nums === 1 ? "number" : "numbers"}.
      {talks && <> Riley answers <span className="who4" role="radiogroup" aria-label="Calls Riley answers" onKeyDown={pick}>{SHARES.map(([v, n]) => <button key={v} type="button" role="radio" aria-checked={v === s.share} tabIndex={v === s.share ? 0 : -1} onClick={() => setS({ ...s, share: v })}>{n}</button>)}</span></>}</div></div>
    <div className="mline" data-standout="voice-line-estimator" role="slider" tabIndex={0} aria-label="Call minutes a month" aria-valuemin={DAYS * s.mins} aria-valuemax={60 * s.mins * DAYS} aria-valuenow={min} aria-valuetext={`${n0(min)} call minutes a month`} onKeyDown={keys}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag(true); slide(e); }} onPointerMove={(e) => { if (drag) slide(e); }} onPointerUp={() => setDrag(false)} onPointerCancel={() => setDrag(false)}><canvas ref={ref} aria-hidden="true" />
      {ticks.map(({ m, words }) => <div className="tick" key={m} style={{ left: `${pos(m) * 100}%` }}><span><b>{n0(m)}</b>{words}</span></div>)}<p className="now num" ref={tag}>{n0(min)} call minutes</p></div>
    <div className="in"><p className="note">Your month on the line. {min > l.callMinutes ? `The coral part is past what ${plan.name} includes. ` : s.share ? "Riley’s calls are teal. " : ""}{hint}</p>
      <div className="sum2"><div><p className="fit">{s.share ? `Riley comes with ${plan.name}` : `${plan.name} costs you the least`}. <span>Each month:</span></p><Total cents={best.total} /><p className="sr-only" role="status">{plan.name}, about {usd(best.total)} a month.</p></div>
        <div className="bill"><Li a={`${plan.name}, a month`} b={usd(plan.price_cents)} c={`Uses ${uses.join(", ")}`} />{best.extra.map((x) => <div className="li x" key={x.words}><span>{x.words}</span><span className="num">{usd(x.cents)}</span></div>)}{!best.extra.length && <Li a="Extra use" b={usd(0)} c="Everything fits inside the plan" />}
          {s.share > 0 && ai > l.aiMinutes && <div className="out3"><p>When the {n0(l.aiMinutes)} AI minutes run out</p><div className="tog"><button type="button" aria-pressed={!s.stop} onClick={() => setS({ ...s, stop: false })}>Keep Riley on</button><button type="button" aria-pressed={s.stop} onClick={() => setS({ ...s, stop: true })}>Stop Riley</button></div></div>}
          <div className="acts"><Link className="btn fill" href={startPlan(plan)}>Choose {plan.name}</Link></div>
          <div className="rest">{all.filter((b) => b !== best).map((b) => <p key={b.p.id}><span>{b.p.name} for the same month</span><span className="num">{b.ok ? usd(b.total) : "No Riley"}</span></p>)}</div></div></div>
      <p className="note">Counts {DAYS} working days a month. {s.share > 0 && "A call Riley answers uses both call minutes and AI minutes. "}{s.share > 0 && ai > l.aiMinutes && s.stop && "With Riley stopped, later calls go to your phone or voicemail. "}Tax is not included.</p></div></section>;
}

type Row = [string, string, (l: PlanLimits) => string | false, boolean?];
function Compare({ plans, extraNumberCents, over }: Props) {
  const star = plans.find((p) => p.limits.ai)?.id ?? plans[plans.length - 1].id, [show, setShow] = useState(star);
  const yes = () => "Included", if1 = (k: "businessHours" | "textBack" | "ai") => (l: PlanLimits) => l[k] && "Included";
  const GROUPS: [string, Row[]][] = [
    ["Each month", [["Phone numbers", "Local or toll-free", (l) => n0(l.numbers)], ["Call minutes", "In and out, added together", (l) => n0(l.callMinutes)], ["Texts", "In and out, added together", (l) => n0(l.texts)], ["AI minutes", "Time Riley spends on calls", (l) => l.aiMinutes > 0 && n0(l.aiMinutes)]]],
    ["Calls", [["Forward calls to your phone", "", yes], ["Voicemail", "", yes], ["Different answer when you are closed", "Set your business hours", if1("businessHours")]]],
    ["Texts", [["Texting from your number", "", yes], ["Text back after a missed call", "One message you write", if1("textBack")], ["Shared inbox", "Calls and texts from every number", (l) => l.numbers > 1 && "Included"]]],
    ["Riley", [["Answers your calls", "", if1("ai")], ["Written call and summary", "", if1("ai")], ["Caller’s name and reason saved", "", if1("ai")], ["Appointment requests", "You confirm each one", if1("ai")]]],
    ["Past what is included", [["Extra call minute", "", () => usd(over.call), true], ["Extra text", "", () => usd(over.text), true], ["Extra AI minute", "Only if you choose to keep Riley on", (l) => l.ai && usd(over.ai), true], ["Extra phone number", "A month, each", () => price(extraNumberCents), true]]],
  ];
  const cls = (p: Plan, i = "") => `${p.id === star ? "ai" : ""} ${p.id === show ? "" : "away"} ${i}`;
  return <section className="sec cmpsec" id="plans"><div className="in"><div className="capt"><h2>What each plan includes.</h2><p className="lead">Pay by the month with a card. There is no contract and no free trial.</p></div>
    <div className="pickp" role="group" aria-label="Plan to show" style={{ gridTemplateColumns: `repeat(${Math.min(3, plans.length)},1fr)` }}>{plans.map((p) => <button key={p.id} type="button" aria-pressed={p.id === show} onClick={() => setShow(p.id)}>{p.name}</button>)}</div>
    <table className="cmp"><colgroup><col className="a" />{plans.map((p) => <col key={p.id} />)}</colgroup><thead><tr><th><span style={{ margin: 0 }}>Every price is for one business, for one month.</span></th>
      {plans.map((p) => <th key={p.id} className={cls(p)} scope="col"><b>{p.name}</b><strong className="num">{price(p.price_cents)}</strong><span>{p.tagline}</span><Link className={`btn small ${p.id === star ? "" : "line"}`} href={startPlan(p)}>Choose {p.name}</Link></th>)}</tr></thead>
      {GROUPS.map(([g, rows]) => <tbody key={g}><tr className="grp"><th scope="rowgroup">{g}</th>{plans.map((p) => <td key={p.id} className={cls(p)} />)}</tr>
        {rows.map(([n, help, f, hot]) => <tr key={n}><th scope="row">{n}{help && <small>{help}</small>}</th>{plans.map((p) => { const v = f(p.limits); return <td key={p.id} className={cls(p, v ? (hot ? "hot" : "") : "no")}>{v || "Not included"}</td>; })}</tr>)}</tbody>)}</table></div></section>;
}

export function Pricing(p: Props) {
  const { plans, over } = p, talks = plans.some((x) => x.limits.ai);
  const QA: [string, string][] = [["When does my card get charged?", "When you order your number, then on the same day each month. Extra use from the month is added to the next bill."],
    ["What happens when I go past my plan?", `Calls and texts keep working at the extra prices in the table.${talks ? ` For AI minutes you choose: keep Riley on at ${usd(over.ai)} a minute, or stop, and calls go to your phone or voicemail.` : ""}`],
    ["How are minutes counted?", `Each call is rounded up to the next whole minute.${talks ? " A call Riley answers uses call minutes and AI minutes. The estimate counts both." : ""}`],
    ["Can I change plans?", "Yes, in Billing, whenever you like. The price difference for the days left goes on your bill."],
    ["What if I cancel?", "Your plan runs until the end of the month you paid for, then stops. Releasing a number is permanent, so we ask for its last 4 digits first."],
    ["Is texting ready the day I start?", "Calls are, once your number is ready. Texting takes one more step: US phone carriers need your business registered before its texts are delivered."]];
  return <div className="pg-pricing">
    {plans.length ? <><Estimate {...p} /><Compare {...p} /></> : <section className="est" id="estimate" data-standout="voice-line-estimator" data-component="number-ticker"><div className="in"><h1>No plan is on sale right now.</h1><p className="lead">Nothing can be ordered until one is. You can still see what the phone service does.</p><div className="cta"><Link className="btn fill" href={to("features")}>See every feature</Link></div></div></section>}
    <section className="sec tint-y" id="questions"><div className="in"><h2>About the money.</h2>{QA.map(([q, a]) => <div className="qa" key={q}><h3>{q}</h3><p>{a}</p></div>)}</div></section>
    <section className="endcta"><Voice segs="x:.08-.16 x:.2-.28 r:.38-.7" /><div className="in"><h2>Start with the number.</h2><div className="cta"><Link className="btn fill" href={to("get-started")}>Get a business number</Link><a className="btn line" href="#estimate">Change the estimate</a></div></div></section></div>;
}
