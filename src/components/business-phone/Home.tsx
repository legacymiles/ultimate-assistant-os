"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { to } from "@/lib/business-phone/brand";
import { price } from "./format";
import { Icon } from "./icons";
import { names, planFacts, startPlan, type Shop } from "./SiteFacts";
import { CallLine, type DemoNow, type LineHandle } from "./SiteLine";
import { NumberSearch } from "./SiteNumbers";
import { Li } from "./ui";
import { ScriptLines, sliderProps, useScript, type Line } from "./Voice";
import "./css/home.css";

const TRADES: { n: string; lines: Line[]; out: [string, string] }[] = [
  { n: "Plumber", lines: [["r", "Harbor Plumbing, this is Riley. How can I help?"], ["k", "Hi, my water heater is leaking all over the garage."], ["r", "I’m sorry, let’s get someone out. Is the water shut off?"], ["k", "Yes, just now."], ["r", "I can ask for 8 AM tomorrow. Does that work?"], ["k", "Yes please."]], out: ["Water heater leaking, water is off.", "8 AM tomorrow, at her home"] },
  { n: "Salon", lines: [["r", "Thanks for calling the salon, this is Riley. How can I help?"], ["k", "Hi, can I get a trim before the weekend?"], ["r", "Sure. Would you like a certain stylist?"], ["k", "Jamie, if she’s free."], ["r", "I can ask for Thursday at 4. Does that suit you?"], ["k", "Perfect, thank you."]], out: ["Wants a trim, with Jamie if she is free.", "Thursday at 4 PM"] },
  { n: "Dental office", lines: [["r", "Good morning, this is Riley at the front desk. How can I help?"], ["k", "I have a sore tooth and I can’t chew on it."], ["r", "I’m sorry to hear that. Any swelling or fever?"], ["k", "No, it just hurts."], ["r", "I can ask for 2:30 today. Can you make it?"], ["k", "I’ll be there."]], out: ["Sore tooth, no swelling or fever.", "Today at 2:30 PM"] },
];
const SECS = 19, narrow = () => innerWidth < 761;
/** One choice from a list with the arrow keys, the way radio buttons and tabs work. */
const arrows = (n: number, now: number, pick: (i: number) => void) => (e: KeyboardEvent<HTMLElement>) => {
  const by = ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
  if (!by) return;
  e.preventDefault(); const i = (now + by + n) % n; pick(i); e.currentTarget.querySelectorAll<HTMLElement>("[role=radio],[role=tab]")[i]?.focus();
};

export function Home({ shop }: { shop: Shop }) {
  const f = planFacts(shop.plans), [area, setArea] = useState(""), [search, setSearch] = useState({ n: 0, area: "" }), [feat, setFeat] = useState(0), [inset, setInset] = useState(68), [ask, setAsk] = useState({ n: 0, trade: 0 });
  const demo = useRef<DemoNow>({ p: 0, touched: false, playing: false, seed: 0, segs: [] }), line = useRef<LineHandle | null>(null), numbers = useRef<HTMLElement>(null);
  const find = (e: FormEvent) => { e.preventDefault(); setSearch({ n: search.n + 1, area }); };
  useEffect(() => { if (!search.n) return; numbers.current?.scrollIntoView(); numbers.current?.querySelector<HTMLInputElement>("input[name=area]")?.focus({ preventScroll: true }); }, [search]);
  const seeText = () => { setFeat(3); (narrow() ? document.getElementById("f3") : document.querySelector(".pg-home .feat"))?.scrollIntoView(); };
  const use = (trade: number) => <button type="button" className="btn line small" onClick={() => setAsk({ n: ask.n + 1, trade })}>Play this call</button>;
  const count = ["No plans", "One plan", "Two plans", "Three plans", "Four plans", "Five plans"][shop.plans.length] ?? `${shop.plans.length} plans`;
  return <div className="pg-home">
    <CallLine demo={demo} handle={line} onInset={setInset} />
    <section className="hero">
      <div className="in"><h1>A business number that answers when you can’t.</h1>
        <div className="hero-row"><p className="lead">Local and toll-free numbers with calling, texting and voicemail. When your hands are busy, Riley, your AI receptionist, answers and takes down the job.</p>
          <div className="hero-cta"><form className="find" onSubmit={find}><label>Area code<input inputMode="numeric" maxLength={3} placeholder="937" autoComplete="off" className="num" value={area} onChange={(e) => setArea(e.target.value.replace(/\D/g, ""))} /></label><button className="btn fill">Get a business number</button></form>
            <a className="btn line" href="#receptionist">Try the AI receptionist</a></div></div></div>
      <div className="lane" data-lane="hero" data-standout="voice-line">
        <p className="say a"><small>Example call, 6:42 PM</small>Dana Whitfield is calling</p>
        <p className="say b t"><small>Riley answers</small>“Harbor Plumbing, this is Riley. How can I help?”</p>
        <p className="say d c"><small>Dana</small>“Hi, my water heater is leaking all over the garage.”</p></div>
    </section>

    <section className="numbers" id="numbers" ref={numbers}><div className="in"><NumberSearch key={search.n} canSearch={shop.canSearch} start={search.area} head={<h2><span className="c">It rings.</span> Choose the number they call.</h2>} /></div></section>

    <section className="features" id="features">
      <div className="in"><h2><span className="t">It’s answered.</span> By you, your crew or Riley.</h2></div>
      <div className="lane mid" data-lane="feat" />
      <div className="in"><Features at={feat} pick={setFeat} /><p className="note">Shown with one example shop, Harbor Plumbing.</p></div>
    </section>

    <Demo ask={ask} now={demo} line={line} inset={inset} href={startPlan(f.ai)} />

    <section className="uses" id="uses">
      <div className="in uhead"><h2><span className="t">It’s written down.</span> Your hands stay on the job.</h2><img src="/business-phone/plumber.jpg" alt="A plumber working at a kitchen sink with a wrench in both hands while his phone lights up on the counter" width={1280} height={720} loading="lazy" /></div>
      <div className="lane mid" data-lane="uses" />
      <div className="in">
        <div className="use"><h3>Plumber under a sink</h3><p>A leak call comes in after hours. <b>Riley checks the water is off and asks for 8 AM.</b></p>{use(0)}</div>
        <div className="use"><h3>Stylist halfway through a cut</h3><p>Someone wants a trim this week. <b>Riley takes down the stylist, the day and the time.</b></p>{use(1)}</div>
        <div className="use"><h3>Front desk with a patient</h3><p>A second caller has a sore tooth. <b>Riley asks the right questions and notes when they can come.</b></p>{use(2)}</div>
        <div className="use"><h3>Landscaper loading the truck</h3><p>A missed call would be a lost job. <b>The caller gets a text back right away.</b></p><button type="button" className="btn line small" onClick={seeText}>See the text</button></div>
      </div>
    </section>

    <section className="pricing" id="pricing"><div className="in">
      <div className="phead"><h2>{count}. Pay by the month.</h2><p>Start with one number. {f.ai ? "Move up when you want Riley to answer." : "Move up when you need more."}</p></div>
      <div className="plans">{shop.plans.map((p) => <article key={p.id} className={`plan ${p === f.ai ? "ai" : ""}`}><h3>{p.name}</h3><p className="price num">{price(p.price_cents)}<small>a month</small></p><ul>{p.features.map((x) => <li key={x}>{x}</li>)}</ul><Link className={`btn ${p === f.ai ? "" : "line"}`} href={startPlan(p)}>Choose {p.name}</Link></article>)}</div>
    </div></section>

    {shop.reviews.length > 0 && <section className="reviews" id="reviews"><div className="in"><h2>From people who use it.</h2><ul>{shop.reviews.map((r, i) => <li key={i}><blockquote>{r.text}</blockquote><p><b>{r.name}</b>{r.business && <span>{r.business}</span>}</p></li>)}</ul></div></section>}

    <section className="faq" id="faq"><div className="in"><h2>Before you hang up.</h2><div>{([
      ["Is Riley a real person?", "No. Riley is an AI receptionist. Riley answers with your greeting, asks what the caller needs, and writes it down for you."],
      ["Can I pick my own area code?", "Yes. Type the area code you want and choose from the numbers that are open. Toll-free numbers are there too."],
      ["What if Riley can’t help the caller?", "Riley can pass the call to you or take a message. You see the message and the whole conversation in your dashboard."],
      f.ai && f.plain.length > 0 && ["Do I have to use the AI receptionist?", `No. ${names(f.plain)} ${f.plain.length > 1 ? "are" : "is"} phone service without it. You can move up to ${f.ai.name} later.`],
      ["How will I know if I’m close to my limit?", "Your dashboard shows the minutes and texts you have used next to what your plan includes."],
      ["Can I have more than one number?", `Yes. ${f.numbers ? `${f.numbers} Each number after that` : "Each number after the first"} is ${price(shop.extraNumberCents)} a month, and every call and text lands in one inbox.`],
    ].filter(Boolean) as [string, string][]).map(([q, a], i) => <details key={q} name="faq" open={i === 0}><summary>{q}<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M11 2v18M2 11h18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></svg></summary><p>{a}</p></details>)}</div></div></section>

    <section className="close"><div className="in">
      <div className="lane" data-lane="close" />
      <div className="h"><h2><span className="t">It’s texted.</span> You just say yes.</h2><p>That example call takes 1 minute 48 seconds, and nobody has to put down a wrench.</p></div>
      <div className="booked" id="asked"><p className="when num">8 AM</p><p className="day">Asked for tomorrow, at her home</p><h3>Dana Whitfield</h3><p>Water heater leaking, water is off.</p><p className="bub">Harbor Plumbing: we have your request for 8 AM tomorrow and will confirm it.</p></div>
      <div className="cta"><Link className="btn fill" href={to("get-started")}>Get a business number</Link><a className="btn line" href="#receptionist">Try the AI receptionist</a></div>
    </div></section>
  </div>;
}

/** The example call. It lives by itself so that playing it does not redraw the whole page. */
function Demo({ ask, now, line, inset, href }: { ask: { n: number; trade: number }; now: RefObject<DemoNow>; line: RefObject<LineHandle | null>; inset: number; href: string }) {
  const [trade, setTrade] = useState(0), t = TRADES[trade], call = useScript(t.lines, SECS, 1), grid = useRef<HTMLDivElement>(null), lane = useRef<HTMLDivElement>(null);
  useEffect(() => { now.current = { p: call.p, touched: call.touched, playing: call.playing, seed: trade, segs: call.segs }; line.current?.wake(); }, [call.p, call.touched, call.playing, call.segs, trade, now, line]);
  const show = useCallback(() => { (narrow() ? grid.current?.querySelector(".script") : grid.current)?.scrollIntoView(); }, []);
  const { replay } = call, start = useRef(replay);
  useEffect(() => { start.current = replay; });
  // Runs after the script has been swapped, so the new call is the one that plays.
  const [go, setGo] = useState(0);
  useEffect(() => { if (!ask.n) return; setTrade(ask.trade); setGo(ask.n); show(); }, [ask, show]);
  useEffect(() => { if (go) start.current(); }, [go]);
  const run = (f: () => void) => () => { f(); const r = lane.current!.getBoundingClientRect(); if (r.bottom > innerHeight - 70 || r.top < 80) show(); };
  const part = call.t > 0 && call.t < SECS;
  return <section className="demo" id="receptionist">
    <div className="in"><h2><span className="t">It’s understood.</span> Watch Riley take a call.</h2>
      <div className="demo-grid" ref={grid}>
        <div><p id="tl">Your business is a</p><div className="trades" role="radiogroup" aria-labelledby="tl" onKeyDown={arrows(TRADES.length, trade, setTrade)}>{TRADES.map((x, i) => <button key={x.n} type="button" role="radio" aria-checked={i === trade} tabIndex={i === trade ? 0 : -1} onClick={() => setTrade(i)}>{x.n}</button>)}</div>
          <div className="acts"><button type="button" className="btn fill" onClick={call.playing ? call.pause : run(call.play)}><Icon n={call.playing ? "pause" : "play"} />{call.playing ? "Pause" : part ? "Keep playing" : "Play the call"}</button><button type="button" className="btn line" onClick={run(call.replay)}><Icon n="again" />Replay</button></div>
          <p className="note">An example call, played as text. Drag the voice line to move through it.</p></div>
        <ScriptLines call={call} />
      </div></div>
    <div className="lane" data-lane="demo" ref={lane} {...sliderProps({ ...call, toggle: call.playing ? call.pause : call.play, label: "Place in the example call", inset })} />
    <div className="in"><dl className={`out ${call.touched && call.t < SECS ? "wait" : ""}`}><div><dt>What Riley wrote down</dt><dd>{t.out[0]}</dd></div><div><dt>Appointment asked for</dt><dd>{t.out[1]}</dd></div><div><dt>Texted</dt><dd>Text sent to the caller</dd></div></dl>
      <div className="acts" style={{ marginTop: 34 }}><Link className="btn teal" href={href}>Turn on an AI receptionist</Link></div></div>
  </section>;
}

const FEATURES: [string, string][] = [["Business calling", "Call from your business number on any phone."], ["Call forwarding", "Ring your phone first, then Riley."], ["Voicemail", "Play the message from your dashboard."], ["Business texting", "Missed a call? They get a text back."], ["Call history", "Every call, who it was and what they wanted."], ["Several lines", "Keep one for the shop and one for new jobs."]];
function Features({ at, pick }: { at: number; pick: (i: number) => void }) {
  const [heard, setHeard] = useState(false);
  const pane = [
    <><h3 className="num">(937) 555-0163</h3><p className="sub">Dana Whitfield, on the line</p><Li a="Shows as" b="Harbor Plumbing" /><Li a="Calling from" b="(937) 555-0142" /><Li a="How it works" c="We ring your phone, then connect the customer. They see your business number." /></>,
    <><h3>Who answers</h3><p className="sub">The caller hears one normal ring.</p><Li a="1. Your phone" b="rings first" /><Li a="2. Riley" b="answers if you can’t" /><Li a="Or voicemail" b="if you prefer" /></>,
    <><h3>{heard ? "Voicemail" : "New voicemail"}</h3><p className="sub num">(937) 555-0171, 12:10 PM</p><Li a="Message" b="0:14" /><Li a="Called" b="(937) 555-0142" c="Main line" /><div className="tog"><button type="button" aria-pressed={heard} onClick={() => setHeard(!heard)}>{heard ? "Heard" : "Mark as heard"}</button></div></>,
    <><h3>Missed call, 4:15 PM</h3><p className="sub">The text goes out by itself.</p><p className="bub me">Sorry we missed you. This is Harbor Plumbing. What can we help with?</p><p className="bub them">Kitchen drain is backed up. Any time tomorrow?</p><p className="bub me">Yes, we’ll call you in a few minutes.</p></>,
    <><h3>Today</h3><p className="sub">Newest first</p><Li a="Dana Whitfield" b="6:42 PM" c="Water heater leaking. Asked for 8 AM tomorrow." /><Li a="(937) 555-0177" b="4:15 PM" c="Missed. Text sent back." /><Li a="Marcus Bell" b="2:05 PM" c="You called him. 3 min 12 s." /></>,
    <><h3>Three numbers, one inbox</h3><p className="sub">You always see which one they called.</p><Li a="(937) 555-0142" b="Main line" /><Li a="(937) 555-0118" b="New jobs" /><Li a="(800) 555-0199" b="Toll-free" /></>,
  ][at];
  // On a phone the open feature sits right under its own name, by order alone.
  return <div className="feat"><div className="flist" role="tablist" aria-label="Phone features" aria-orientation="vertical" onKeyDown={arrows(FEATURES.length, at, pick)}>{FEATURES.map(([n, d], i) => <button key={n} type="button" role="tab" id={`f${i}`} aria-selected={i === at} aria-controls="stage" tabIndex={i === at ? 0 : -1} style={{ order: i * 2 }} onClick={() => pick(i)}><b>{n}</b><span>{d}</span></button>)}</div>
    <div className="stage" id="stage" role="tabpanel" tabIndex={0} aria-labelledby={`f${at}`} style={{ order: at * 2 + 1 }}><div className="pane" key={at}>{pane}</div></div></div>;
}
