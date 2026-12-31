"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { to } from "@/lib/business-phone/brand";
import { cleanPlan, margin } from "@/lib/business-phone/plans";
import type { Plan, PlanLimits, Rates } from "@/lib/business-phone/types";
import { useApi } from "./api";
import { many, price, usd } from "./format";
import { post, Ready, useBusiness, type Business } from "./AdminParts";
import { CORAL, osc, syll, TEAL } from "./line";
import { Empty, Field, Go, Loaded, Sheet, Switch, useDo, useSay } from "./ui";
import "./css/admin-plans.css";

const LIM = [["numbers", "Phone numbers"], ["callMinutes", "Call minutes"], ["texts", "Texts"], ["aiMinutes", "AI minutes"]] as const;
const TOG = [["businessHours", "Business hours", "Different answers when open and closed"], ["textBack", "Missed-call text-back", "One set message after a missed call"], ["ai", "AI receptionist", "Lets the customer turn the receptionist on"]] as const;
const SELL: [string, keyof Rates, keyof Rates][] = [["Extra number, each month", "extraNumberCents", "estNumberCents"], ["Call minute", "callMinuteCents", "estCallMinuteCents"], ["Text", "textCents", "estTextCents"], ["AI minute", "aiMinuteCents", "estAiMinuteCents"]];

/** What is typed, before it is a plan. */
type Draft = Omit<Plan, "price_cents" | "limits"> & { price: string; limits: Record<(typeof LIM)[number][0], string> & Record<(typeof TOG)[number][0], boolean> };
const draftOf = (p: Plan): Draft => ({ id: p.id, name: p.name, tagline: p.tagline, features: [...p.features], active: p.active, sort: p.sort, price: String(p.price_cents / 100), limits: { ...p.limits, numbers: String(p.limits.numbers), callMinutes: String(p.limits.callMinutes), texts: String(p.limits.texts), aiMinutes: String(p.limits.aiMinutes) } });
type Wrong = { field: string; words: string };
function planOf(d: Draft): { plan: Plan; wrong?: undefined } | { wrong: Wrong; plan?: undefined } {
  if (!d.name.trim()) return { wrong: { field: "name", words: "Give the plan a name." } };
  const p = d.price.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(p) || Number(p) > 10_000) return { wrong: { field: "price", words: "The price must be between $0 and $10,000." } };
  const limits = { businessHours: d.limits.businessHours, textBack: d.limits.textBack, ai: d.limits.ai } as PlanLimits;
  for (const [k, n] of LIM) { const v = d.limits[k].trim().replace(/,/g, ""); if (!/^\d+$/.test(v)) return { wrong: { field: k, words: `${n} must be a whole number of zero or more.` } }; limits[k] = Number(v); }
  if (limits.numbers < 1) return { wrong: { field: "numbers", words: "A plan needs at least one phone number." } };
  const r = cleanPlan({ ...d, price_cents: Math.round(Number(p) * 100), limits });
  return "error" in r ? { wrong: { field: "", words: r.error } } : r;
}
const same = (a: Plan, b: Plan) => JSON.stringify(planOf(draftOf(a)).plan) === JSON.stringify(planOf(draftOf(b)).plan);

function Card({ p, on, edit }: { p: Plan; on: boolean; edit: () => void }) {
  return <article className={`plan ${p.id === "ai" ? "ai" : ""} ${p.active ? "" : "hid"}`} data-on={on ? "" : undefined}><h3>{p.name}</h3><p className="price" data-component={on ? "number-ticker" : undefined}>{price(p.price_cents)}<small>a month</small></p><p className="tag">{p.tagline}</p><ul>{p.features.map((f, i) => <li key={i}>{f}</li>)}</ul><button type="button" className={`btn ${on ? "teal" : "line"} small`} aria-pressed={on} onClick={edit}>{on ? "Editing" : "Edit"} {p.name}</button>{!p.active && <p style={{ marginTop: 10, fontWeight: 600 }}>Not on sale</p>}</article>;
}

const wv = (a: number, b: number, s: number) => { let d = ""; for (let x = a; x <= b; x += 2) d += `${d ? "L" : "M"}${x.toFixed(1)} ${(32 + 26 * Math.min(1, (x - a) / 14 + 0.03, (b - x) / 14 + 0.03) * syll(x * 2 + s) * osc(x, s, 0.17)).toFixed(1)}`; return d; };
function Keep({ p, rates }: { p: Plan; rates: Rates }) {
  const m = margin({ revenueCents: p.price_cents, charges: p.price_cents ? 1 : 0, numbers: p.limits.numbers, usage: { call_minutes: p.limits.callMinutes, texts: p.limits.texts, ai_minutes: p.limits.aiMinutes, provider_cost: 0 }, rates }), x = (p.price_cents ? Math.min(1, m.costCents / p.price_cents) : 1) * 600;
  return <div className="keep" data-standout="keep-line"><svg viewBox="0 0 600 64" preserveAspectRatio="none" aria-hidden="true"><path d={wv(0, x, 2)} stroke={CORAL} />{x < 592 && <path d={wv(x, 600, 5)} stroke={TEAL} />}</svg><div><span>{m.profitCents < 0 ? "You lose about" : "You keep about"}</span><b className={m.profitCents < 0 ? "c" : "t"}>{usd(Math.abs(m.profitCents))}</b></div><p>If a customer uses every number, minute and text in this plan, it costs you about <b>{usd(m.costCents)}</b> of the {price(p.price_cents)}, card fee included. This is estimated from the rates below{m.percent === null ? "" : `, a margin of ${m.percent < 0 ? "−" : ""}${Math.abs(m.percent)}%`}.</p></div>;
}

function Editor({ d, rates, on, setOn, saved, moved }: { d: Business; rates: Rates; on: string; setOn: (id: string) => void; saved: (p: Plan) => void; moved: (p: Plan[]) => void }) {
  const plans = [...d.plans].sort((a, b) => a.sort - b.sort), was = plans.find((p) => p.id === on) ?? plans[0], [draft, setDraft] = useState<Draft>(() => draftOf(was)), { busy, run } = useDo(), { toast, fail } = useSay(), [ask, setAsk] = useState(false), form = useRef<HTMLElement>(null), last = useRef<Plan>(was), live = useRef(d.plans);
  // Undo runs later than the save it belongs to, so it reads the plans as they are then.
  useEffect(() => { live.current = d.plans; });
  const got = planOf(draft), bad = got.wrong, plan = got.plan; if (plan) last.current = plan;
  const dirty = !plan || !same(plan, was), pos = plans.findIndex((p) => p.id === was.id), people = d.customers.filter((c) => c.plan === was.name && c.live && !c.house);
  useEffect(() => { if (!dirty) return; const stop = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener("beforeunload", stop); return () => removeEventListener("beforeunload", stop); }, [dirty]);
  const put = (patch: Partial<Draft>) => setDraft((x) => ({ ...x, ...patch })), lim = (k: string, v: string | boolean) => setDraft((x) => ({ ...x, limits: { ...x.limits, [k]: v } }));
  const less = plan ? [...LIM.filter(([k]) => plan.limits[k] < was.limits[k]), ...TOG.filter(([k]) => was.limits[k] && !plan.limits[k])].map((x) => x[1].toLowerCase()) : [];
  const write = (p: Plan, words: string, undo?: Plan) => run(async () => { const r = await post<{ plan: Plan }>("plan", { plan: { ...p, sort: live.current.find((x) => x.id === p.id)?.sort ?? p.sort } }); saved(r.plan); setOn(r.plan.id); setDraft(draftOf(r.plan)); last.current = r.plan; setAsk(false); toast(words, undo ? () => void write(undo, `${undo.name} is back as it was.`) : undefined); }, "plan");
  const save = () => { if (!plan) { form.current?.querySelector<HTMLElement>(`[name="${bad?.field}"]`)?.focus(); return; } if (less.length && people.length) return setAsk(true); void write(plan, `${plan.name} saved. ${plan.active ? "The public page shows it now." : "It is not on the public page."}`, was); };
  const choose = (p: Plan) => { if (p.id === was.id) return; if (dirty) return fail(new Error(`Save or discard your changes to ${was.name} first.`)); setOn(p.id); setDraft(draftOf(p)); last.current = p; form.current?.scrollIntoView({ block: "start" }); };
  const place = (order: Plan[], words: string, undo?: Plan[]) => run(async () => { const next = order.map((p, i) => ({ ...(live.current.find((x) => x.id === p.id) ?? p), sort: i + 1 })); for (const p of next) if (p.sort !== live.current.find((x) => x.id === p.id)?.sort) await post("plan", { plan: p }); moved(next); put({ sort: next.find((p) => p.id === was.id)!.sort }); toast(words, undo ? () => void place(undo, "Order put back.") : undefined); }, "move");
  const move = (by: number) => { const next = [...plans]; [next[pos], next[pos + by]] = [next[pos + by], next[pos]]; void place(next, "Order saved.", plans); };
  const err = (f: string) => (bad?.field === f ? bad.words : ""), tell = plan ? [
    plan.price_cents !== was.price_cents && (people.length ? <><b>{many(people.length, "current customer")} {people.length === 1 ? "keeps" : "keep"} the price they signed up at.</b> The new price is for new customers, and for anyone who switches to this plan later.</> : <>Nobody is on this plan yet, so the new price is for everyone who joins.</>),
    (LIM.some(([k]) => plan.limits[k] !== was.limits[k]) || TOG.some(([k]) => plan.limits[k] !== was.limits[k])) && <><b>New limits and switches apply to {people.length ? many(people.length, "current customer") : "everyone on this plan"} as soon as you save.</b>{less.length ? " Lowering a limit can add extra charges to their next bill." : ""}</>,
    was.active && !plan.active && <>Visitors stop seeing this plan. {people.length ? `${many(people.length, "current customer")} ${people.length === 1 ? "keeps" : "keep"} it.` : ""}</>].filter(Boolean) : [];
  return <><section className="pub"><div className="cap"><h2>What visitors see</h2><span>Changes show here as you type. Nothing is public until you save.</span></div><div className="plans">{plans.map((p) => <Card key={p.id} p={p.id === was.id ? { ...last.current, id: p.id, sort: p.sort } : p} on={p.id === was.id} edit={() => choose(p)} />)}</div></section>
    <section className="box" ref={form} style={{ marginTop: 20 }}><div className="bh"><h2>Edit {was.name}</h2><div className="acts"><button type="button" disabled={pos === 0 || Boolean(busy)} onClick={() => move(-1)}>Move left</button><button type="button" disabled={pos === plans.length - 1 || Boolean(busy)} onClick={() => move(1)}>Move right</button></div></div>
      <div className="cols even" style={{ marginTop: 10, gap: "20px 44px" }}><div className="fg"><div className="fg two-up"><Field label="Name" error={err("name")}><input name="name" maxLength={40} value={draft.name} aria-invalid={Boolean(err("name"))} onChange={(e) => put({ name: e.target.value })} /></Field>
        <Field label="Price a month, in dollars" error={err("price")}><input name="price" inputMode="decimal" value={draft.price} aria-invalid={Boolean(err("price"))} onChange={(e) => put({ price: e.target.value })} /></Field></div>
        <Field label="Line under the name"><input name="tagline" maxLength={120} value={draft.tagline} onChange={(e) => put({ tagline: e.target.value })} /></Field>
        <div className="fg two-up lim">{LIM.map(([k, n]) => <Field key={k} label={n} error={err(k)}><input name={k} inputMode="numeric" value={draft.limits[k]} aria-invalid={Boolean(err(k))} onChange={(e) => lim(k, e.target.value)} /></Field>)}</div>
        <div>{TOG.map(([k, n, s]) => <Switch key={k} label={n} help={s} on={draft.limits[k]} set={(v) => lim(k, v)} />)}<Switch label="On sale" help="Off hides it from new customers. People on it keep it." on={draft.active} set={(v) => put({ active: v })} /></div></div>
        <div><div className="f">Lines on the card</div>{draft.features.map((f, i) => <div className="fline" key={i}><input maxLength={80} aria-label={`Line ${i + 1}`} value={f} onChange={(e) => put({ features: draft.features.map((x, j) => (j === i ? e.target.value : x)) })} /><button type="button" className="x2" aria-label={`Remove line ${i + 1}`} onClick={() => { put({ features: draft.features.filter((_, j) => j !== i) }); toast("Line removed.", () => setDraft((x) => ({ ...x, features: [...x.features.slice(0, i), f, ...x.features.slice(i)] }))); }}>Remove</button></div>)}
          {draft.features.length < 12 ? <button type="button" className="btn quiet small" style={{ marginTop: 6 }} onClick={() => { put({ features: [...draft.features, ""] }); requestAnimationFrame(() => [...(form.current?.querySelectorAll<HTMLInputElement>(".fline input") ?? [])].pop()?.focus()); }}>Add a line</button> : <p className="note">A card can show 12 lines at most.</p>}</div></div>
      <div className="fore">{plan && <Keep p={plan} rates={rates} />}{bad && !bad.field && <p className="err" role="alert">{bad.words}</p>}{tell.length > 0 && <div className="tell"><span>{tell.map((t, i) => <span key={i} style={{ display: "block" }}>{t}</span>)}</span></div>}</div></section>
    {dirty && <div className="savebar" style={{ marginTop: 20 }}><b>{bad ? "Fix the marked field to save" : `Unsaved changes to ${was.name}`}</b><button type="button" className="btn line small" onClick={() => { setDraft(draftOf(was)); last.current = was; toast("Changes discarded."); }}>Discard</button><Go type="button" className="btn teal small" busy={busy === "plan"} onClick={save}>Save plan</Go></div>}
    {ask && plan && <Sheet title={`Lower ${was.name} for ${many(people.length, "customer")}?`} onClose={() => setAsk(false)}><p>This lowers {less.join(", ")} right away for <b>{people.slice(0, 6).map((c) => c.name).join(", ")}{people.length > 6 ? ` and ${people.length - 6} more` : ""}</b>.</p><p style={{ marginTop: 12 }}>Use past the new limits is added to their next bill at your extra-use prices, and anything switched off stops working for them.</p><div className="acts"><Go type="button" busy={busy === "plan"} onClick={() => void write(plan, `${plan.name} saved.`, was)}>Save for everyone</Go><button type="button" className="btn line" onClick={() => setAsk(false)}>Keep editing</button></div></Sheet>}</>;
}

// ----- rates -----------------------------------------------------------------------------------

/** Wholesale prices run to fractions of a cent, so up to six places are kept. */
const dollars = (c: number) => (c / 100).toFixed(6).replace(/0{1,4}$/, ""), sign = (c: number) => `${c < 0 ? "−" : ""}$${dollars(Math.abs(c))}`;
const KEYS = Object.keys as (r: Rates) => (keyof Rates)[], typedOf = (r: Rates) => Object.fromEntries(KEYS(r).map((k) => [k, k === "cardPercent" ? String(r[k]) : dollars(r[k])])) as Record<keyof Rates, string>;
const read = (k: keyof Rates, v: string) => { const s = v.trim().replace(/^\$/, ""); if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null; const n = k === "cardPercent" ? Number(s) : Math.round(Number(s) * 1e6) / 1e4; return n <= 100_000 && (k !== "cardPercent" || n <= 100) ? n : null; };

function RateTable({ d, typed, set, saved }: { d: Business; typed: Record<keyof Rates, string>; set: (r: Record<keyof Rates, string>) => void; saved: (r: Rates) => void }) {
  const { busy, run } = useDo(), { toast } = useSay(), [ask, setAsk] = useState(false), [bad, setBad] = useState(false), box = useRef<HTMLFormElement>(null);
  const val = (k: keyof Rates) => read(k, typed[k]), next = Object.fromEntries(KEYS(typed as unknown as Rates).map((k) => [k, val(k)])) as Record<keyof Rates, number | null>, wrong = Object.values(next).some((v) => v === null), changed = KEYS(d.rates).some((k) => next[k] !== d.rates[k]);
  const money = SELL.filter(([, a]) => next[a] !== null && next[a] !== d.rates[a]), people = d.customers.filter((c) => c.live && !c.house);
  const write = (r: Rates, words: string, undo?: Rates) => run(async () => { const x = await post<{ rates: Rates }>("rates", { rates: r }); saved(x.rates); setAsk(false); toast(words, undo ? () => void write(undo, "Rates are back as they were.") : undefined); }, "rates");
  const go = (e: FormEvent) => { e.preventDefault(); if (wrong) { setBad(true); requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus()); return; } if (money.length && people.length) return setAsk(true); void write(next as Rates, "Rates saved. Margins use them from now on.", d.rates); };
  const cell = (k: keyof Rates, label: string) => <input inputMode="decimal" aria-label={label} value={typed[k]} aria-invalid={val(k) === null || undefined} onChange={(e) => { setBad(false); set({ ...typed, [k]: e.target.value }); }} />;
  return <section className="box" style={{ marginTop: 20 }}><h2>Extra use and wholesale cost</h2><p style={{ color: "var(--ink-2)", margin: "4px 0 8px" }}>In dollars. Left: what customers pay past their plan. Right: your estimate of Telnyx’s price, used for margins until real charges arrive. Replace the estimates with the prices on your Telnyx account.</p>
    <form ref={box} noValidate onSubmit={go}><table className="tbl fold tight" id="rt"><thead><tr><th>Per unit</th><th>Customer pays</th><th>Telnyx charges you, estimated</th><th className="r">You keep</th></tr></thead><tbody>{SELL.map(([n, a, b]) => { const x = val(a), y = val(b), k = x === null || y === null ? null : x - y; return <tr key={a}><td><b style={{ fontWeight: 600 }}>{n}</b></td><td data-l="They pay">{cell(a, `${n}, customer pays, in dollars`)}</td><td data-l="Telnyx, est.">{cell(b, `${n}, Telnyx charges, in dollars`)}</td><td data-l="You keep" className="r"><b className={k !== null && k < 0 ? "c" : ""} style={{ fontWeight: 600 }}>{k === null ? "" : sign(k)}</b></td></tr>; })}
      <tr><td><b style={{ fontWeight: 600 }}>Card fee</b><small>Percent, then the fixed part of each charge</small></td><td data-l="Percent">{cell("cardPercent", "Card fee percent")}<span className="pc"> %</span></td><td data-l="Each charge">{cell("cardFixedCents", "Card fee, fixed part in dollars")}</td><td className="r pd" /></tr></tbody></table>
      <p className="err" role="alert">{bad || wrong ? "Every rate must be a number of zero or more." : ""}</p>
      <div className="acts" style={{ alignItems: "center" }}><Go className="btn teal small" busy={busy === "rates"} disabled={!changed}>Save rates</Go>{changed && <button type="button" className="btn line small" onClick={() => { set(typedOf(d.rates)); setBad(false); }}>Discard</button>}<span style={{ color: "var(--ink-2)", fontSize: 16, flex: "1 1 300px" }}>New prices for extra minutes and texts apply to everyone from their next bill. People already paying for an extra number keep that price.</span></div></form>
    {ask && <Sheet title="Change what customers pay for extra use?" onClose={() => setAsk(false)}><div>{money.map(([n, a]) => <div className="li" key={a}><span>{n}</span><span className="num">{sign(d.rates[a])} to {sign(next[a] ?? 0)}</span></div>)}</div><p style={{ marginTop: 14 }}>{people.length === 1 ? `This applies to ${people[0].name}` : `This applies to ${people.slice(0, 6).map((c) => c.name).join(", ")}${people.length > 6 ? ` and ${people.length - 6} more` : ""}`} from the next bill. An extra number already on a bill keeps its price.</p><div className="acts"><Go type="button" busy={busy === "rates"} onClick={() => void write(next as Rates, "Rates saved.", d.rates)}>Save new prices</Go><button type="button" className="btn line" onClick={() => setAsk(false)}>Not now</button></div></Sheet>}</section>;
}

// ----- reviews: only words a real customer gave ---------------------------------------------------

interface Review { name: string; business: string; text: string }
function Reviews() {
  const from = useApi<{ reviews: Review[] }>("public"), { busy, run } = useDo(), { toast } = useSay(), [open, setOpen] = useState(false), none = { name: "", business: "", text: "" }, [r, setR] = useState<Review>(none), [agreed, setAgreed] = useState(false), [bad, setBad] = useState<Wrong | null>(null), form = useRef<HTMLFormElement>(null);
  const put = (items: Review[], words: string, undo?: Review[]) => run(async () => { const x = await post<{ items: Review[] }>("reviews", { items }); from.set((w) => ({ ...w, reviews: x.items })); setOpen(false); toast(words, undo ? () => void put(undo, "Put back.") : undefined); }, "reviews");
  const list = from.data?.reviews ?? [], err = (f: string) => (bad?.field === f ? bad.words : "");
  const add = (e: FormEvent) => { e.preventDefault(); const w: Wrong | null = !r.text.trim() ? { field: "text", words: "Write what the customer said." } : !r.name.trim() ? { field: "name", words: "Add the customer’s name." } : !agreed ? { field: "agreed", words: "Confirm that the customer wrote this and agreed to share it." } : null; setBad(w); if (w) { form.current?.querySelector<HTMLElement>(w.field === "agreed" ? "[role=switch]" : `[name=${w.field}]`)?.focus(); return; } void put([...list, { name: r.name.trim(), business: r.business.trim(), text: r.text.trim() }], "Review published."); };
  return <section className="box" style={{ marginTop: 20 }}><div className="bh"><h2>Customer reviews</h2>{list.length < 30 && <button type="button" disabled={!from.data} onClick={() => { setR(none); setAgreed(false); setBad(null); setOpen(true); }}>Add a review</button>}</div>
    <Loaded from={from} rows={1}>{() => list.length ? <ul className="rev">{list.map((x, i) => <li key={`${x.name}${i}`}><div><q>{x.text}</q><p style={{ color: "var(--ink-2)", marginTop: 6 }}>{x.name}{x.business && `, ${x.business}`}. On the public page.</p></div><button type="button" className="x2" aria-label={`Remove the review from ${x.name}`} disabled={Boolean(busy)} onClick={() => void put(list.filter((_, j) => j !== i), "Review removed from the public page.", list)}>Remove</button></li>)}</ul> : <Empty><p>No reviews yet, so the public pages show none.</p><p style={{ fontSize: 17, color: "var(--ink-2)", letterSpacing: 0 }}>When a real customer sends you a kind word and agrees to share it, add it here.</p></Empty>}</Loaded>
    {open && <Sheet title="Add a customer review" onClose={() => setOpen(false)}><form className="fg" noValidate ref={form} onSubmit={add}><Field label="What they said" error={err("text")}><textarea name="text" maxLength={600} value={r.text} aria-invalid={Boolean(err("text"))} onChange={(e) => setR({ ...r, text: e.target.value })} /></Field><div className="fg two-up"><Field label="Their name" error={err("name")}><input name="name" maxLength={80} value={r.name} aria-invalid={Boolean(err("name"))} onChange={(e) => setR({ ...r, name: e.target.value })} /></Field><Field label="Their business"><input name="business" maxLength={80} value={r.business} onChange={(e) => setR({ ...r, business: e.target.value })} /></Field></div><Switch label="They wrote this and agreed to have it shown" help="Only add words a real customer gave you." on={agreed} set={setAgreed} /><p className="err" role="alert">{err("agreed")}</p><Go busy={busy === "reviews"}>Add and publish</Go></form></Sheet>}</section>;
}

function Both({ d, change }: { d: Business; change: (f: (was: Business) => Business) => void }) {
  const [on, setOn] = useState(() => (d.plans.find((p) => p.id === "business") ?? d.plans[0]).id), [typed, setTyped] = useState(() => typedOf(d.rates));
  const live = Object.fromEntries(KEYS(d.rates).map((k) => [k, read(k, typed[k]) ?? d.rates[k]])) as unknown as Rates;
  return <><Editor d={d} rates={live} on={on} setOn={setOn} saved={(p) => change((w) => ({ ...w, plans: w.plans.map((x) => (x.id === p.id ? p : x)), customers: w.customers.map((c) => (c.plan === w.plans.find((x) => x.id === p.id)?.name ? { ...c, plan: p.name } : c)) }))} moved={(plans) => change((w) => ({ ...w, plans }))} />
    <RateTable d={d} typed={typed} set={setTyped} saved={(rates) => { change((w) => ({ ...w, rates })); setTyped(typedOf(rates)); }} /></>;
}

export function AdminPlans() {
  const biz = useBusiness();
  return <div className="pg-admin-plans"><div className="dbar"><h1>Plans and rates<small>What you sell, what extra use costs, and what you expect Telnyx to charge.</small></h1><Link className="btn line small" href={to("pricing")}>Open the public page</Link></div>
    <Ready from={biz}>{(d) => <Both d={d} change={biz.set} />}</Ready><Reviews /></div>;
}
