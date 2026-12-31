"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { to } from "@/lib/business-phone/brand";
import type { Plan } from "@/lib/business-phone/types";
import { price, usd } from "./format";
import { Icon } from "./icons";
import { calm, CORAL, ends, fit, INK, osc, syll, TEAL } from "./line";
import { planFacts, startPlan, type Shop } from "./SiteFacts";
import { Go, Li, Sheet, Switch, useSay } from "./ui";
import { Player, ScriptLines, sliderProps, useScript, Voice, type Line, type Script } from "./Voice";
import "./css/receptionist.css";

const HOURS = [["2:14 AM", "“There’s water coming through the ceiling.”"], ["7:05 AM", "“Do you have anything open today?”"], ["11:48 AM", "“Do you replace sump pumps?”"], ["6:42 PM", "“My water heater is leaking all over the garage.”"]];

export function Receptionist({ shop }: { shop: Shop }) {
  const { ai } = planFacts(shop.plans), [at, setAt] = useState(3), [name, setName] = useState("Riley"), head = useRef<HTMLSpanElement>(null), l = ai?.limits;
  const pick = (i: number) => { setAt(i); if (!calm()) head.current?.animate([{ opacity: 0, transform: "translateY(.25em)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,1.1,.3,1)" }); };
  return <div className="pg-receptionist">
    <section className="clockh"><div className="in"><h1><span className="num" ref={head}>It’s {HOURS[at][0]}.</span><span className="t">Riley answers.</span></h1>
      <div className="low2"><p className="lead">An AI receptionist for your business number, 24 hours a day. It greets callers your way, answers from what you wrote down, and takes the name, the job and the time they want.</p>
        <div className="cta"><Link className="btn fill" href={startPlan(ai)}>Turn on an AI receptionist</Link><a className="btn line" href="#build">Build one now</a></div></div></div>
      <Voice segs="k:.055-.13 r:.14-.235 k:.29-.36 r:.37-.47 k:.52-.58 r:.59-.71 k:.74-.83 r:.84-.96" />
      <div className="in hours num" role="group" aria-label="Example calls through the day">{HOURS.map(([t, q], i) => <button key={t} type="button" aria-pressed={i === at} onClick={() => pick(i)}><b>{t}</b><span>{q}</span></button>)}</div></section>

    <Builder name={name} setName={setName} href={startPlan(ai)} />

    <section className="shot"><img src="/business-phone/salon.jpg" alt="A hairdresser pinning a client’s hair, both hands busy" width={1280} height={720} loading="lazy" style={{ objectPosition: "50% 30%" }} /><div className="ov"><h2>Both hands busy, and the phone rings.</h2><p className="lead">Riley answers with your greeting, asks what the caller needs and writes it down. You read it when the chair is empty.</p></div></section>
    <Knows />
    <section className="sec hand"><div className="in"><h2>Not every call is a job.</h2><ul>{[
      ["Can I talk to Sam?", "k:.04-.4 x:.52-.68 x:.76-.92", "It puts them through.", "You list who can take calls, their phone number and when to pass a call on."],
      ["Could someone come Friday at 10?", "k:.04-.4 r:.5-.94", "It takes down the request.", "Only times you allow. You confirm each one yourself."],
      ["Tell Jo the gate code changed.", "k:.04-.5 r:.6-.8", "It takes a message.", "With who it is from and who it is for."],
      ["Am I talking to a real person?", "k:.04-.4 r:.5-.94", "It says it is an AI receptionist.", "And offers to take a message or pass the call on."],
    ].map(([q, segs, does, how]) => <li key={q}><q>{q}</q><Voice segs={segs} /><p><b>{does}</b>{how}</p></li>)}</ul></div></section>
    <After />
    {ai && ai.limits.aiMinutes > 0 && <Minutes plan={ai} rate={shop.overage.ai} />}

    <section className="endcta"><div className="in"><h2>Let {name.slice(0, 14).trim() || "Riley"} take the next one.</h2><p className="lead" style={{ marginTop: 0 }}>{ai && l ? `${ai.name} is ${price(ai.price_cents)} a month with ${l.numbers} ${l.numbers === 1 ? "number" : "numbers"}, ${l.callMinutes.toLocaleString("en-US")} call minutes, ${l.texts.toLocaleString("en-US")} texts and ${l.aiMinutes.toLocaleString("en-US")} AI minutes. ` : ""}Pay by card, cancel when you like.</p><div className="cta"><Link className="btn fill" href={startPlan(ai)}>Turn on an AI receptionist</Link><Link className="btn line" href={to("pricing")}>Compare plans</Link></div></div></section>
  </div>;
}

// ----- words you can change where they stand -------------------------------------

/** Text edited in place. The browser owns the letters while someone types; `value` takes over when it changes from outside. */
function Words({ value, set, label, max = 60, className, onEmpty }: { value: string; set: (v: string) => void; label: string; max?: number; className?: string; onEmpty: () => void }) {
  const el = useRef<HTMLSpanElement>(null), [first] = useState(value), read = () => el.current!.textContent!.replace(/\s+/g, " ").trim();
  // An older browser that only knows contenteditable="true" still gets an editable field.
  useEffect(() => { if (!el.current!.isContentEditable) el.current!.contentEditable = "true"; }, []);
  useEffect(() => { if (el.current !== document.activeElement && read() !== value) el.current!.textContent = value; }, [value]);
  return <span ref={el} className={className} contentEditable="plaintext-only" suppressContentEditableWarning role="textbox" tabIndex={0} aria-label={label} spellCheck={false}
    onFocus={() => getSelection()?.selectAllChildren(el.current!)}
    onInput={() => { const s = el.current!; if (s.textContent!.length > max) { s.textContent = s.textContent!.slice(0, max); getSelection()?.collapse(s, s.childNodes.length); } set(read()); }}
    onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); el.current!.blur(); } }}
    onBlur={() => { getSelection()?.removeAllRanges(); if (!read()) { el.current!.textContent = value; onEmpty(); } }}>{first}</span>;
}

// ----- build your own ---------------------------------------------------------------

interface Trade { n: string; b: string; who: string; need: string; sorry: string; ask: string; ans: string; when: string; t: string; time: string; job: string }
const TRADES: Trade[] = [
  { n: "Plumber", b: "Harbor Plumbing", who: "Dana Whitfield", need: "Hi, my water heater is leaking all over the garage.", sorry: "Oh no, I’m sorry.", ask: "Is the water shut off?", ans: "Yes, just now.", when: "When would you like someone to come?", t: "8 AM tomorrow, if you can.", time: "8 AM tomorrow", job: "Water heater leaking, water is off" },
  { n: "Salon", b: "Main Street Salon", who: "Tess Moran", need: "Hi, can I get a trim before the weekend?", sorry: "Lovely, happy to help.", ask: "Would you like a certain stylist?", ans: "Jamie, if she’s free.", when: "What day and time suits you?", t: "Thursday around 4.", time: "Thursday at 4 PM", job: "Trim, with Jamie if she is free" },
  { n: "Dentist", b: "Oak Street Dental", who: "Alan Reyes", need: "I have a sore tooth and I can’t chew on it.", sorry: "That sounds painful, I’m sorry.", ask: "Is there any swelling or fever?", ans: "No, it just hurts.", when: "How soon would you like to come in?", t: "This afternoon, about 2:30.", time: "Today at 2:30 PM", job: "Sore tooth, no swelling or fever" },
  { n: "Landscaper", b: "Green Valley Lawns", who: "Ruth Kemp", need: "I’d like a price for clearing a big back yard.", sorry: "Sure, that’s a good project.", ask: "Roughly how big is it?", ans: "About half an acre.", when: "When could someone come and look?", t: "Saturday morning, 9 o’clock.", time: "Saturday at 9 AM", job: "Yard clearing, about half an acre" },
  { n: "Auto shop", b: "Eastside Auto", who: "Chris Doyle", need: "My brakes started squealing on the way to work.", sorry: "Thanks for calling about it.", ask: "What car is it?", ans: "A 2016 Civic.", when: "When could you bring it in?", t: "Monday, first thing. 8 AM.", time: "Monday at 8 AM", job: "Squealing brakes, 2016 Civic" },
];
const WAYS = { Warm: ["Thanks for calling ", ", this is ", ". ", "How can I help today?"], Calm: ["", ", this is ", ". ", "How can I help?"], Brief: ["", ", ", " speaking. ", "What do you need?"] };
type Way = keyof typeof WAYS;
/** How tall and how fast the drawn line is for each kind of voice. */
const VOICES = { "Soft and low": [0.8, 0.1], Bright: [1.05, 0.21], Deep: [1.15, 0.072], Even: [0.62, 0.15] };
type Sound = keyof typeof VOICES;
const KNOWN = [3, 5, 7, 8], SECS = 22;

function script(t: Trade, way: Way, greeting: string, business: string): Line[] {
  const first = t.who.split(" ")[0], warm = way === "Warm", brief = way === "Brief";
  return [["r", greeting], ["k", t.need], ["r", `${warm ? `${t.sorry} ` : brief ? "Got it. " : "Thank you for telling me. "}${t.ask}`], ["k", t.ans], ["r", t.when], ["k", t.t],
    ["r", brief ? "Your name?" : warm ? "I’ve got that. Can I take your name?" : "I have that down. May I take your name?"], ["k", `${t.who}. This number is fine.`],
    ["r", brief ? `Noted, ${first}. ${business} will confirm the time.` : warm ? `Thank you, ${first}. ${business} will confirm the time with you.` : `Thank you, ${first}. ${business} will be in touch to confirm the time.`]];
}

function Builder({ name, setName, href }: { name: string; setName: (v: string) => void; href: string }) {
  const [trade, setTrade] = useState(0), [way, setWay] = useState<Way>("Warm"), [sound, setSound] = useState<Sound>("Soft and low"), [biz, setBiz] = useState<string | null>(null), [end, setEnd] = useState<string | null>(null);
  const t = TRADES[trade], w = WAYS[way], business = biz || t.b, who = name || "Riley", greeting = `${w[0]}${business}${w[1]}${who}${w[2]}${end || w[3]}`;
  const lines = useMemo(() => script(t, way, greeting, business), [t, way, greeting, business]), call = useScript(lines, SECS, 1), live = call.touched && call.t < SECS, part = call.t > 0 && call.t < SECS;
  const knob = <T extends string>(label: string, list: T[], now: T, pick: (v: T) => void) => <div className="knob" role="radiogroup" aria-label={label}><b>{label}</b><div>{list.map((x) => <label key={x} className="opt"><input type="radio" name={label} checked={x === now} onChange={() => pick(x)} />{x}</label>)}</div></div>;
  return <section className="build" id="build"><div className="in">
    <div className="hd"><h2>Change the words. This is what callers hear.</h2><p>Click anything underlined and type.</p></div>
    <p className="greet" data-standout="build-your-receptionist">{w[0]}<Words label="Your business name" value={business} set={(v) => setBiz(v || null)} onEmpty={() => setBiz(null)} />{w[1]}<Words label="Receptionist’s name" value={who} max={24} set={setName} onEmpty={() => setName("Riley")} />{w[2]}<Words label="Rest of the greeting" value={end || w[3]} set={(v) => setEnd(v || null)} onEmpty={() => setEnd(null)} /></p></div>
    <Wave call={call} sound={sound} seed={trade} />
    <div className="in"><div className="ctl"><div className="knobs">{knob("Your trade", TRADES.map((x) => x.n), t.n, (v) => setTrade(TRADES.findIndex((x) => x.n === v)))}{knob("Personality", Object.keys(WAYS) as Way[], way, (v) => { setWay(v); setEnd(null); })}{knob("Voice", Object.keys(VOICES) as Sound[], sound, setSound)}</div>
      <div className="acts"><button type="button" className="btn fill" onClick={call.playing ? call.pause : call.play}><Icon n={call.playing ? "pause" : "play"} />{call.playing ? "Pause" : part ? "Keep playing" : "Play this call"}</button><button type="button" className="btn line" onClick={call.replay}><Icon n="again" />Replay</button></div></div>
      <div className="pad2"><div><ScriptLines call={call} riley={who.slice(0, 9)} name={t.who.split(" ")[0]} /><p className="note">An example call made from your words, played as text. You hear each voice out loud when you set yours up.</p></div>
        <div className="slip"><h3>What {who} wrote down</h3><dl>{[["Needs", t.job], ["Asked for", t.time], ["Name", t.who], ["Next", "You confirm the time"]].map(([a, b], i) => <div key={a} className={live && call.at < KNOWN[i] ? "wait" : ""}><dt>{a}</dt><dd>{b}</dd></div>)}</dl><p className={`bub ${live ? "wait" : ""}`}>{business}: thanks for calling. We have your request and will confirm it shortly.</p><Link className="btn teal" href={href}>Turn on {who.slice(0, 14)}</Link></div></div>
    </div></section>;
}

function Wave({ call, sound, seed }: { call: Script; sound: Sound; seed: number }) {
  const cv = useRef<HTMLCanvasElement>(null), draw = useRef<() => void>(() => undefined);
  useEffect(() => {
    draw.current = () => {
      const el = cv.current, w = el?.clientWidth ?? 0, h = el?.clientHeight ?? 0, g = el && fit(el, w, h);
      if (!g) return;
      const [loud, pitch] = VOICES[sound], at = w * call.p, live = call.touched && call.t < call.secs, k = w < 761 ? 1.5 : 1, time = calm() ? 0 : seed + call.t;
      for (const [lag, sc, lw, al] of [[17, 0.72, w < 761 ? 1.4 : 2, 0.3], [0, 1, w < 761 ? 3 : 4, 1]]) {
        g.lineWidth = lw; g.globalAlpha = al; let col = "";
        for (let x = 0; x <= w; x += 2) {
          const p = x / w, s = call.segs.find((q) => p >= q.a && p <= q.b), r = call.segs.find((q) => p <= q.b + 0.006)?.who !== "k", wait = live && x > at;
          const a = s ? h * 0.44 * Math.min(1, r ? loud : 0.8) * ends((p - s.a) / (s.b - s.a)) * syll(x * 1.9 + seed * 311) * (wait ? 0.16 : 1) : 0, y = h / 2 + a * sc * osc(x - lag, time, (r ? pitch : 0.185) * k), c = r ? (wait ? "#7fb3a8" : TEAL) : wait ? "#f3a797" : CORAL;
          if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
      if (call.touched) { g.fillStyle = INK; g.beginPath(); g.arc(Math.max(14, Math.min(w - 14, at)), h / 2, w < 761 ? 10 : 13, 0, 7); g.fill(); }
    };
    draw.current();
  });
  useEffect(() => { const o = new ResizeObserver(() => draw.current()); o.observe(cv.current!); return () => o.disconnect(); }, []);
  return <div className="lane3" {...sliderProps({ ...call, toggle: call.playing ? call.pause : call.play, label: "Place in the example call", inset: 0 })}><canvas ref={cv} aria-hidden="true" /></div>;
}

// ----- what it knows ------------------------------------------------------------------

interface Fact { was: string; now: string; about: RegExp; on: boolean }
const FACTS: Fact[] = [
  ["Open Monday to Friday, 8 AM to 5 PM.", /open|hour|saturday|sunday|weekend|close|today|tomorrow/], ["We work in Dayton, Kettering and Oakwood.", /where|area|kettering|dayton|oakwood|come to|far/], ["A visit is $89, taken off the bill if we do the work.", /cost|price|much|charge|fee|quote|\$/],
  ["We replace sump pumps, water heaters and disposals.", /sump|pump|heater|disposal|replace|fix|repair/], ["We are licensed and insured in Ohio.", /licen|insur/],
].map(([was, about]) => ({ was: was as string, now: was as string, about: about as RegExp, on: true }));
const ASKS = ["What does a visit cost?", "Are you open Saturday?", "Do you come to Kettering?", "Do you fix sump pumps?", "Do you run gas lines?"];
const SMALL = new Set("about and any are can come could did does for from have how into its our out some that the them then there they this was what when where which who will with work would you your".split(" "));
const stems = (s: string) => (s.toLowerCase().match(/[a-z0-9$]{3,}/g) ?? []).filter((x) => !SMALL.has(x)).map((x) => x.replace(/(ing|ed|es|s)$/, ""));

/** The note a question is about: the one that shares its words, or, while a note still says roughly what it did, its subject. */
function noteFor(q: string, facts: Fact[]): number {
  const asked = stems(q), s = q.toLowerCase(); let best = -1, top = 0;
  facts.forEach((f, i) => {
    const has = new Set(stems(f.now)), was = stems(f.was), same = was.filter((x) => has.has(x)).length >= was.length / 2;
    const score = asked.filter((x) => has.has(x)).length + (same && f.about.test(s) ? 1.5 : 0);
    if (score > top) { top = score; best = i; }
  });
  return best;
}
function reply(q: string, facts: Fact[]): { note: number; words: string } {
  const i = noteFor(q, facts), f = facts[i], s = q.toLowerCase();
  if (!f?.on) return { note: -1, words: "I don’t have that written down. Can I take a message so someone can tell you?" };
  const lead = i === 0 && /saturday|sunday|weekend/.test(s) && /monday to friday/i.test(f.now) ? "We’re closed on weekends. " : i === 1 && ["kettering", "dayton", "oakwood"].some((x) => s.includes(x) && f.now.toLowerCase().includes(x)) ? "Yes. " : "";
  return { note: i, words: lead + f.now };
}

function Knows() {
  const [facts, setFacts] = useState(FACTS), [q, setQ] = useState(ASKS[0]), [typed, setTyped] = useState(""), [n, setN] = useState(0), { toast } = useSay(), box = useRef<HTMLInputElement>(null);
  const a = useMemo(() => reply(q, facts), [q, facts]), change = (i: number, by: Partial<Fact>) => setFacts((all) => all.map((f, j) => (j === i ? { ...f, ...by } : f)));
  useEffect(() => { if (calm()) { setN(a.words.length); return; } setN(0); const t = setInterval(() => setN((x) => { if (x >= a.words.length) clearInterval(t); return x + 2; }), 26); return () => clearInterval(t); }, [a.words]);
  const ask = (e: FormEvent) => { e.preventDefault(); const v = typed.trim(); if (!v) { box.current?.focus(); return toast("Type a question first."); } setQ(v); setTyped(""); };
  return <section className="sec know" id="knows"><div className="in">
    <div><h2>It only says what you wrote down.</h2><p className="lead">Give it your hours, services, prices and answers to common questions. If something is not there, it says so and takes a message.</p>
      <ul className="facts">{facts.map((f, i) => <li key={f.was} data-off={f.on ? undefined : ""} data-hit={a.note === i ? "" : undefined}><Words className="edit" label={`Note ${i + 1}`} max={120} value={f.now} set={(v) => { if (v) change(i, { now: v }); }} onEmpty={() => change(i, { now: f.was })} /><button type="button" className="btn small" aria-label={`${f.on ? "Take out" : "Put back"}: ${f.now}`} onClick={() => change(i, { on: !f.on })}>{f.on ? "Take out" : "Put back"}</button></li>)}</ul><p className="note">Example notes. Click a line to change it, or take one out and ask again.</p></div>
    <div className="askr"><p className="q">Caller: “{q}”</p><p className="a" aria-hidden="true" data-component="typing-animation">{a.words.slice(0, n)}</p><p className="hear" role="status">{a.words}</p><p className="src">{a.note > -1 ? "From the marked line in the notes." : "Not in the notes, so no guess. You get the message."}</p>
      <div className="qs" role="group" aria-label="Questions callers ask">{ASKS.map((x) => <button key={x} type="button" aria-pressed={x === q} onClick={() => setQ(x)}>{x}</button>)}</div>
      <form onSubmit={ask}><input ref={box} aria-label="Ask your own question" placeholder="Ask something else" autoComplete="off" maxLength={120} value={typed} onChange={(e) => setTyped(e.target.value)} /><button className="btn fill small">Ask</button></form></div>
  </div></section>;
}

// ----- after the call -----------------------------------------------------------------

const DANA: Line[] = [["r", "Harbor Plumbing, this is Riley. How can I help?"], ["k", "Hi, my water heater is leaking all over the garage."], ["r", "I’m sorry, let’s get someone out. Is the water shut off?"], ["k", "Yes, just now."], ["r", "I can ask for 8 AM tomorrow. Does that work?"], ["k", "Yes please."]];
interface Asked { words: string; done: boolean }
function After() {
  const [now, setNow] = useState<Asked>({ words: "Asked for 8 AM tomorrow.", done: false }), [other, setOther] = useState(false), [when, setWhen] = useState("Thursday at 1 PM"), [bad, setBad] = useState(""), [follow, setFollow] = useState(true), [words, setWords] = useState("Harbor Plumbing: thanks for calling. We have your request and will confirm it shortly."), { toast } = useSay();
  const change = (next: Asked, say: string) => { const was = now; setNow(next); toast(say, () => setNow(was)); };
  const offer = (e: FormEvent) => { e.preventDefault(); const v = when.trim(); if (!v) return setBad("Write the time you want to offer."); setOther(false); change({ words: `You offered ${v}.`, done: false }, "Added to this example. No real text is sent."); };
  return <section className="sec aft" id="after"><div className="in"><p className="meta num">An example summary from Riley. Dana Whitfield, 6:42 PM, 1 min 48 s.</p>
    <h2>Water heater leaking, water is off. <em aria-live="polite">{now.words}</em></h2>
    <div className="acts"><button type="button" className="btn teal" onClick={() => (now.done ? toast("Already confirmed with Dana.") : change({ words: "You confirmed 8 AM tomorrow.", done: true }, "Confirmed in this example. No real text is sent."))}>{now.done ? "Confirmed" : "Confirm 8 AM"}</button><button type="button" className="btn line" onClick={() => { setBad(""); setOther(true); }}>Suggest another time</button></div>
    <div className="g"><Player lines={DANA} secs={108} speed={4} name="Dana" />
      <div><Switch label="Text the caller afterwards" help="One message, sent once the call ends." on={follow} set={setFollow} />
        {follow && <label className="f">Your message<textarea maxLength={300} value={words} onChange={(e) => setWords(e.target.value)} /></label>}<p className="note" style={{ marginTop: 8 }}>Texts start once the carriers approve your business registration.</p>
        <div className="saved"><Li a="Saved to contacts" b="Dana Whitfield" c="(937) 555-0163. Water heater leaking in the garage." /><Li a="Audio recording" b="Off" c="Turn it on in settings and callers are told first." /></div></div></div>
  </div>{other && <Sheet title="Suggest another time" onClose={() => setOther(false)}><form noValidate onSubmit={offer}><label className="f">Time to offer Dana<input autoComplete="off" autoFocus maxLength={60} value={when} aria-invalid={Boolean(bad)} aria-describedby="whenE" onChange={(e) => { setWhen(e.target.value); setBad(""); }} /></label><span className="err" id="whenE" role="alert">{bad}</span><div className="acts"><Go>Offer this time in the example</Go></div></form></Sheet>}</section>;
}

// ----- minutes ---------------------------------------------------------------------------

function Minutes({ plan, rate }: { plan: Plan; rate: number }) {
  const included = plan.limits.aiMinutes, [mins, setMins] = useState(Math.round(included * 1.2)), [go, setGo] = useState(true), over = Math.max(0, mins - included), each = usd(rate);
  return <section className="sec mins"><div className="in"><div><h2>{included.toLocaleString("en-US")} minutes a month. Then you choose.</h2></div>
    <div><p className="bill num"><span>{price(plan.price_cents + (go ? over * rate : 0))}</span><small>a month</small></p>
      <p className="say2" role="status">{!over ? `${(included - mins).toLocaleString("en-US")} minutes to spare. You pay the plan price and nothing more.` : go ? `${included.toLocaleString("en-US")} minutes included, and ${over.toLocaleString("en-US")} more at ${each} each. Riley keeps answering.` : `At ${included.toLocaleString("en-US")} minutes Riley stops until your plan renews. Later calls go to voicemail, or to the phone you chose.`}</p>
      <label className="r"><span className="num">{mins.toLocaleString("en-US")} minutes of callers talking to Riley</span><input type="range" min={0} max={included * 2} step={Math.max(1, Math.round(included / 30))} value={mins} onChange={(e) => setMins(Number(e.target.value))} /></label>
      <div className="two2" role="radiogroup" aria-label={`When the ${included} minutes run out`}><label className="opt"><input type="radio" name="ov" checked={!go} onChange={() => setGo(false)} />Stop, and send calls to voicemail</label><label className="opt"><input type="radio" name="ov" checked={go} onChange={() => setGo(true)} />Keep answering at {each} a minute</label></div></div>
  </div></section>;
}
