"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { to } from "@/lib/business-phone/brand";
import { areaCode } from "@/lib/business-phone/phone";
import { pretty, price, usd } from "./format";
import { calm, CORAL, ends, fit, osc, syll, TEAL } from "./line";
import { names, planFacts, type Shop } from "./SiteFacts";
import { placeOf, startIn, startWith, TOLL, useNumbers, type OpenNumber } from "./SiteNumbers";
import { Trouble, useSay, Waiting } from "./ui";
import { Player, Voice, type Line } from "./Voice";
import "./css/lines.css";

const CODES: [string, string][] = [["937", "Dayton"], ["614", "Columbus"], ["513", "Cincinnati"], ["216", "Cleveland"], ["312", "Chicago"], ["212", "New York"], ["404", "Atlanta"], ["713", "Houston"]], FREE = ["800", "888", "877", "866"];

export function Lines({ shop }: { shop: Shop }) {
  const f = planFacts(shop.plans);
  const [toll, setToll] = useState(false), [where, setWhere] = useState("937"), [num, setNum] = useState<OpenNumber | null>(null), [area, setArea] = useState("937"), [rang, setRang] = useState(0), [told, setTold] = useState<"" | "ringing" | "answered">("");
  const { load, hint, waiting, soon } = useNumbers(where, toll, shop.canSearch), list = load.data?.numbers ?? [], input = useRef<HTMLInputElement>(null);
  useEffect(() => { const a = areaCode(where.trim()); if (a && TOLL.test(a) === toll) setArea(a); }, [where, toll]);
  // The number on the page is always one that is open right now.
  useEffect(() => { if (load.data?.numbers.length) { setNum(load.data.numbers[0]); setRang((n) => n + 1); setTold(""); } }, [load.data]);
  useEffect(() => { if (told !== "ringing") return; const t = setTimeout(() => setTold("answered"), calm() ? 0 : 2600); return () => clearTimeout(t); }, [told, rang]);
  const kind = (t: boolean) => { setToll(t); setWhere(t ? "800" : "937"); setTold(""); }, take = (v: string) => { setWhere(v); setTold(""); if (soon) setRang((n) => n + 1); };
  // Before search is connected the digits are a picture, said to be one, and cannot be bought.
  const digits = num && !soon ? num.e164.slice(2) : `${area}${soon ? "5550142" : "·······"}`, href = num && !soon ? startWith(num) : startIn(area, toll);
  const city = soon && Boolean(where.trim()) && !/^\d+$/.test(where.trim()), none = !waiting && !hint && load.data && !list.length;
  const place = num && !soon ? placeOf(num) : "";
  const action = num && !soon ? "Get this number" : `Get started with ${area}`;
  return <div className="pg-lines">
    <section className="pickn" id="number">
      <div className="in top2"><h1>Business phone lines start with a number.</h1><p className="lead">Choose a local or toll-free number, then call, text and take voicemail on it from the phone you already carry.</p></div>
      <Giant digits={digits} rang={rang} said={num && !soon ? `${pretty(num.e164)}, ${place}` : `Area code ${area}`} />
      <div className="in how">
        <div><div className="kind" role="radiogroup" aria-label="Kind of number">{([[false, "Local"], [true, "Toll-free"]] as [boolean, string][]).map(([v, n]) => <label key={n} className="opt"><input type="radio" name="kind" checked={toll === v} onChange={() => kind(v)} />{n}</label>)}</div>
          <label className="where"><span>{toll ? "Toll-free start" : soon ? "Area code" : "Area code or city"}</span><input ref={input} autoComplete="off" value={where} maxLength={24} onChange={(e) => take(e.target.value)} /></label>
          <div className="codes" role="group" aria-label="Quick choices">{(toll ? FREE.map((c) => [c, ""]) : CODES).map(([c, n]) => <button key={c} type="button" aria-pressed={where.trim() === c} onClick={() => take(c)}>{n ? `${n} ${c}` : c}</button>)}</div>
          <p className="none2" role="status" hidden={!(city || hint || none)}>{city ? "Type the three digits of the area code for now." : hint || (none ? <>No open numbers for {where.trim() || "that"} right now. {num && <button type="button" onClick={() => take(toll ? "800" : num.e164.slice(2, 5))}>Go back to {toll ? "800" : num.e164.slice(2, 5)}</button>}</> : null)}</p></div>
        {soon ? <div><h2>Number search opens soon</h2><p className="soon">The number above is an example, not one you can buy. Pick your area code now and we keep it for you when you get started.</p></div>
          : <div><h2 id="lastT">{list[0] && !waiting ? `${placeOf(list[0])}. Choose your number.` : "Open numbers"}</h2>
            {load.error && !waiting ? <Trouble error={load.error} retry={() => void load.reload()} /> : waiting ? <Waiting rows={1} /> : <div className="last num" role="group" aria-labelledby="lastT">{list.slice(0, 9).map((n) => <button key={n.e164} type="button" aria-pressed={n.e164 === num?.e164} aria-label={pretty(n.e164)} onClick={() => { setNum(n); setTold(""); setRang((x) => x + 1); }}>{pretty(n.e164).slice(6)}</button>)}</div>}
            {list.length > 0 && <p className="note">These numbers are open right now. One is yours once you have paid for it.</p>}</div>}
        <div className="buy"><p>{num && !soon ? <>{place}.<br />{num.type === "toll_free" ? "The call is free for whoever dials it." : "A local number people nearby recognize."}</> : toll ? <>Toll-free.<br />The call is free for whoever dials it.</> : <>Area code {area}.<br />A local number people nearby recognize.</>}</p>
          <Link className="btn fill" href={href}>{action}</Link><button type="button" className="btn line" onClick={() => { setTold("ringing"); setRang((n) => n + 1); }}>Ring it</button>
          <p className="note" role="status">{told === "ringing" ? "Ringing. The caller hears a normal ring." : told ? "Answered on your phone. This is a picture of a call, with no sound." : num && !soon && !num.sms ? "This number takes calls only, no texts." : f.cheapest ? `${f.cheapest.name} is ${price(f.cheapest.price_cents)} a month, by card, with no contract.` : ""}</p></div>
      </div>
    </section>

    <Answering facts={f} />
    <Calling />
    <Texting where={names(f.textBack)} />

    <section className="shot"><img src="/business-phone/vet.jpg" alt="A vet with both hands on a golden dog on the exam table" width={1280} height={720} loading="lazy" style={{ objectPosition: "50% 40%" }} /><div className="ov"><h2>The front desk is wherever you are.</h2><p className="lead">Your business number rings the phone you already carry. Miss it, and the caller can leave a voicemail.{f.textBack.length > 0 && ` On ${names(f.textBack)} they get a text back too.`}</p></div></section>
    <History note={`${f.numbers ? `${f.numbers} Each one after that` : "Each number after the first"} is ${price(shop.extraNumberCents)} a month.`} />

    <section className="endcta fin"><div className="in"><h2>{num && !soon ? "Your number, so far" : "Your area code, so far"}</h2><p className="big num">{num && !soon ? pretty(num.e164) : `(${area})`}</p>
      <div className="cta"><Link className="btn fill" href={href}>{action}</Link><a className="btn line" href="#number" onClick={() => setTimeout(() => input.current?.focus({ preventScroll: true }))}>Choose another</a></div>
      <ul className="costs">{f.cheapest && <li><b>From {price(f.cheapest.price_cents)} a month</b>{f.cheapest.limits.numbers} {f.cheapest.limits.numbers === 1 ? "number" : "numbers"}, {f.cheapest.limits.callMinutes.toLocaleString("en-US")} call minutes and {f.cheapest.limits.texts.toLocaleString("en-US")} texts.</li>}
        {shop.overage.call === shop.overage.text ? <li><b>Go over and it is {usd(shop.overage.call)}</b>For each extra call minute or text.</li> : <li><b>Go over and pay for what you use</b>{usd(shop.overage.call)} for each extra call minute, {usd(shop.overage.text)} for each extra text.</li>}
        <li><b>Cancel when you like</b>Your line works until the end of the month you paid for.</li></ul>
    </div></section>
  </div>;
}

/** The number itself: digits roll, and the line runs in from the left, through its gaps and out to the right. */
function Giant({ digits, rang, said }: { digits: string; rang: number; said: string }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), ring = useRef<() => void>(() => undefined);
  useEffect(() => {
    const el = box.current!, can = cv.current!, still = calm();
    let raf = 0, from = -1e9, time = 0, last = 0;
    const kick = () => { raf ||= requestAnimationFrame(paint); };
    function gaps(W: number): [number, number, number, "in" | "out" | "quiet" | "dash"][] {
      const o = el.getBoundingClientRect(), r = (s: string) => { const q = el.querySelector(s)!.getBoundingClientRect(); return [q.left - o.left, q.right - o.left, q.top - o.top + q.height * 0.52]; };
      const a = r(".g1"), b = r(".g2"), h = r(".hy"), pad = W < 761 ? 8 : 16;
      return b[2] - a[2] > 20 ? [[0, a[0] - pad, a[2], "quiet"], [a[1] + pad, W, a[2], "in"], [h[0] + 4, h[1] - 4, h[2], "dash"], [b[1] + pad, W, b[2], "out"]] : [[0, a[0] - pad, a[2], "in"], [a[1] + 4, b[0] - 4, a[2], "quiet"], [h[0] + 6, h[1] - 6, h[2], "dash"], [b[1] + pad, W, b[2], "out"]];
    }
    function paint(now: number) {
      raf = 0;
      const W = el.clientWidth, H = el.clientHeight, g = fit(can, W, H, 2);
      if (!g) return;
      const s = (now - from) / 1e3, on = !still && s < 4.4, answered = still || s > 2.6;
      time += last ? Math.min(0.05, (now - last) / 1e3) : 0; last = on ? now : 0;
      const beat = !on ? 0.72 : s < 2.6 ? (s % 1.3 < 0.8 ? 1 : 0.16) : 1, all = gaps(W);
      for (const [lag, sc, lw, al] of [[15, 0.7, 2, 0.3], [0, 1, W < 761 ? 3.5 : 5, 1]]) for (const [x0, x1, y, k] of all) {
        if (x1 - x0 < 6) continue;
        const teal = k === "out" && answered, amp = k === "quiet" ? 0 : Math.min(k === "dash" ? H * 0.2 : H * 0.27, (x1 - x0) * 0.42) * beat, q = teal ? 0.13 : W < 761 ? 0.34 : 0.24;
        g.globalAlpha = al; g.lineWidth = lw; g.strokeStyle = teal ? TEAL : CORAL; g.beginPath();
        for (let x = x0; x <= x1; x += 1.5) { const w = amp * ends((x - x0) / (x1 - x0)) * (k === "dash" ? 1 : syll(x * 1.9 + 40)); g.lineTo(x, y + w * sc * osc(x - lag, time * 2.4, q)); }
        g.stroke();
      }
      g.globalAlpha = 1;
      if (on && !document.hidden) kick();
    }
    ring.current = () => { from = performance.now(); last = 0; kick(); };
    const size = new ResizeObserver(kick); size.observe(el); void document.fonts?.ready.then(kick);
    return () => { cancelAnimationFrame(raf); raf = -1; size.disconnect(); };
  }, []);
  useEffect(() => { if (rang) ring.current(); }, [rang]);
  const cell = (i: number) => <span key={i} className="d" style={{ "--n": i } as CSSProperties}><i style={{ transform: `translateY(-${"0123456789".includes(digits[i]) ? digits[i] : 10}em)` }}>{[..."0123456789·"].map((n) => <b key={n}>{n}</b>)}</i></span>;
  return <div className="giant" data-standout="number-on-the-line" ref={box}><canvas ref={cv} aria-hidden="true" /><p className="sr" aria-live="polite">{said}</p>
    <div className="bn" data-component="number-flow" aria-hidden="true"><span className="g1">({[0, 1, 2].map(cell)})</span><span className="g2">{[3, 4, 5].map(cell)}<span className="hy" />{[6, 7, 8, 9].map(cell)}</span></div></div>;
}

type To = "phone" | "riley" | "vm";
const VM = "“You have reached Harbor Plumbing. Please leave a message after the tone.”", RI = "“Harbor Plumbing, this is Riley. How can I help?”";
const Row = ({ a, children }: { a: string; children: ReactNode }) => <li><b>{a}</b><span>{children}</span></li>;
const After = ({ k }: { k: To }) => (k === "riley" ? <><Row a="Hears">{RI}</Row><Row a="You get">The conversation, a summary and any time they asked for.</Row></> : <><Row a="Hears">{VM}</Row><Row a="You get">The message, ready to play, with buttons to call or text back.</Row></>);
const Rings = () => <><Row a="Hears">A normal ring for about 25 seconds.</Row><Row a="You see">Who is calling and which number they dialed.</Row></>;

function Answering({ facts: f }: { facts: ReturnType<typeof planFacts> }) {
  const [day, setDay] = useState<To>("phone"), [no, setNo] = useState<To>("vm"), [night, setNight] = useState<To>("riley");
  const ai = day === "riley" || night === "riley" || (day === "phone" && no === "riley"), split = day !== night, need = ai ? f.ai : split ? f.hours : f.cheapest;
  const pick = (set: (v: To) => void) => (e: { target: { value: string } }) => set(e.target.value as To);
  return <><section className="sky" id="answering" aria-label="Who answers">
    <div className="day"><p className="hrs num">Open, 8 AM to 5 PM</p>
      <h2><label htmlFor="dayTo">A call rings</label><select id="dayTo" value={day} onChange={pick(setDay)}><option value="phone">your phone</option><option value="riley">Riley</option><option value="vm">voicemail</option></select>
        <span className="thn" hidden={day !== "phone"}><label htmlFor="dayNo">If nobody picks up, it goes to</label><select id="dayNo" value={no} onChange={pick(setNo)}><option value="vm">voicemail</option><option value="riley">Riley</option></select></span></h2>
      <ol aria-live="polite">{day === "phone" ? <><Rings /><Row a="Or else">{no === "riley" ? "Riley answers with your greeting." : "They can leave a voicemail."}</Row></> : <After k={day} />}</ol></div>
    <div className="night"><p className="hrs num">Closed, 5 PM to 8 AM</p>
      <h2><label htmlFor="nightTo">A call goes to</label><select id="nightTo" value={night} onChange={pick(setNight)}><option value="vm">voicemail</option><option value="riley">Riley</option><option value="phone">your phone</option></select><span className="thn">{{ vm: "They leave a message and you play it in the morning.", riley: "Someone calls at 9 PM and still gets an answer.", phone: "You take the late ones yourself." }[night]}</span></h2>
      <ol aria-live="polite">{night === "phone" ? <Rings /> : <After k={night} />}</ol></div>
  </section>
  <div className="in need"><p role="status">{need ? <>Set up this way, you need <b>{need.name}, {price(need.price_cents)} a month</b>. {ai ? "Riley comes with that plan." : split ? "It includes business hours." : "The same rule runs day and night."}</> : "See which plan fits this setup."}</p><Link className="btn line small" href={to("pricing")}>Compare plans</Link></div></>;
}

const STAGES = [
  { a: "on", what: "Calling Marcus Bell", aSays: "You picked up", b: "ring", bSays: "Ringing", say: "An example. No real call is placed." },
  { a: "ring", what: "Calling Marcus Bell", aSays: "Ringing", b: "", bSays: "Waiting", say: "1. Your phone rings." },
  { a: "on", what: "Calling Marcus Bell", aSays: "You picked up", b: "ring", bSays: "Ringing", say: "2. You pick up, and we ring Marcus." },
  { a: "on", what: "Marcus Bell", aSays: "Connected", b: "on", bSays: "Connected", say: "3. Marcus answers a call from your business number." },
];
function Calling() {
  const [at, setAt] = useState(0), s = STAGES[at];
  useEffect(() => { if (at !== 1 && at !== 2) return; const t = setTimeout(() => setAt(at + 1), at === 1 ? 1700 : 1900); return () => clearTimeout(t); }, [at]);
  return <section className="sec out2" id="calling"><div className="in">
    <div><h2>You call from your phone. They see your business.</h2><p className="lead">Press Call and we ring your own phone first. Pick up, and we connect the customer.</p><button type="button" className="btn fill" disabled={at === 1 || at === 2} onClick={() => setAt(1)}>{!at ? "Call Marcus Bell" : at === 3 ? "Call again" : "Calling Marcus"}</button><p className="steps" role="status">{s.say}</p></div>
    <div className={`ph ${s.a}`}><div><small>Your phone</small><strong className="num">(937) 555-0142</strong><small>{s.what}</small><Voice segs="r:.06-.94" /><span className="state">{s.aSays}</span></div></div>
    <div className={`ph ${s.b}`}><div><small>Marcus’s phone</small><strong className="num">(937) 555-0142</strong><small>Not your own number</small><Voice segs={s.b === "on" ? "r:.06-.42 k:.5-.94" : "x:.08-.42 x:.56-.9"} /><span className="state">{s.bSays}</span></div></div>
  </div></section>;
}

function Texting({ where }: { where: string }) {
  const [on, setOn] = useState(true), [mine, setMine] = useState<{ id: number; words: string }[]>([]), [words, setWords] = useState(""), { toast } = useSay(), box = useRef<HTMLInputElement>(null), n = useRef(0);
  const send = (e: FormEvent) => {
    e.preventDefault(); const v = words.trim();
    if (!v) { box.current?.focus(); return toast("Write a message first."); }
    const id = ++n.current; setMine((m) => [...m, { id, words: v }]); setWords("");
    toast("Added to this example. No real text is sent.", () => setMine((m) => m.filter((x) => x.id !== id)));
  };
  return <section className="sec talk" id="texting"><div className="in"><h2>It texts, too.</h2>
    <div className="thread" aria-live="polite"><p className="when2 num">An example. Missed call, 4:15 PM</p>
      {on && <p className="bub me">Sorry we missed you. This is Harbor Plumbing. What can we help with?</p>}<p className="bub them">Kitchen drain is backed up. Any time tomorrow?</p>{mine.map((m) => <p key={m.id} className="bub me" data-new="">{m.words}</p>)}</div>
    <form className="send thread" style={{ display: "flex" }} onSubmit={send}><input ref={box} aria-label="Your reply" placeholder="Write a reply" autoComplete="off" maxLength={300} value={words} onChange={(e) => setWords(e.target.value)} /><button className="btn teal small">Send text</button></form>
    <div className="under"><label className="sw"><span>Text back when you miss a call<small>One message you write, sent by itself.{where && ` On ${where}.`}</small></span><input type="checkbox" role="switch" checked={on} onChange={(e) => setOn(e.target.checked)} /></label>
      <p>Carriers only deliver business texts from registered businesses. We ask for your business details during setup, and texting starts once the carriers approve them.</p></div>
  </div></section>;
}

const LINES = [["(937) 555-0142", "Main line"], ["(937) 555-0118", "New jobs"], ["(800) 555-0199", "Toll-free"]];
const CALLS: [string, number, string, string, ("miss" | "vm")?][] = [["Dana Whitfield", 0, "6:42 PM", "Riley answered. Asked for 8 AM tomorrow."], ["(937) 555-0177", 0, "4:15 PM", "Missed. Text sent back.", "miss"], ["Marcus Bell", 1, "2:05 PM", "You called, 3 min 12 s."], ["(937) 555-0171", 0, "12:10 PM", "Left a voicemail, 14 s.", "vm"], ["Owen Hart", 1, "11:48 AM", "Riley took a message about a sump pump."], ["Lena Ortiz", 2, "Yesterday", "Riley answered. Asked for Friday at 10 AM."], ["(937) 555-0190", 2, "Yesterday", "Missed. Text sent back.", "miss"]];
const MESSAGE: Line[] = [["k", "Hi, I’m calling about the quote for the kitchen sink. Call me back when you can."]];
function History({ note }: { note: string }) {
  const [one, setOne] = useState(-1), [open, setOpen] = useState(false), toggle = useCallback((i: number) => setOne((was) => (was === i ? -1 : i)), []);
  return <section className="sec hist" id="history"><div className="in"><h2>Several numbers. One call history.</h2>
    <div className="names num" role="group" aria-label="Show calls for one number">{LINES.map(([n, l], i) => <button key={n} type="button" aria-pressed={one === i} onClick={() => toggle(i)}><b>{n}</b><span>{l}</span></button>)}</div>
    <table className="tbl fold"><thead><tr><th>Who</th><th>What happened</th><th>Called</th><th>When</th><th><span className="sr">Action</span></th></tr></thead><tbody aria-live="polite">{CALLS.filter((c) => one < 0 || c[1] === one).map(([who, l, at, what, k]) => [
      <tr key={who}><td><b style={{ fontWeight: 600 }}>{who}</b></td><td data-l="What">{k === "miss" ? <span className="c">{what}</span> : what}</td><td data-l="Called">{LINES[l][1]}</td><td data-l="When" className="num">{at}</td><td className="r">{k === "vm" && <button type="button" className="btn line small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : "Open voicemail"}</button>}</td></tr>,
      k === "vm" && open && <tr key="vm"><td colSpan={5} className="vm"><Player lines={MESSAGE} secs={14} speed={1} quiet /><p className="note">A picture of a voicemail, with no sound. Yours play out loud in your dashboard.</p></td></tr>,
    ])}</tbody></table>
    <p className="note">Example calls from one shop. {note}</p>
  </div></section>;
}
