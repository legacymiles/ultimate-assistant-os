"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import { to } from "@/lib/business-phone/brand";
import { pretty, safeToDial, toE164 } from "@/lib/business-phone/phone";
import { DEFAULT_ROUTING } from "@/lib/business-phone/routing";
import type { AssistantConfig, Routing } from "@/lib/business-phone/types";
import { useApi } from "./api";
import { useDash } from "./Dash";
import { ask, endless, plain, useLeaveGuard, useParam, useStill, type Storefront } from "./DeskParts";
import { date, mmss, price } from "./format";
import { Icon } from "./icons";
import { calm, CORAL, ends, fit, INK, osc, syll, TEAL } from "./line";
import { rehearse, SCENE_FOR, SCENES, TONES, type Scene, type Section } from "./rehearsal";
import { Empty, Field, Go, Li, Loaded, Meter, St, Switch, Trouble, useDo, useSay } from "./ui";
import { ScriptLines, sliderProps, useScript } from "./Voice";
import "./css/riley.css";

interface Saved { enabled: boolean; config: AssistantConfig; state: "draft" | "live" | "error"; problem: string | null }
interface Num { id: string; e164: string; label: string; routing: Routing; receptionist: Saved | null }
interface VoiceRow { id: string; name: string; language?: string; gender?: string; accent?: string }
interface Page { allowed: boolean; minutes: { used: number; included: number; whenOver: "stop" | "charge" }; voices: VoiceRow[] | null; starter: AssistantConfig; numbers: Num[] }
interface Draft { enabled: boolean; config: AssistantConfig }

const ASKS = ["name", "reason for calling", "address", "email", "best time to call back", "how they heard about you"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const count = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? "" : "s"}` : "None yet");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** "Telnyx.KokoroTTS.af_heart" is a voice called Heart. */
const voiceName = (id: string) => cap((id.split(".").pop() ?? id).replace(/^[a-z]{2}_/, "").replace(/[_-]+/g, " "));

const TITLE: [Section, string, (c: AssistantConfig, p: Page) => string][] = [
  ["voice", "Name and voice", (c, p) => `${c.name}, ${p.voices?.find((v) => v.id === c.voice)?.name ?? voiceName(c.voice)}`], ["greeting", "Greeting", (c) => c.greeting || "The standard greeting"], ["about", "About the business", (c) => c.about || "Nothing written yet"],
  ["faqs", "Questions and answers", (c) => count(c.faqs.length, "answer")], ["services", "Services and prices", (c) => count(c.services.length, "service")], ["transfers", "Pass calls to people", (c) => c.transfers.map((t) => t.name || "New person").join(", ") || "Nobody yet"],
  ["ask", "What to ask callers", (c) => (c.leads.on ? c.leads.ask.map(cap).join(", ") || "Name and reason" : "Off")], ["booking", "Appointment requests", (c) => (c.booking.on ? "On, you confirm" : "Off")], ["follow", "Text after the call", (c) => (c.followUp.on ? "On" : "Off")],
  ["minutes", "AI minutes", (_, p) => (endless(p.minutes.included) ? `${p.minutes.used} used` : `${p.minutes.used} of ${p.minutes.included} used`)]];

/** Which calls this number sends to the receptionist, in words. Empty when it sends none. */
function sends(r: Routing, name: string): string {
  const backup = (r.open === "forward" || r.closed === "forward") && r.noAnswer === "ai", some = r.open === "ai" && r.closed === "ai" ? "Every call, day and night" : r.open === "ai" ? "During open hours" : r.closed === "ai" ? "After hours" : "";
  return some && backup ? `${some}, and when nobody picks up` : some || (backup ? `When nobody picks up, ${name} takes the call` : "");
}

export function RileyPage() {
  const page = useApi<Page>("me/receptionist"), { me } = useDash();
  return <div className="pg-riley"><div className="dbar"><h1>AI Receptionist<small>Each phone number has its own receptionist and its own answers.</small></h1><Link className="btn line small" href={to("dashboard/calls?show=ai")}>Calls it answered</Link></div>
    <Loaded from={page} rows={3}>{(d) => !d.allowed ? <Nope page={d} />
      : !d.numbers.length ? <div className="box" data-standout="rehearsal-call" data-component="animated-list"><Empty title="You need a business number first" actions={<Link className="btn teal" href={to("dashboard/numbers")}>Get a number</Link>}><p>The receptionist answers calls to your business number. Add one, then set it up here.</p></Empty></div>
      : <Desk page={d} mayEdit={me.role !== "agent"} reload={page.reload} set={page.set} />}</Loaded></div>;
}

function Nope({ page }: { page: Page }) {
  const { me } = useDash(), store = useApi<Storefront>("public"), plan = store.data?.plans.filter((p) => p.limits.ai).sort((a, b) => a.price_cents - b.price_cents)[0], more = plan && me.plan && me.limits ? plan.price_cents - me.plan.price_cents : 0;
  const [scene, setScene] = useState<Scene>("visit");
  return <div className="nope"><div><h2>The receptionist is on the {plan?.name ?? "AI Receptionist"} plan</h2>{plan ? <><p className="price num">{price(plan.price_cents)}</p><p>a month{more > 0 ? `, ${price(more)} more than your ${me.plan!.name} plan` : ""}</p></> : store.error && <Trouble error={store.error} retry={() => void store.reload()} />}
    <div style={{ marginTop: 22 }}><Li a={plan ? `${plan.limits.aiMinutes} AI minutes a month` : "AI minutes every month"} c={`Then you choose: stop the receptionist, or keep going${store.data ? ` at ${price(store.data.overage.ai)} a minute` : " for a price per minute"}.`} /><Li a="Every call written down" c="Who called, what they need, and the full conversation." /><Li a="Appointment requests" c="It takes the time the caller wants. You confirm it." /></div>
    <div className="acts"><Link className="btn teal" href={me.limits ? to("dashboard/billing#plans") : to(`get-started${plan ? `?plan=${plan.id}` : ""}`)}>{me.limits ? "Upgrade" : "Choose this plan"}</Link><Link className="btn line" href={to("receptionist")}>See what it does</Link></div></div>
    <Rehearse config={page.starter} section="voice" row={-1} scene={scene} setScene={setScene} /></div>;
}

function Desk({ page, mayEdit, reload, set }: { page: Page; mayEdit: boolean; reload: () => Promise<void>; set: (f: (was: Page) => Page) => void }) {
  const { me, numbers, reloadMe } = useDash(), { busy, run } = useDo(), { toast } = useSay();
  const [asked, setAsked] = useParam("number"), n = page.numbers.find((x) => x.id === asked) ?? page.numbers[0];
  const [drafts, setDrafts] = useState<Record<string, Draft>>({}), [sec, setSec] = useState<Section>("voice"), [row, setRow] = useState(-1), [scene, setScene] = useState<Scene>("visit"), [bad, setBad] = useState<{ field: string; words: string } | null>(null);
  const savedOf = (x: Num): Draft => x.receptionist ? { enabled: x.receptionist.enabled, config: x.receptionist.config } : { enabled: false, config: page.starter };
  const was = savedOf(n), now = drafts[n.id] ?? was, c = now.config, ed = useRef<HTMLDivElement>(null);
  const changes = (x: Num) => { const d = drafts[x.id], s = savedOf(x); return d ? (Object.keys(d.config) as (keyof AssistantConfig)[]).filter((k) => !same(d.config[k], s.config[k])).length + Number(d.enabled !== s.enabled) : 0; };
  const dirty = changes(n), guard = useLeaveGuard(page.numbers.some((x) => changes(x) > 0));
  const put = (d: Partial<Draft>) => setDrafts((all) => ({ ...all, [n.id]: { ...(all[n.id] ?? was), ...d } }));
  const edit = (part: Partial<AssistantConfig>) => { setBad(null); put({ config: { ...c, ...part } }); };
  const open = (s: Section, r = -1) => { setSec(s); setRow(r); setScene(SCENE_FOR[s]); };
  const wrong = (s: Section, field: string, words: string, r = -1) => { open(s, r); setBad({ field, words }); requestAnimationFrame(() => ed.current?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus()); };
  const r = { ...DEFAULT_ROUTING, ...n.routing }, calls = sends(r, c.name || "it"), name = c.name || "Your receptionist", state = n.receptionist?.state;
  const save = () => {
    if (!c.name.trim()) return wrong("voice", "name", "Give your receptionist a name.");
    if (!c.greeting.trim()) return wrong("greeting", "greeting", "Write a greeting. It is the first thing callers hear.");
    const t = c.transfers.findIndex((x) => !safeToDial(toE164(x.to)));
    if (t >= 0) return wrong("transfers", "to", "Type a 10 digit phone number for this person.", t);
    if (c.fallbackNumber && !safeToDial(toE164(c.fallbackNumber))) return wrong("transfers", "fallbackNumber", "That is not a full phone number. Use 10 digits.");
    if (c.followUp.on && !c.followUp.body.trim()) return wrong("follow", "body", "Write the text, or switch it off.");
    const id = n.id;
    void run(async () => {
      const { receptionist: x } = await ask<{ receptionist: Saved }>("me/receptionist", "PUT", { numberId: id, config: c, enabled: now.enabled });
      set((d) => ({ ...d, numbers: d.numbers.map((y) => (y.id === id ? { ...y, receptionist: x } : y)) })); setDrafts((d) => { const { [id]: _, ...rest } = d; return rest; }); setRow(-1);
      toast(x.state === "error" ? "Saved here, but not on the phone line yet." : x.state === "draft" ? "Saved. It goes live when phone service is connected." : !x.enabled ? `Saved. ${x.config.name} is off on ${pretty(n.e164)}.` : calls ? "Saved. New callers hear this now." : "Saved. Calls are not sent to it yet.");
    }, "save", (e) => { if (e.code === "needs_ai_plan") { void reload(); void reloadMe(); } });
  };
  const route = (next: Partial<Routing>, words: string) => {
    const id = n.id, before = r, go = async (routing: Routing) => { const x = await ask<{ number: { routing: Routing } }>(`me/numbers/${id}`, "PATCH", { routing }); set((d) => ({ ...d, numbers: d.numbers.map((y) => (y.id === id ? { ...y, routing: x.number.routing } : y)) })); void numbers.reload(); };
    void run(async () => { await go({ ...r, ...next }); toast(words, () => void run(() => go(before))); }, "route");
  };
  const undo = () => { const old = now; setDrafts((d) => { const { [n.id]: _, ...rest } = d; return rest; }); setRow(-1); setBad(null); toast("Changes undone.", () => setDrafts((d) => ({ ...d, [n.id]: old }))); };
  const stateOf = (x: Num): [string, "" | "warn" | "bad" | "off"] => { const a = x.receptionist; return changes(x) ? ["Not saved", "warn"] : !a ? ["Not set up", "off"] : a.state === "error" ? ["Not on the line", "bad"] : !a.enabled ? ["Off", "off"] : !sends({ ...DEFAULT_ROUTING, ...x.routing }, "") ? ["Gets no calls", "warn"] : a.state === "draft" ? ["Not live yet", "warn"] : ["Live", ""]; };
  const past = dirty ? null : state === "error" ? <div className="tell bad"><span>Your changes are saved here, but they could not be put on the phone line. Until they are, {name} does not answer, and those calls go to your fallback phone or voicemail.</span><Go type="button" className="btn fill small" busy={busy === "save"} onClick={save}>Try again</Go></div>
    : state === "draft" && now.enabled ? <div className="tell"><span>Saved. {name} goes live when phone service is connected. Until then calls go to your fallback phone or voicemail.</span></div> : null;
  return <>
    <div className="lines" role="group" aria-label="Choose a phone number">{page.numbers.map((x) => { const [w, k] = stateOf(x); return <button key={x.id} type="button" aria-pressed={x.id === n.id} onClick={() => { setAsked(x.id, true); setRow(-1); setBad(null); }}><b className="num">{pretty(x.e164)}</b><small>{x.label || (x.e164.startsWith("+18") ? "Toll-free" : "No label")}</small><St kind={k}>{w}</St></button>; })}</div>
    <div className="notes" aria-live="polite">{!mayEdit && <div className="tell"><span>You can look, but only the account owner or an admin can change the receptionist. Ask them if something needs fixing.</span></div>}
      {me.business.status !== "active" ? null : past}
      {now.enabled && !calls && <div className="tell"><span>{name} is on, but this number never sends {/^Your/.test(name) ? "it" : name} a call. Calls go to {r.open === "forward" ? "your phone" : "voicemail"}{r.closed !== r.open ? ` when you are open and ${r.closed === "forward" ? "your phone" : "voicemail"} after hours` : ""}.</span>{mayEdit && <><Go type="button" className="btn fill small" busy={busy === "route"} onClick={() => route({ open: "ai", closed: "ai" }, `${name} gets every call to ${pretty(n.e164)} now.`)}>Send every call</Go><button type="button" className="btn line small" disabled={busy === "route"} onClick={() => route({ closed: "ai" }, `${name} gets calls after hours now.`)}>Only after hours</button></>}<Link className="btn quiet small" href={to(`dashboard/numbers/${n.id}`)}>More choices</Link></div>}</div>
    <div className="rl"><fieldset className="setup" disabled={!mayEdit} aria-label="Receptionist setup"><Switch on={now.enabled} set={(enabled) => put({ enabled })} label={<>{name} answers <span className="num" style={{ whiteSpace: "nowrap" }}>{pretty(n.e164)}</span></>} help={now.enabled ? calls || "No calls are sent to it on this number" : "Off. Calls meant for it go to your fallback phone or voicemail."} />
        <div className="ed" ref={ed}>{TITLE.map(([k, title, sum]) => <Part key={k} on={k === sec} title={title} sum={sum(c, page)} open={() => open(k)}>{k === sec && <Body key={n.id} sec={sec} c={c} edit={edit} row={row} setRow={setRow} bad={bad} clear={() => setBad(null)} page={page} number={n} saved={(whenOver) => set((d) => ({ ...d, minutes: { ...d.minutes, whenOver } }))} />}</Part>)}</div></fieldset>
      <Rehearse config={c} section={sec} row={row} scene={scene} setScene={setScene} box /></div>
    {dirty > 0 && mayEdit && <div className="savebar" style={{ marginTop: 20 }}><b className="num">{dirty} change{dirty === 1 ? "" : "s"} not saved on {pretty(n.e164)}</b><button type="button" className="btn line small" disabled={busy === "save"} onClick={undo}>Undo changes</button><Go type="button" className="btn teal small" busy={busy === "save"} onClick={save}>Save changes</Go></div>}
    {guard}</>;
}

function Part({ on, title, sum, open, children }: { on: boolean; title: string; sum: string; open: () => void; children: ReactNode }) {
  const head = useRef<HTMLButtonElement>(null);
  return <><button ref={head} type="button" aria-expanded={on} onClick={() => { open(); if (matchMedia("(max-width:1000px)").matches) requestAnimationFrame(() => head.current?.scrollIntoView({ block: "start" })); }}><b>{title}</b><span>{sum}</span></button>{on && <section aria-label={title}><h2>{title}</h2>{children}</section>}</>;
}

const Count = ({ v, max }: { v: string; max: number }) => <i className="count num" style={{ fontStyle: "normal" }}>{v.length.toLocaleString("en-US")} of {max.toLocaleString("en-US")}</i>;

interface BodyProps { sec: Section; c: AssistantConfig; edit: (p: Partial<AssistantConfig>) => void; row: number; setRow: (n: number) => void; bad: { field: string; words: string } | null; clear: () => void; page: Page; number: Num; saved: (w: "stop" | "charge") => void }
function Body(p: BodyProps) {
  const { sec, c, edit, bad, page } = p, { me, tz } = useDash(), { toast } = useSay(), [own, setOwn] = useState(""), [ownBad, setOwnBad] = useState("");
  const err = (f: string) => (bad?.field === f ? bad.words : ""), area = (k: "greeting" | "instructions" | "about", label: string, help: string, max: number, h: number) => <Field label={<>{label} <Count v={c[k]} max={max} /></>} help={help} error={err(k)}><textarea name={k} maxLength={max} style={{ minHeight: h }} value={c[k]} aria-invalid={Boolean(err(k))} onChange={(e) => edit({ [k]: e.target.value })} /></Field>;
  switch (sec) {
    case "voice": return <><Field label="Name" help="Callers hear this name. If they ask, it says it is an AI receptionist." error={err("name")}><input name="name" maxLength={40} value={c.name} aria-invalid={Boolean(err("name"))} onChange={(e) => { const name = e.target.value; edit({ name, ...(c.name.trim() && name.trim() ? { greeting: c.greeting.replace(c.name, name) } : {}) }); }} /></Field>
      <Voices c={c} edit={edit} list={page.voices} />
      <div><p className="lab" id="tone">Personality</p><div className="pick" role="group" aria-labelledby="tone">{TONES.map(([n, words]) => <button key={n} type="button" aria-pressed={c.personality === words} onClick={() => edit({ personality: words })}>{n}</button>)}</div></div>
      <Field label="Or say it in your own words"><input name="personality" maxLength={300} value={c.personality} onChange={(e) => edit({ personality: e.target.value })} /></Field></>;
    case "greeting": return <>{area("greeting", "Greeting", "The first thing every caller hears.", 500, 84)}<p className="note tight">{me.business.settings.recordCalls ? "Call recording is on, so callers hear “This call may be recorded.” first." : "If you turn call recording on, callers hear “This call may be recorded.” first."} <Link href={to("dashboard/settings#recording")}>Call recording</Link></p>{area("instructions", "Special instructions", "Rules to follow on every call.", 6000, 130)}</>;
    case "about": return <>{area("about", "About the business", "What you do, where you work, what you do not take on.", 4000, 170)}<p className="note tight">It also knows your open hours. <Link href={to("dashboard/settings#hours")}>Change hours</Link></p></>;
    case "faqs": return <><p>It only states facts that are written on this page.</p><List k="faqs" {...p} /></>;
    case "services": return <><p>Callers are told these prices as you wrote them.</p><List k="services" {...p} /></>;
    case "transfers": return <><p>Who a caller can be put through to.</p><List k="transfers" {...p} /><Field label="Fallback number" help="Rings this phone when the receptionist cannot take the call." error={err("fallbackNumber")}><input name="fallbackNumber" type="tel" inputMode="tel" value={/^\+1\d{10}$/.test(c.fallbackNumber) ? pretty(c.fallbackNumber) : c.fallbackNumber} aria-invalid={Boolean(err("fallbackNumber"))} onChange={(e) => edit({ fallbackNumber: e.target.value })} /></Field></>;
    case "ask": {
      const set = (askFor: string[]) => edit({ leads: { ...c.leads, ask: askFor } });
      const add = (e: FormEvent) => { e.preventDefault(); const v = own.trim(); if (!v) return setOwnBad("Type what to ask for."); if (c.leads.ask.length >= 8) return setOwnBad("Eight is the most. Untick one first."); if (!c.leads.ask.some((a) => a.toLowerCase() === v.toLowerCase())) set([...c.leads.ask, v]); setOwn(""); };
      return <><Switch label="Take down caller details" help="Saved to the caller’s contact, with a note of why they called." on={c.leads.on} set={(on) => edit({ leads: { ...c.leads, on } })} />
        {c.leads.on && <><div className="ask">{[...new Set([...ASKS, ...c.leads.ask])].map((a) => { const on = c.leads.ask.includes(a); return <label key={a}><input type="checkbox" checked={on} disabled={!on && c.leads.ask.length >= 8} onChange={() => set(on ? c.leads.ask.filter((x) => x !== a) : [...c.leads.ask, a])} />{cap(a)}</label>; })}</div>
          <form className="f" noValidate onSubmit={add}><label htmlFor="own">Ask something else</label><div style={{ display: "flex", gap: 8, alignItems: "end" }}><input id="own" maxLength={60} value={own} aria-invalid={Boolean(ownBad)} onChange={(e) => { setOwn(e.target.value); setOwnBad(""); }} /><button className="btn line small" style={{ minHeight: 52 }}>Add it</button></div>{ownBad && <em className="err" role="alert" style={{ fontStyle: "normal" }}>{ownBad}</em>}</form></>}</>;
    }
    case "booking": return <><Switch label="Take appointment requests" help="It writes down the time the caller wants. Nothing is set until you confirm it." on={c.booking.on} set={(on) => edit({ booking: { ...c.booking, on } })} />
      {c.booking.on ? <><Field label={<>Rules for times <Count v={c.booking.rules} max={1000} /></>} help="Days, first and last visit, how long a job takes. Left empty, it offers your open hours."><textarea name="rules" maxLength={1000} value={c.booking.rules} onChange={(e) => edit({ booking: { ...c.booking, rules: e.target.value } })} /></Field>
        <div className="pick" role="group" aria-label="Add a rule">{["No same-day visits.", "Mornings only.", "Emergencies any time."].filter((x) => !c.booking.rules.includes(x)).map((x) => <button key={x} type="button" onClick={() => edit({ booking: { ...c.booking, rules: `${c.booking.rules.trim()} ${x}`.trim() } })}>Add “{x.slice(0, -1)}”</button>)}</div></> : <p className="note tight">It takes a message instead.</p>}
      <Link className="btn quiet small" style={{ justifySelf: "start", marginLeft: -14 }} href={to("dashboard/contacts#requests")}>See appointment requests</Link></>;
    case "follow": return <><Switch label="Text the caller after the call" help="One text, the same words every time. One person gets it at most once every 12 hours." on={c.followUp.on} set={(on) => edit({ followUp: { ...c.followUp, on } })} />
      {c.followUp.on && <Field label={<>Message <Count v={c.followUp.body} max={300} /></>} error={err("body")}><textarea name="body" maxLength={300} style={{ minHeight: 120 }} value={c.followUp.body} aria-invalid={Boolean(err("body"))} onChange={(e) => edit({ followUp: { ...c.followUp, body: e.target.value } })} /></Field>}
      {me.business.texting !== "approved" && <p className="note tight">Texts may not deliver until the phone carriers approve your business. <Link href={to("dashboard/messages")}>Messages</Link></p>}</>;
    case "minutes": return <Minutes page={page} saved={p.saved} ends={me.subscription?.periodEnd ? date(me.subscription.periodEnd, tz) : ""} say={toast} />;
  }
}

function Minutes({ page, saved, ends: end, say }: { page: Page; saved: (w: "stop" | "charge") => void; ends: string; say: (w: string) => void }) {
  const { me, reloadMe } = useDash(), { busy, run } = useDo(), store = useApi<Storefront>("public"), { used, included, whenOver } = page.minutes, free = endless(included);
  const rate = store.data ? price(store.data.overage.ai) : "";
  const pick = (w: "stop" | "charge") => void run(async () => { const r = await ask<{ warning: string | null }>("me/settings", "PATCH", { settings: { aiOverage: w } }); saved(w); void reloadMe(); say(r.warning ? plain(r.warning) : w === "stop" ? `Saved. It stops at ${included} minutes.` : `Saved. Extra AI minutes cost ${rate} each.`); }, w);
  if (free) return <><p>Shared by all your numbers.</p><Li a="AI minutes this month" b={used.toLocaleString("en-US")} c="This account has no limit." /></>;
  return <><p>Shared by all your numbers.{end && ` Starts again on ${end}.`}</p><Meter name="AI minutes" used={used} of={included} />
    {store.error ? <Trouble error={store.error} retry={() => void store.reload()} /> : <div role="radiogroup" aria-label="When the minutes run out"><p className="lab">When the {included} minutes run out</p>
      {([["stop", `Stop until ${end || "the next month"}`], ["charge", `Keep going at ${rate || "the extra rate"} a minute`]] as const).map(([v, n]) => <label key={v} className="radio"><input type="radio" name="over" checked={whenOver === v} disabled={Boolean(busy) || !store.data || me.role === "agent"} onChange={() => pick(v)} />{n}</label>)}
      <p className="note" style={{ fontSize: 16 }}>If it stops, calls go to your fallback phone or voicemail. This applies to every number and saves right away.</p></div>}
    <Link className="btn quiet small" style={{ justifySelf: "start", marginLeft: -14 }} href={to("dashboard/billing")}>See all usage</Link></>;
}

// ----- the three lists ---------------------------------------------------------

type ListKey = "faqs" | "services" | "transfers";
const LISTS: Record<ListKey, { add: string; none: string; gone: string; max: number; blank: Record<string, string>; f: [string, string, number, boolean?][]; sum: (x: Record<string, string>) => [string, string] }> = {
  faqs: { add: "Add a question", none: "Write the questions people ask most. Without an answer here, it takes a message.", gone: "Question removed.", max: 50, blank: { q: "", a: "" }, f: [["q", "Question", 300], ["a", "The answer", 1000, true]], sum: (x) => [x.q || "New question", x.a || "No answer yet"] },
  services: { add: "Add a service", none: "Without a price here, it says someone will call back with one.", gone: "Service removed.", max: 50, blank: { name: "", detail: "" }, f: [["name", "Service", 100], ["detail", "Price or details", 500]], sum: (x) => [x.name || "New service", x.detail || "No price yet"] },
  transfers: { add: "Add a person", none: "Nobody is listed, so it takes a message instead.", gone: "Person removed.", max: 10, blank: { name: "", to: "", when: "" }, f: [["name", "Name", 40], ["to", "Phone number", 30], ["when", "When to pass the call", 200, true]], sum: (x) => [`${x.name || "New person"}${x.to ? `, ${pretty(x.to)}` : ""}`, x.when || "When the caller asks for them"] },
};
function List({ k, c, edit, row, setRow, bad, clear }: BodyProps & { k: ListKey }) {
  const L = LISTS[k], items = c[k] as unknown as Record<string, string>[], { toast } = useSay(), box = useRef<HTMLDivElement>(null), latest = useRef(c);
  useEffect(() => { latest.current = c; });
  const put = (x: Record<string, string>[]) => edit({ [k]: x } as unknown as Partial<AssistantConfig>);
  const remove = (i: number) => { const x = items[i]; put(items.filter((_, j) => j !== i)); setRow(-1); toast(L.gone, () => { const l = [...(latest.current[k] as unknown as Record<string, string>[])]; l.splice(i, 0, x); put(l); }); };
  return <><div ref={box}>{items.length ? items.map((x, i) => { const [a, b] = L.sum(x), on = i === row; return <div className="rowx" key={i}><button type="button" aria-expanded={on} onClick={() => { clear(); setRow(on ? -1 : i); }}><span style={{ minWidth: 0 }}><b>{a}</b><span>{b}</span></span><i>{on ? "Close" : "Edit"}</i></button>
    {on && <div>{L.f.map(([f, name, max, tall]) => { const wrong = bad?.field === f ? bad.words : "", at = { name: f, maxLength: max, "aria-invalid": Boolean(wrong), value: f === "to" ? pretty(x[f]) : x[f], onChange: (e: { target: { value: string } }) => put(items.map((y, j) => (j === i ? { ...y, [f]: e.target.value } : y))) }; return <Field key={f} label={name} error={wrong}>{tall ? <textarea {...at} style={{ minHeight: 84 }} /> : <input {...at} {...(f === "to" ? { type: "tel", inputMode: "tel" as const } : {})} />}</Field>; })}<button type="button" className="btn line small" style={{ justifySelf: "start" }} onClick={() => remove(i)}>Remove</button></div>}</div>; }) : <p className="note" style={{ margin: 0 }}>{L.none}</p>}</div>
    {items.length < L.max ? <button type="button" className="btn line small" style={{ justifySelf: "start" }} onClick={() => { put([...items, { ...L.blank }]); setRow(items.length); requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("input,textarea")?.focus()); }}>{L.add}</button> : <p className="note" style={{ margin: 0 }}>{L.max} is the most.</p>}</>;
}

// ----- voices --------------------------------------------------------------------

const squig = (id: string) => { const n = 3 + ([...id].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 6); let d = "M0 14"; for (let x = 1; x <= 54; x++) d += `L${x} ${(14 + 10 * Math.sin((x * n) / 9) * Math.abs(Math.sin(x / 12 + n))).toFixed(1)}`; return d; };
function Voices({ c, edit, list }: { c: AssistantConfig; edit: (p: Partial<AssistantConfig>) => void; list: VoiceRow[] | null }) {
  const { me } = useDash(), { toast, fail } = useSay(), audio = useRef<HTMLAudioElement | null>(null), [play, setPlay] = useState<{ id: string; at: "loading" | "on" } | null>(null), [find, setFind] = useState(""), [many, setMany] = useState(6), turn = useRef(0);
  useEffect(() => () => { turn.current++; audio.current?.pause(); }, []);
  const all = useMemo(() => { const en = (list ?? []).filter((v) => !v.language || /^en/i.test(v.language)); return en.some((v) => v.id === c.voice) ? en : [{ id: c.voice, name: voiceName(c.voice) }, ...en]; }, [list, c.voice]);
  const [lead] = useState(c.voice), words = find.trim().toLowerCase(), about = (v: VoiceRow) => [v.gender && cap(v.gender.toLowerCase()), v.accent].filter(Boolean).join(", ");
  const hits = all.filter((v) => !words || `${v.name} ${about(v)}`.toLowerCase().includes(words)).sort((a, b) => Number(b.id === lead) - Number(a.id === lead)), shown = hits.slice(0, many);
  const hear = async (id: string) => {
    audio.current?.pause();
    if (play?.id === id) { turn.current++; return setPlay(null); }
    const me2 = ++turn.current; setPlay({ id, at: "loading" });
    const stop = () => { if (turn.current === me2) setPlay(null); };
    try {
      const res = await fetch(`/api/business-phone/me/receptionist/sample?voice=${encodeURIComponent(id)}&text=${encodeURIComponent((c.greeting || `Hello, this is ${c.name}. How can I help?`).slice(0, 300))}`);
      if (!res.ok) {
        const e = (await res.json().catch(() => ({}))) as { error?: string; code?: string }; stop();
        if (e.code === "not_connected") return toast("Voice samples play once phone service is connected.");
        if (res.status >= 500) reportCaught(new Error(`Voice sample answered ${res.status}`), "business-phone/voice-sample");
        return fail(new Error(plain(e.error ?? "The sample could not be played. Try again.")), { label: "Try again", run: () => void hear(id) });
      }
      const url = URL.createObjectURL(await res.blob()), a = new Audio(url);
      if (turn.current !== me2) return URL.revokeObjectURL(url);
      audio.current = a; a.onended = a.onpause = () => { URL.revokeObjectURL(url); stop(); };
      await a.play(); setPlay({ id, at: "on" });
    } catch (e) { stop(); reportCaught(e, "business-phone/voice-sample"); fail(new Error("The sample could not be played. Try again."), { label: "Try again", run: () => void hear(id) }); }
  };
  return <div><p className="lab" id="vox">Voice</p>{all.length > 6 && <label className="seek vfind"><Icon n="seek" /><input aria-label="Find a voice" placeholder="Find a voice, like female or British" value={find} onChange={(e) => { setFind(e.target.value); setMany(6); }} /></label>}
    <div className="voices" role="radiogroup" aria-labelledby="vox">{shown.map((v) => <div key={v.id} className="vrow"><label className="radio"><input type="radio" name="voice" checked={c.voice === v.id} onChange={() => edit({ voice: v.id })} /><span style={{ margin: 0 }}><b>{plain(v.name)}</b><small>{about(v) || (v.id === c.voice ? "Your voice now" : "English")}</small></span><svg width="54" height="28" viewBox="0 0 54 28" aria-hidden="true"><path d={squig(v.id)} fill="none" stroke={TEAL} strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" /></svg></label>
      <button type="button" className="btn line small" aria-label={`${play?.id === v.id ? "Stop" : "Hear"} ${plain(v.name)}`} onClick={() => void hear(v.id)}>{play?.id === v.id ? (play.at === "loading" ? "Loading" : "Stop") : "Hear it"}</button></div>)}</div>
    {hits.length > many && <button type="button" className="btn quiet small" style={{ marginLeft: -14 }} onClick={() => setMany(many + 12)}>Show more voices</button>}{!hits.length && <p className="note">No voice matches “{find.trim()}”.</p>}
    {!list && <p className="note" style={{ fontSize: 16, marginTop: 12 }}>{me.connected.phone ? "The other voices could not be loaded. Reload the page to try again." : "More voices to choose from appear here once phone service is connected."}</p>}</div>;
}

// ----- the rehearsal ---------------------------------------------------------------

function Rehearse({ config, section, row, scene, setScene, box }: { config: AssistantConfig; section: Section; row: number; scene: Scene; setScene: (s: Scene) => void; box?: boolean }) {
  const { me } = useDash(), key = JSON.stringify([config, scene, section, row]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { lines: raw, at, after } = useMemo(() => rehearse(config, scene, section, row, me.business.name), [key, me.business.name]);
  const words = JSON.stringify(raw), lines = useMemo(() => JSON.parse(words) as typeof raw, [words]), secs = Math.max(12, Math.round(lines.reduce((n, l) => n + l[1].length, 0) / 13));
  const call = useScript(lines, secs), hop = useRef(call), playing = useRef(false);
  useEffect(() => { hop.current = call; });
  // Stops on the line that is being edited, so the words can be read in place.
  useEffect(() => { const s = hop.current; if (playing.current) { playing.current = false; s.play(); } else s.seek(s.segs[Math.min(at, s.segs.length - 1)].b - 0.012); }, [lines, at]);
  const cv = useStill((el) => {
    const w = el.clientWidth, h = el.clientHeight, g = fit(el, w, h, 2); if (!g) return;
    const x0 = 16, x1 = w - 16, ph = x0 + (x1 - x0) * call.p, t = calm() ? 0 : call.t * 0.8; let col = ""; g.lineWidth = 3;
    for (let x = x0; x <= x1; x += 1.5) { const p = (x - x0) / (x1 - x0), done = x <= ph, s = call.segs.find((q) => p >= q.a && p <= q.b), k = call.segs.find((q) => p <= q.b + 0.006)?.who === "k", y = h / 2 + (s ? h * 0.4 * ends((p - s.a) / (s.b - s.a)) * syll(x * 1.7 + 90) * (done ? 1 : 0.62) * osc(x, done ? t : 0, 0.27) : 0), c = k ? (done ? CORAL : "#f3b3a6") : done ? TEAL : "#9cc6bd"; if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y); }
    g.stroke(); g.fillStyle = INK; g.fillRect(ph - 1.5, 8, 3, h - 16); g.beginPath(); g.arc(ph, h / 2, 9, 0, 7); g.fill();
  });
  const toggle = call.playing ? call.pause : call.play;
  const got = <section className="box got"><h2>What you get after this call</h2><ul className="after" data-component="animated-list">{after.map((a) => <li key={a.name + a.words}><b>{a.name}</b><p className={a.bubble ? "bub" : ""}>{a.words || "Nothing written yet"}</p></li>)}</ul></section>;
  return <><aside className="reh" data-standout="rehearsal-call" aria-label="Rehearsal call"><h2>Rehearsal call</h2><div className="pick" role="group" aria-label="What the caller wants">{SCENES.map(([k, n]) => <button key={k} type="button" aria-pressed={k === scene} onClick={() => { if (k === scene) call.replay(); else { playing.current = true; setScene(k); } }}>{n}</button>)}</div>
    <div className="player rec"><div className="scrub" {...sliderProps({ ...call, toggle, label: "Place in the example call" })}><canvas ref={cv} /></div><div className="pl"><button type="button" className="btn teal small" onClick={toggle}><Icon n={call.playing ? "pause" : "play"} />{call.playing ? "Pause" : "Play"}</button><button type="button" className="btn line small" onClick={call.replay}><Icon n="again" />Replay</button><span className="num">{mmss(call.t)} of {mmss(secs)}</span></div><ScriptLines call={call} riley={config.name || "Riley"} /></div>
    <p className="note" style={{ fontSize: 16, marginTop: 14 }}>An example, played as text with no sound. It changes as you edit. On a real call the wording varies.</p></aside>{box ? got : <div style={{ gridColumn: "1/-1" }}>{got}</div>}</>;
}
