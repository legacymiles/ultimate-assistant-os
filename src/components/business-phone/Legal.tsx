"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BRAND, to } from "@/lib/business-phone/brand";
import { reportCaught } from "@/lib/site-errors/client";
import { burst, calm, CORAL, TEAL } from "./line";
import { Sheet, useSay } from "./ui";
import { useTrace } from "./Voice";
import "./css/legal.css";

/** The company behind the service. Every mention on this page comes from here. */
const COMPANY = "Legacy Miles LLC";
/** The day these words last changed. */
const DRAFT = "December 30, 2026";
const STILL_OPEN = [`The mailing address of ${COMPANY}, and a way to write to us without an account.`, "How long calls, texts and recordings are kept after an account closes.", "Refunds, and which state’s law applies.", "The limits on what we owe if the service fails.", "Whether 911 calling will be offered, and what federal rules require until then.", "A lawyer’s review of all three documents."];
const CONSENT = "I agree to get texts from Harbor Plumbing about my job and appointments. Message and data rates may apply. The number of messages varies. Reply STOP to stop or HELP for help. Agreeing is not required to buy anything.";

interface Part { id: string; n: string; body: ReactNode; big?: string }
interface Doc { id: string; n: string; short: string; s: Part[] }
const support = <Link href={to("dashboard/support")}>Support page</Link>;

const docs = (sample: ReactNode): Doc[] => [
  { id: "privacy", n: "Privacy", short: "We keep what a phone service needs to work: who called, what was said to Riley, texts and voicemail. We do not sell it.", s: [
    { id: "p-us", n: "Who we are", body: <p>{BRAND} is run by {COMPANY}. On this page, “we” and “us” mean that company. Riley is the name an AI receptionist starts with. A business can change it.</p> },
    { id: "p-keep", n: "What we keep", body: <ul className="b"><li><b>About you:</b> your name if you give it, email, business name, opening hours and settings.</li><li><b>Calls:</b> the numbers on each side, the time, the length and who answered.</li><li><b>Riley’s calls:</b> a written copy of the conversation, a short summary, and the details the caller gave, such as a name or the time they want.</li><li><b>Voicemail and recordings:</b> the audio. Voicemail is not written out as text.</li><li><b>Texts:</b> the messages in both directions, and who asked you to stop.</li></ul> },
    { id: "p-card", n: "Your card", body: <p>You type your card on Stripe’s page. Stripe keeps it. We see whether a payment went through, never the full card number.</p> },
    { id: "p-who", n: "Who can see it", body: <><p>You see your own calls and messages when you sign in. Another customer cannot. We can see them when we run or fix the service.</p><p>Some companies do part of the work for us and handle the data they need for it: the phone network that carries calls and texts, the AI service that lets Riley listen and speak, the companies that host our website and database, Stripe for payments, and Google if you sign in with it. We also hand over data when the law requires it.</p></> },
    { id: "p-use", n: "What we use it for", body: <p>To connect your calls and texts, show them to you, bill you, stop abuse, and answer when you ask for help. We do not sell it or use it to advertise to your callers.</p> },
    { id: "p-callers", n: "If you called one of our customers", body: <p>That business decides what happens with your call or text. Ask them if you want a copy or want something deleted. They can ask us for help from their account.</p> },
    { id: "p-rights", n: "See it, fix it, delete it", body: <p>Sign in and ask us from the {support} to see, correct or delete what we hold about you. Some records, such as invoices, have to be kept by law for a time.</p> }] },
  { id: "terms", n: "Terms", short: "You pay by the month, you can stop at any time, and you use the number lawfully. Do not rely on it in an emergency.", s: [
    { id: "t-911", n: "Do not rely on this service for 911", big: "911", body: <p>Emergency calling is not offered. Calls to 911 may not connect, and nobody would be told where you are. Use a mobile phone or a landline for emergencies, and tell everyone who uses your number. Riley cannot call for help either, and is told to tell callers in danger to hang up and call 911.</p> },
    { id: "t-who", n: "Who the agreement is with", body: <p>These terms are between you, the business that signs up, and {COMPANY}, which runs {BRAND}.</p> },
    { id: "t-ai", n: "Riley is an AI", body: <><p>Riley is software that talks. If a caller asks, Riley is set to say it is an AI receptionist. Riley works from what you write in your settings, and can still mishear or get something wrong, so check anything that matters before you act on it.</p><p>When a caller asks for an appointment, Riley writes down the job and the time they want. It is a request until you confirm it with them.</p></> },
    { id: "t-rec", n: "Recording calls", body: <><p>Recording is for calls Riley takes, and it is off until you turn it on. When it is on, Riley’s greeting starts with “This call may be recorded.” Riley’s calls are also kept in writing, whether or not recording is on. Voicemail is a recording the caller chooses to leave.</p><p>Some states require everyone on a call to agree before it is recorded. You are responsible for following the law where you and your callers are.</p></> },
    { id: "t-pay", n: "Paying", body: <><p>Your plan is charged to your card when you order your number, then on the same day each month. Use past what the plan includes is added to your next bill at the prices on the <Link href={to("pricing")}>Pricing page</Link>. When the included AI minutes run out, Riley stops, unless you have chosen to keep going at the extra price. There is no free trial and no contract.</p><p>If a payment fails, the card is tried again. If it keeps failing, your service can stop.</p></> },
    { id: "t-order", n: "When a number cannot be ordered", body: <p>We check that a number is still open before you pay. If the phone company then cannot complete the order, your plan stays on and you can pick another number that the plan includes. If you no longer want the plan, write to us from the {support}.</p> },
    { id: "t-cancel", n: "Cancelling and releasing", body: <><p>Cancel in Billing. Your plan runs to the end of the month you have paid for. After that, calls to your numbers are not answered.</p><p>Releasing a number is permanent. It goes back to the phone company, someone else can get it, and we cannot bring it back. That is why we ask for its last 4 digits first.</p></> },
    { id: "t-use", n: "What you may not do", body: <><ul className="b"><li>Call or text people who have not agreed to hear from you.</li><li>Pretend to be someone else, or hide who is calling.</li><li>Use Riley to collect card numbers, passwords or Social Security numbers.</li><li>Break the law, or harass anyone.</li></ul><p>We can pause an account that does any of these.</p></> },
    { id: "t-down", n: "When something is not working", body: <p>Phone networks, the internet and AI services fail at times, and calls can be missed. Keep another way for customers to reach you if a missed call could put someone at risk.</p> }] },
  { id: "texting", n: "Texting consent policy", short: "Only text people who said yes. When they say stop, it stops.", s: [
    { id: "x-yes", n: "Get a yes first", body: <p>A person agrees when they text you first, tick a box that says they will get texts, or tell you so and you write it down. Buying a list is not consent. Answering a customer’s question is not permission to send offers later.</p> },
    { id: "x-words", n: "Words you can use on your forms", body: <>{sample}<p>Put your own business name in, and leave the box empty so the person ticks it.</p></> },
    { id: "x-stop", n: "STOP, START and HELP", body: <dl className="words"><div><dt className="c">STOP</dt><dd>Texts to that person are blocked right away, both yours and the automatic ones. UNSUBSCRIBE, CANCEL, END and QUIT work the same way.</dd></div><div><dt className="t">START</dt><dd>The person can get your texts again.</dd></div><div><dt>HELP</dt><dd>The person is told which business is texting and the number to call.</dd></div></dl> },
    { id: "x-auto", n: "Automatic texts", body: <p>You can turn on three: a text back after a missed call, a reply when someone texts you, and a follow-up after Riley’s call. Each person gets at most one of each kind every 12 hours. Nobody who replied STOP gets any.</p> },
    { id: "x-reg", n: "Registering with the carriers", body: <p>US phone carriers require a business to register before its texts are delivered. They ask for the legal business name, tax number, and an example of what you send. Until that is approved, texts may not arrive. Calls are not affected.</p> },
    { id: "x-keep", n: "Keep proof", body: <p>Keep a note of when and how each person said yes. If a carrier or a customer asks, you are the one who has to show it.</p> }] }];

export function Legal() {
  const [now, setNow] = useState("privacy"), [sheet, setSheet] = useState<"" | "all" | "open">(""), words = useRef<HTMLQuoteElement>(null), root = useRef<HTMLDivElement>(null), { toast } = useSay();
  const copy = async () => {
    try { await navigator.clipboard.writeText(CONSENT); toast("Copied. Put your own business name in."); }
    catch (e) { reportCaught(e, "business-phone/copy"); getSelection()?.selectAllChildren(words.current!); toast("The words are selected. Copy them from there."); }
  };
  const DOCS = docs(<div className="sample"><q ref={words}>{CONSENT}</q><div className="acts"><button type="button" className="btn teal small" onClick={() => void copy()}>Copy these words</button></div></div>);
  const inDoc = DOCS.find((d) => d.id === now || d.s.some((s) => s.id === now)) ?? DOCS[0], part = inDoc.s.find((s) => s.id === now);

  // The line speaks at the part you are reading. Read so far is teal, the rest is faint.
  const pos = useRef(0.05), want = useRef(0.05), done = useRef(0.06);
  const shape = (at: () => number, r: number) => (u: number) => { const p = at(); return { a: burst(u, p - r, p + r), c: u <= p ? TEAL : Math.abs(u - p) < r ? CORAL : "#15180e40" }; };
  const spine = useTrace({ tall: true, k: 0.24, lw: 3.5, at: shape(() => pos.current, 0.085), over: () => { pos.current = calm() ? want.current : pos.current + (want.current - pos.current) * 0.16; } });
  const wire = useTrace({ lw: 2.5, at: shape(() => done.current, 0.1) });
  const wakeSpine = spine.wake, wakeWire = wire.wake;
  useEffect(() => {
    const el = root.current!, read = el.querySelector<HTMLElement>(".read")!, parts = [...el.querySelectorAll<HTMLElement>(".doc,.s")];
    let raf = 0;
    const track = () => {
      raf = 0;
      const r = read.getBoundingClientRect(), y = Math.min(innerHeight * 0.4, 320), end = r.bottom <= innerHeight - 40;
      done.current = Math.max(0.06, Math.min(0.94, (y - r.top) / r.height)); wakeWire(500);
      setNow((end ? parts[parts.length - 1] : parts.filter((p) => p.getBoundingClientRect().top <= y).pop() ?? parts[0]).id);
    };
    const kick = () => { raf ||= requestAnimationFrame(track); };
    addEventListener("scroll", kick, { passive: true }); addEventListener("resize", kick); kick();
    if (location.hash) void document.fonts.ready.then(() => document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" }));
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", kick); removeEventListener("resize", kick); };
  }, [wakeWire]);
  useEffect(() => {
    const a = root.current!.querySelector(".idx [aria-current]"), b = root.current!.querySelector(".spine")!.getBoundingClientRect();
    if (!a || !b.height) return;
    const q = a.getBoundingClientRect(); want.current = Math.max(0.04, Math.min(0.96, (q.top + q.height / 2 - b.top) / b.height)); if (calm()) pos.current = want.current; wakeSpine(1200);
  }, [now, wakeSpine]);
  const tree = (pick?: () => void) => <ul className="tree">{DOCS.map((d) => <li key={d.id} className={d === inDoc ? "on" : ""}><a className="d" href={`#${d.id}`} aria-current={now === d.id ? "location" : undefined} onClick={pick}>{d.n}</a><ul>{d.s.map((s) => <li key={s.id}><a href={`#${s.id}`} aria-current={now === s.id ? "location" : undefined} onClick={pick}>{s.n}</a></li>)}</ul></li>)}</ul>;
  return <div className="pg-legal" ref={root}>
    <section className="lhead"><div className="in"><h1>The rules, in plain words.</h1><div className="rev"><p><b>Draft of {DRAFT}.</b> A lawyer should review this page before launch. It describes how the service works today, and it is not legal advice.</p><div className="acts"><button type="button" className="btn line small" onClick={() => setSheet("open")}>See what is still open</button><button type="button" className="btn line small" onClick={() => print()}>Print or save</button></div></div></div></section>
    <div className="in read"><aside className="idx" aria-label="On this page"><div className="spine" data-standout="line-that-reads-with-you" data-component="tracing-beam"><canvas ref={spine.ref} aria-hidden="true" /></div><nav aria-label="Sections">{tree()}</nav></aside>
      <div><div className="lbar"><button type="button" aria-haspopup="dialog" onClick={() => setSheet("all")}><span>{inDoc.n}{part && `: ${part.n}`}</span><span>All sections</span></button><div className="lwire"><canvas ref={wire.ref} aria-hidden="true" /></div></div>
        {DOCS.map((d) => <article className="doc" id={d.id} key={d.id}><h2>{d.n}</h2><p className="short">{d.short}</p>{d.s.map((s) => (s.big ? <section className="s nine" id={s.id} key={s.id}><strong aria-hidden="true">{s.big}</strong><div><h3>{s.n}.</h3>{s.body}</div></section> : <section className="s" id={s.id} key={s.id}><h3>{s.n}</h3>{s.body}</section>))}</article>)}</div></div>
    {sheet === "all" && <Sheet title="All sections" onClose={() => setSheet("")}><nav className="toc" aria-label="All sections">{tree(() => setSheet(""))}</nav></Sheet>}
    {sheet === "open" && <Sheet title="Still to settle before launch" onClose={() => setSheet("")}><ul className="todo2">{STILL_OPEN.map((x) => <li key={x}>{x}</li>)}</ul><div className="acts"><button type="button" className="btn fill" onClick={() => setSheet("")}>Back to reading</button></div></Sheet>}
  </div>;
}
