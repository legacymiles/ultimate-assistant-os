"use client";

// Every feature, in the order one phone call needs it. The line beside the page
// is that call: it rings, it is answered, and the clock follows the scroll.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { to } from "@/lib/business-phone/brand";
import type { Plan, PlanLimits } from "@/lib/business-phone/types";
import { many, mmss, price, usd } from "./format";
import { calm, CORAL, ends, fit, INK, osc, syll, TEAL } from "./line";
import { names } from "./SiteFacts";
import { Li, Meter, Switch, useSay } from "./ui";
import { Player, Voice, type Line } from "./Voice";
import "./css/features.css";

interface Feature { n: string; d: string; has: (l: PlanLimits) => boolean; k: string; pic: ReactNode }
interface Moment { id: string; w: string; c: "c" | "t" | ""; at: number; q: string; f: Feature[] }
interface Shop { plans: Plan[]; extraNumberCents: number; aiCents: number }

const SHOP = "Harbor Plumbing", MAIN = "(937) 555-0142", DEMO = "An example. Nothing real is sent.";
const slug = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-");

// ----- small working pictures --------------------------------------------------------
const Pick = ({ label, list, now, set }: { label: string; list: string[]; now: number; set: (i: number) => void }) => <div className="sg" role="group" aria-label={label}>{list.map((x, i) => <button key={x} type="button" aria-pressed={i === now} onClick={() => set(i)}>{x}</button>)}</div>;
const Bub = ({ me, children }: { me?: boolean; children: ReactNode }) => <p className={`bub ${me ? "me" : "them"}`}>{children}</p>;
/** Choose one on the left, see what it does below. */
function Choose({ label, list, first = 0, say, children }: { label: string; list: string[]; first?: number; say: (i: number) => ReactNode; children?: ReactNode }) {
  const [i, set] = useState(first);
  return <><Pick label={label} list={list} now={i} set={set} /><div className="pane out1" key={i} aria-live="polite">{say(i)}</div>{children}</>;
}
function Days() {
  const [on, setOn] = useState([true, true, true, true, true, false, false]), n = on.filter(Boolean).length;
  return <><div className="days" role="group" aria-label="Days you are open">{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d, i) => <button key={d} type="button" aria-label={d} aria-pressed={on[i]} onClick={() => setOn(on.map((x, j) => (j === i ? !x : x)))}>{d[0]}</button>)}</div><p className="note" role="status">{n ? `Open ${many(n, "day")} a week, 8 AM to 5 PM. Press a day to change it.` : "Closed every day. All calls take the closed path."}</p></>;
}
function RileyOn() {
  const [on, setOn] = useState(true);
  return <><p className="md">{on ? "Riley is on. 87 calls answered this month." : "Riley is off. Calls go to voicemail."}</p><Voice segs="x:.03-.11 x:.15-.23 r:.3-.62 k:.68-.95" /><Switch label="Riley answers calls" help="Turn it off and calls ring your phone or go to voicemail." on={on} set={setOn} /></>;
}
function Greeting() {
  const [v, setV] = useState(`You have reached ${SHOP}.`);
  return <><label className="f">Greeting<input name="greeting" value={v} maxLength={90} onChange={(e) => setV(e.target.value)} /></label><p className="say3" aria-live="polite">“{v.trim() || `You have reached ${SHOP}.`}”</p></>;
}
const VM: Line[] = [["k", "Hi, I’m calling about the quote for the kitchen sink. Call me back when you can."]];
function Voicemail() {
  const [heard, setHeard] = useState(false);
  return <><Player lines={VM} secs={14} speed={1} quiet /><p className="note">A drawing of a voicemail. It has no sound.</p><Switch label="Heard" help="(937) 555-0171, 12:10 PM" on={heard} set={setHeard} /></>;
}
function CallOut() {
  const [at, setAt] = useState(-1), timers = useRef<ReturnType<typeof setTimeout>[]>([]), stop = () => timers.current.forEach(clearTimeout);
  useEffect(() => stop, []);
  const [you, them] = [["Ringing", "Waiting"], ["You picked up", "Ringing"], ["Connected", "Connected"]][at] ?? [];
  return <><div aria-live="polite">{you ? <><Li a="Your phone" b={you} /><Li a="Marcus Bell" b={them} /></> : <><Li a="Marcus Bell" b="(937) 555-0128" /><Li a="He sees" b={MAIN} /></>}</div>
    <button type="button" className="btn line small gap" onClick={() => { stop(); setAt(0); timers.current = [setTimeout(() => setAt(1), 1300), setTimeout(() => setAt(2), 2700)]; }}>{you ? "Show it again" : "See a call to Marcus"}</button></>;
}
function Asked() {
  const [ok, setOk] = useState(false), { toast } = useSay();
  return <><p className="md">Dana asked for 8 AM tomorrow</p><p className="note" role="status">{ok ? "Confirmed by you" : "Waiting for you"}</p>{!ok && <div className="acts gap"><button type="button" className="btn teal small" onClick={() => { setOk(true); toast(DEMO, () => setOk(false)); }}>Confirm 8 AM</button></div>}</>;
}
function Words() {
  const L: Line[] = [["r", "Is the water shut off?"], ["k", "Yes, just now."], ["r", "I can ask for 8 AM tomorrow."], ["k", "Yes please."]], [now, setNow] = useState(3);
  return <><div className="script">{L.map(([w, t], i) => <button key={t} type="button" className={`${w} ${i === now ? "now" : ""}`} aria-pressed={i === now} onClick={() => setNow(i)}><i>{w === "r" ? "Riley" : "Dana"}</i><span>{t}</span></button>)}</div><p className="note">Press a line to mark it.</p></>;
}
function Leads() {
  const L = ["Name", "Reason for calling", "Address", "Email"], [on, setOn] = useState([true, true, false, false]), want = L.filter((_, i) => on[i]).map((x) => x.toLowerCase());
  return <>{L.map((x, i) => <Switch key={x} label={x} on={on[i]} set={(v) => setOn(on.map((y, j) => (j === i ? v : y)))} />)}<p className="note" role="status">{want.length ? `Riley asks for: ${want.join(", ")}.` : "Riley saves only the caller’s number."}</p></>;
}
const CALLS: [string, string, string][] = [["Dana Whitfield", "6:42 PM", "Riley"], ["(937) 555-0177", "4:15 PM", "Missed"], ["Marcus Bell", "2:05 PM", "You called"], ["Owen Hart", "11:48 AM", "Riley"]];
function Recorded() {
  const [on, setOn] = useState(false);
  return <><Switch label="Record calls" on={on} set={setOn} /><p className="say3" aria-live="polite">“{on && "This call may be recorded. "}{SHOP}, this is Riley. How can I help?”</p></>;
}
function Texting() {
  const [sent, setSent] = useState<string[]>([]), [v, setV] = useState(""), { toast } = useSay(), box = useRef<HTMLInputElement>(null);
  return <><Bub>Is the invoice for the disposal ready?</Bub><Bub me>Yes, I’ll send it over this afternoon.</Bub>{sent.map((t, i) => <Bub me key={i}>{t}</Bub>)}
    <form className="wr" onSubmit={(e) => { e.preventDefault(); const t = v.trim(); if (!t) { box.current?.focus(); return toast("Write a message first."); } setSent([...sent, t]); setV(""); toast(DEMO, () => setSent((s) => s.slice(0, -1))); }}><input ref={box} name="reply" aria-label="Reply to Priya Nair" placeholder="Reply to Priya" autoComplete="off" maxLength={160} value={v} onChange={(e) => setV(e.target.value)} /><button className="btn teal small">Try it</button></form></>;
}
function TextBack() {
  const [on, setOn] = useState(true);
  return <><Switch label="Text back missed calls" on={on} set={setOn} />{on ? <Bub me>Sorry we missed you. This is {SHOP}. What can we help with?</Bub> : <p className="note">Off. Missed callers get no text.</p>}</>;
}
function People() {
  const [q, setQ] = useState(""), P = [["Dana Whitfield", "(937) 555-0163"], ["Marcus Bell", "(937) 555-0128"], ["Priya Nair", "(937) 555-0150"], ["Owen Hart", "(937) 555-0134"], ["Lena Ortiz", "(937) 555-0106"]], hit = P.filter((p) => p.join(" ").toLowerCase().includes(q.trim().toLowerCase())).slice(0, 3);
  return <><label className="f">Find a contact<input type="search" name="contact" placeholder="Name or number" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} /></label><div className="gap">{hit.length ? hit.map(([a, b]) => <Li key={a} a={a} b={b} />) : <p className="note">Nobody by that name or number.</p>}</div></>;
}

const every = () => true, hasAi = (l: PlanLimits) => l.ai;
function moments({ plans, extraNumberCents, aiCents }: Shop): Moment[] {
  const many1 = plans.find((p) => p.limits.numbers > 1)?.limits.numbers, ai = plans.find((p) => p.limits.ai), big = (ai ?? plans[plans.length - 1])?.limits;
  return [
    { id: "rings", w: "It rings", c: "c", at: 0, q: `Dana Whitfield is calling ${MAIN}.`, f: [
      { n: "Local and toll-free numbers", d: "Choose an area code near your customers, or a number that is free to call.", has: every, k: "phone number area code 800 buy", pic: <Choose label="Kind of number" list={["Local", "Toll-free"]} say={(i) => <p className="xl num">{[MAIN, "(800) 555-0199"][i]}</p>}><p className="note"><Link className="deep" href={to("lines")}>Search by area code or city</Link></p></Choose> },
      { n: "Several numbers", d: "One for the shop, one for new jobs. You see which one they called.", has: (l) => l.numbers > 1, k: "lines multiple three numbers extra", pic: <><Li a={MAIN} b="Main line" /><Li a="(937) 555-0118" b="New jobs" /><Li a="(800) 555-0199" b="Toll-free" /><p className="note">{many1} included. More are {price(extraNumberCents)} a month each.</p></> },
      { n: "Business hours", d: "Calls take one path when you are open and another when you are closed.", has: (l) => l.businessHours, k: "open closed schedule after hours weekend", pic: <Days /> },
      { n: "Call forwarding", d: "Ring the phone you carry. Choose what happens if you can’t pick up.", has: every, k: "forward ring my phone cell route", pic: <Choose label="If nobody picks up" list={ai ? ["Then voicemail", "Then Riley"] : ["Then voicemail"]} say={(i) => <div className="gap"><Li a="Rings your phone" b="25 seconds" /><Li a="Then" b={i ? "Riley answers" : "Voicemail"} c={i ? `Riley needs the ${ai?.name} plan.` : "They hear your message and leave theirs."} /></div>} /> }] },
    { id: "answered", w: "It’s answered", c: "t", at: 6, q: `“${SHOP}, this is Riley. How can I help?”`, f: [
      { n: "AI receptionist, day and night", d: "Riley picks up when you can’t, or takes every call if you prefer.", has: hasAi, k: "riley answering 24/7 robot assistant voice", pic: <RileyOn /> },
      { n: "Your own greeting", d: "Write what callers hear first.", has: every, k: "greeting welcome message custom", pic: <Greeting /> },
      { n: "Voicemail", d: "Play it, call back or text back from your dashboard.", has: every, k: "message audio play missed", pic: <Voicemail /> },
      { n: "Calling out", d: "Press Call. We ring your phone, then connect the customer, who sees your business number.", has: every, k: "outgoing call back dial caller id", pic: <CallOut /> }] },
    { id: "understood", w: "It’s understood", c: "t", at: 19, q: "“My water heater is leaking all over the garage.”", f: [
      { n: "Answers from your notes", d: "Write your hours, services, prices and common questions. Riley works from what is there.", has: hasAi, k: "knowledge faq questions business information services prices", pic: <Choose label="Ask Riley" list={["Open Saturday?", "Sump pumps?", "Gas lines?"]} say={(i) => <p className="say3 huge">{["“We’re open Monday to Friday, 8 AM to 5 PM.”", "“Yes, we replace sump pumps, water heaters and disposals.”", "“I don’t have that written down. Can I take a message?”"][i]}</p>} /> },
      { n: "Passing a call to you", d: "List the people who take calls and when to put someone through.", has: hasAi, k: "transfer hand off person", pic: <><Bub>Can I talk to Sam?</Bub><Bub me>Sure, I’ll put you through.</Bub><div className="gap"><Li a="Sam Rourke" b="Owner" c="When the caller asks for him" /></div></> },
      { n: "Appointment requests", d: "Riley takes the day and time they want, following rules you write. You confirm it.", has: hasAi, k: "booking schedule calendar appointment time", pic: <Asked /> },
      { n: "Name, voice and manner", d: "Choose how your receptionist sounds and how it speaks.", has: hasAi, k: "personality custom voices riley", pic: <Choose label="Manner" list={["Warm", "Calm", "Brief"]} say={(i) => <p className="say3">{["“Thanks for calling. How can I help today?”", `“${SHOP}. How can I help?”`, `“${SHOP}. What do you need?”`][i]}</p>}><p className="note"><Link className="deep" href={to("receptionist")}>Build your own</Link></p></Choose> }] },
    { id: "written", w: "It’s written down", c: "t", at: 62, q: "“8 AM tomorrow, please.”", f: [
      { n: "Call summaries", d: "What they need, in a sentence, for every call Riley takes.", has: hasAi, k: "summary notes ai", pic: <Choose label="Call" list={["Dana", "Owen", "Lena"]} say={(i) => <p className="md sumline">{["Water heater leaking, water is off. Asked for 8 AM tomorrow.", "Wants a price on replacing a sump pump. Asked for a call back today.", "Kitchen tap dripping. Asked for Friday at 10 AM."][i]}</p>} /> },
      { n: "The whole conversation", d: "Read every word of a call Riley took.", has: hasAi, k: "transcript text", pic: <Words /> },
      { n: "Lead capture", d: "Decide what Riley asks for before the call ends.", has: hasAi, k: "leads name email reason contact details", pic: <Leads /> },
      { n: "Call history", d: "Every call, newest first. Show only what you want.", has: every, k: "log list missed incoming outgoing filter search", pic: <Choose label="Show" list={["All", "Missed", "Riley"]} say={(i) => <div className="gap">{CALLS.filter((c) => !i || c[2] === ["", "Missed", "Riley"][i]).map(([a, b, c]) => <Li key={a} a={a} b={b} c={c === "Missed" ? <span className="c">{c}</span> : c} />)}</div>} /> },
      { n: "Call recording", d: "Keeps the sound of the calls Riley takes. Off until you turn it on, and then callers are told at the start.", has: hasAi, k: "record audio privacy", pic: <Recorded /> }] },
    { id: "texted", w: "It’s texted", c: "c", at: 108, q: "The call ends after 1 minute 48 seconds.", f: [
      { n: "Business texting", d: "Text customers from your business number. Carriers must approve your business registration before texts deliver.", has: every, k: "sms message text registration carriers", pic: <Texting /> },
      { n: "Missed-call text-back", d: "Miss a call and they get your message by itself.", has: (l) => l.textBack, k: "automatic missed text back", pic: <TextBack /> },
      { n: "Text after a Riley call", d: "One message you write, sent when the call ends.", has: hasAi, k: "follow-up follow up confirmation", pic: <><p className="note first">Dana’s call ended, 6:44 PM</p><Bub me>{SHOP}: thanks for calling. We have your request and will confirm it shortly.</Bub></> },
      { n: "Automatic replies", d: "Answer new texts when you can’t get to them.", has: every, k: "auto reply after hours always", pic: <Choose label="Reply by itself" first={1} list={["Off", "After hours", "Always"]} say={(i) => <div className="gap"><Bub>Are you around tonight?</Bub>{i ? <Bub me>{i === 1 ? "Thanks for your text. We will reply when we open." : "Thanks for your text. We will reply soon."}</Bub> : <p className="note">Waits in your messages for you.</p>}</div>} /> }] },
    { id: "after", w: "And after", c: "", at: 109, q: "Your hands are free. Everything is waiting in one place.", f: [
      { n: "One shared inbox", d: "Calls and texts from all your numbers, kept together for each customer.", has: (l) => l.numbers > 1, k: "team shared inbox messages thread", pic: <><Li a="Dana Whitfield, call" b="6:42 PM" c="Riley took a request for 8 AM tomorrow." /><Li a="Text to Dana" b="6:44 PM" c="Thanks for calling. We have your request." /><Li a="Priya Nair, text" b="1:20 PM" c="Is the invoice for the disposal ready?" /></> },
      { n: "Contacts", d: "Keep names, numbers and what people called about in one list.", has: every, k: "people customers address book", pic: <People /> },
      { n: "Usage you can see", d: "What you have used, next to what your plan includes.", has: every, k: "billing minutes limit overage meter", pic: big && <><Meter name="Call minutes" used={Math.round(big.callMinutes * 0.57)} of={big.callMinutes} /><Meter name="Texts" used={Math.round(big.texts * 0.412)} of={big.texts} />{big.aiMinutes > 0 && <Meter name="AI minutes" used={Math.round(big.aiMinutes * 0.54)} of={big.aiMinutes} />}</> },
      { n: "A choice at the limit", d: "When your AI minutes run out, stop or keep going. You decide ahead of time.", has: hasAi, k: "overage extra minutes cost limit", pic: <Choose label={`At ${ai?.limits.aiMinutes ?? 0} AI minutes`} list={["Stop", "Keep going"]} say={(i) => <p className="md">{["Calls go to your phone or voicemail until your plan renews.", `Riley keeps answering at ${usd(aiCents)} a minute.`][i]}</p>} /> }] }];
}

export function Features(shop: Shop) {
  const { plans } = shop, [q, setQ] = useState(""), [pl, setPl] = useState(""), [cur, setCur] = useState("rings"), root = useRef<HTMLDivElement>(null), find = useRef<HTMLInputElement>(null);
  // A feature nobody can buy any more is not a feature.
  const all = useMemo(() => moments(shop).map((m) => ({ ...m, f: m.f.filter((f) => !plans.length || plans.some((p) => f.has(p.limits))) })), [shop.plans]); // eslint-disable-line react-hooks/exhaustive-deps
  const word = q.trim().toLowerCase(), plan = plans.find((p) => p.id === pl), total = all.reduce((n, m) => n + m.f.length, 0);
  const show = all.map((m) => ({ ...m, f: m.f.filter((f) => (!word || `${f.n} ${f.d} ${f.k} ${m.w}`.toLowerCase().includes(word)) && (!plan || f.has(plan.limits))) })).filter((m) => m.f.length), hits = show.reduce((n, m) => n + m.f.length, 0);
  const where = (f: Feature) => { const w = plans.filter((p) => f.has(p.limits)); return w.length === plans.length ? "Every plan" : `${names(w)}${w.length === 1 ? " plan" : ""}`; };
  const now = show.find((m) => m.id === cur) ?? show[0], ids = show.map((m) => `${m.id}${m.f.length}`).join();
  useEffect(() => (ids ? follow(root.current!, setCur) : undefined), [ids]);
  const links = show.map((m) => <a key={m.id} href={`#${m.id}`} aria-current={m.id === now?.id ? "true" : undefined}>{m.w}</a>);
  return <div className="pg-features" ref={root}>
    <section className="fh"><div className="in"><div className="g"><h1>Every feature, in the order a call needs it.</h1>
      <div><label className="look">Find a feature<input type="search" name="find" ref={find} placeholder="voicemail, hours, texts" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && hits) root.current?.querySelector(".callt")?.scrollIntoView(); }} /></label>
        <div className="plansel" role="radiogroup" aria-label="Show features in a plan">{[{ id: "", name: "All plans" }, ...plans].map((p) => <label className="opt" key={p.id}><input type="radio" name="plan" checked={pl === p.id} onChange={() => setPl(p.id)} />{p.name}</label>)}</div></div></div>
      <div className="idx">{show.map((m) => <div key={m.id}><h2 className={m.c}>{m.w}</h2>{m.f.map((f) => <a key={f.n} href={`#${slug(f.n)}`}>{f.n}</a>)}</div>)}</div>
      <p className="cnt" role="status">{word || plan ? `${hits} of ${total} features${plan ? ` in ${plan.name}` : ""}${word ? ` for “${q.trim()}”` : ""}` : `${total} features. Shown below with one shop’s example data.`}</p></div></section>
    {show.length > 0 && <div className="mbar"><b className="num" data-clk>0:00</b><label className="sel"><select aria-label="Go to a moment in the call" value={now.id} onChange={(e) => document.getElementById(e.target.value)?.scrollIntoView()}>{show.map((m) => <option key={m.id} value={m.id}>{m.w}</option>)}</select></label></div>}
    <div className={`wrapbg ${show.length ? "" : "none0"}`}><div className="callt">
      <aside className="rail"><p className="clk num" data-clk data-standout="call-clock">0:00</p><p className="nowf">{now?.q}</p><nav aria-label="Moments in the call">{links}</nav></aside>
      <div className="beam" data-component="tracing-beam" aria-hidden="true"><canvas /></div>
      <div className="calls">{show.map((m) => <section className="mo" id={m.id} key={m.id}><h2 className={m.c}>{m.w}.</h2><div className="fs">{m.f.map((f, i) => <article className={`fe ${!i ? "lead2" : i === m.f.length - 1 && m.f.length % 2 === 0 ? "wide" : ""}`} id={slug(f.n)} key={f.n}><div><h3>{f.n}</h3><p className="d">{f.d}</p>{plans.length > 0 && <p className="pl2">{where(f)}</p>}</div><div className="pic">{f.pic}</div></article>)}</div></section>)}
        {!show.length && <div className="nohit"><p>Nothing here for “{q.trim()}”. Try calls, texts or hours.</p><button type="button" className="btn fill" onClick={() => { setQ(""); setPl(""); find.current?.focus(); }}>Show every feature</button></div>}</div>
    </div></div>
    <section className="endcta"><div className="in"><h2>Pick the number. The rest is ready.</h2><div className="cta"><Link className="btn fill" href={to("get-started")}>Get a business number</Link><Link className="btn line" href={to("pricing")}>Compare plans</Link></div></div></section></div>;
}

const AT: Record<string, [number, number]> = { rings: [0, 6], answered: [6, 19], understood: [19, 62], written: [62, 108], texted: [108, 109], after: [109, 109] };
/** Ties the clock and the line beside the call to the scroll position. */
function follow(root: HTMLElement, onMoment: (id: string) => void) {
  const beam = root.querySelector<HTMLElement>(".beam")!, cv = beam.querySelector("canvas")!, body = root.querySelector<HTMLElement>(".calls")!, still = calm();
  let raf = 0, cur = "";
  const kick = () => { raf ||= requestAnimationFrame(draw); };
  function draw() {
    raf = 0;
    const box = beam.getBoundingClientRect(), top = box.top, line = innerHeight * 0.42 - top;
    const pos = [...root.querySelectorAll<HTMLElement>(".mo")].map((e) => { const r = e.getBoundingClientRect(); return { id: e.id, a: r.top - top, b: r.bottom - top }; });
    if (!pos.length) return;
    let i = 0; while (i < pos.length - 1 && line > pos[i + 1].a) i++;
    const p = pos[i], [t0, t1] = AT[p.id], u = Math.max(0, Math.min(1, (line - p.a) / (p.b - p.a))), words = mmss(Math.min(108, t0 + (t1 - t0) * u));
    root.querySelectorAll("[data-clk]").forEach((e) => { if (e.textContent !== words) e.textContent = words; });
    if (cur !== p.id) { cur = p.id; onMoment(cur); }
    // With reduced motion the whole line is drawn once and stands still.
    const w = beam.clientWidth, h = still ? beam.clientHeight : innerHeight, g = fit(cv, w, h, still ? 1 : 1.5);
    if (!g) return;
    cv.style.height = `${h}px`;
    const off = still ? 0 : Math.max(0, Math.min(-top, beam.clientHeight - h)), head = still ? 1e9 : line, phone = w < 50, x0 = phone ? 14 : w * 0.42, wide = phone ? 9 : 30;
    for (const [lag, sc, lw, al] of [[15, 0.7, phone ? 1 : 1.6, 0.3], [0, 1, phone ? 2.5 : 4, 1]]) {
      g.lineWidth = lw; g.globalAlpha = al; let col = "";
      for (let y = 0; y <= h; y += 2) {
        const Y = y + off, s = pos.find((q) => Y >= q.a && Y < q.b) ?? pos[pos.length - 1], v = Math.max(0, Y - s.a), done = Y <= head, ring = s.id === "rings", turn = Math.floor(v / 560) % 2;
        const a = ring ? (v % 420 < 250 && v % 62 < 44 ? 0.34 : 0) : s.id === "after" || v % 560 >= 470 ? 0 : ends((v % 560) / 470), caller = ring || (s.id === "understood" && !turn) || (s.id === "texted" && turn === 1);
        const x = x0 + wide * a * syll(Y * 1.3) * sc * osc(Y - lag, 0, ring ? 0.42 : 0.13) * (done ? 1 : 0.55), c = s.id === "after" ? (done ? INK : "#a9ad9c") : caller ? (done ? CORAL : "#f8c4b8") : done ? TEAL : "#a5cdc4";
        if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
    if (!still && head - off > 0 && head - off < h) { g.fillStyle = INK; g.beginPath(); g.arc(x0, head - off, phone ? 7 : 11, 0, 7); g.fill(); }
  }
  addEventListener("scroll", kick, { passive: true }); addEventListener("resize", kick);
  const size = new ResizeObserver(kick); size.observe(body); kick();
  return () => { cancelAnimationFrame(raf); size.disconnect(); removeEventListener("scroll", kick); removeEventListener("resize", kick); };
}
