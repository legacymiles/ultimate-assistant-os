"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { to } from "@/lib/business-phone/brand";
import { pretty } from "@/lib/business-phone/phone";
import { useApi } from "./api";
import { useDash } from "./Dash";
import { ask, plain, useLeaveGuard, type Storefront } from "./DeskParts";
import { clock, day, many, usd, when } from "./format";
import { Icon } from "./icons";
import { calm, CORAL, ends, fit, osc, syll, TEAL } from "./line";
import { Field, Go, Loaded, St, Switch, useDo, useSay } from "./ui";
import "./css/support.css";

interface Ticket { id: string; subject: string; urgent: boolean; status: "open" | "answered" | "closed"; thread: { from: "customer" | "support"; by?: string; text: string; at: string }[]; updated_at: string }
interface Item { what: string; ok: boolean; fix?: string }
const TOPICS = ["Calls", "Texts", "AI receptionist", "A phone number", "Billing", "Something else"];
const STATUS: Record<Ticket["status"], [string, "" | "warn" | "off"]> = { open: ["Waiting for us", "warn"], answered: ["Answered", ""], closed: ["Solved", "off"] };

export function SupportPage() {
  const { me, tz } = useDash(), tickets = useApi<{ tickets: Ticket[] }>("me/support", 30), { busy, run } = useDo(), { toast } = useSay();
  const [topic, setTopic] = useState(TOPICS[0]), [msg, setMsg] = useState(""), [urgent, setUrgent] = useState(false), [bad, setBad] = useState(""), [lost, setLost] = useState(""), [cur, setCur] = useState(""), [reply, setReply] = useState<Record<string, string>>({}), [badReply, setBadReply] = useState("");
  const box = useRef<HTMLTextAreaElement>(null), past = useRef<HTMLElement>(null), guard = useLeaveGuard(Boolean(msg.trim() || Object.values(reply).some((v) => v.trim())));
  const write = (text: string, about: string, now = false) => { setTopic(about); if (text && !msg.trim()) setMsg(text); if (now) setUrgent(true); requestAnimationFrame(() => { const m = box.current; m?.scrollIntoView({ block: "center" }); m?.focus({ preventScroll: true }); m?.setSelectionRange(m.value.length, m.value.length); }); };
  const send = (e?: FormEvent) => {
    e?.preventDefault(); const text = msg.trim();
    if (text.length < 10) { setBad("Write a sentence or two so we can help."); box.current?.focus(); return; }
    setLost(""); const first = text.split(/[.?!\n]/)[0].trim();
    void run(async () => { const r = await ask<{ ticket: Ticket }>("me/support", "POST", { subject: `${topic}: ${first.length > 70 ? `${first.slice(0, 67).trim()}…` : first}`, text, urgent }); tickets.set((d) => ({ tickets: [r.ticket, ...(d?.tickets ?? [])] })); void tickets.reload(); setCur(r.ticket.id); setMsg(""); setUrgent(false); toast(urgent ? "Sent, marked urgent." : "Sent. The answer will show up here."); requestAnimationFrame(() => past.current?.scrollIntoView({ block: "center" })); }, "send", (x) => { setLost(x.message); return true; });
  };
  const answer = (t: Ticket) => (e: FormEvent) => {
    e.preventDefault(); const text = (reply[t.id] ?? "").trim(); if (!text) return setBadReply("Write a reply first.");
    void run(async () => { const r = await ask<{ ticket: Ticket }>("me/support", "POST", { id: t.id, text }); tickets.set((d) => ({ tickets: d.tickets.map((x) => (x.id === t.id ? r.ticket : x)) })); void tickets.reload(); setReply((v) => ({ ...v, [t.id]: "" })); toast("Reply sent."); }, "reply");
  };
  return <div className="pg-support"><div className="dbar"><h1>Support<small>Check a line, find an answer, or write to us.</small></h1></div><div className="stack">
    <Check write={(n) => write(`Calls to ${n} are not coming through. `, "Calls", true)} />
    <div className="cols even"><Answers askIt={(q) => write(q, "Something else")} />
      <section className="box" id="write"><h2>Write to us</h2>{lost && <div className="tell bad" role="alert" style={{ marginTop: 14 }}><span>Your message did not send. It is still written below. {lost}</span><Go type="button" className="btn fill small" busy={busy === "send"} onClick={() => send()}>Try again</Go></div>}
        <form className="fg" noValidate style={{ marginTop: 14 }} onSubmit={send}><Field label="What is it about"><select name="topic" value={topic} onChange={(e) => setTopic(e.target.value)}>{TOPICS.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Message" help="Say what happened, and to which number." error={bad}><textarea ref={box} name="text" maxLength={2000} style={{ minHeight: 150 }} value={msg} aria-invalid={Boolean(bad)} onChange={(e) => { setMsg(e.target.value); setBad(""); }} /></Field>
          <Switch label="We are missing calls right now" help="Marks your message as urgent." on={urgent} set={setUrgent} /><div className="acts"><Go busy={busy === "send"}>Send message</Go></div><p className="note" style={{ margin: 0, fontSize: 16 }}>{me.connected.email ? `We answer here and by email to ${me.business.email}.` : "We answer here, under Your conversations."}</p></form></section></div>
    <section className="box" id="past" ref={past}><h2 style={{ marginBottom: 10 }}>Your conversations</h2><Loaded from={tickets} rows={1}>{({ tickets: list }) => { const t = list.find((x) => x.id === cur) ?? list[0]; return !t ? <div className="empty" style={{ padding: "20px 0 26px" }}><span>No messages yet. When you write to us, the answer shows up here.</span><button type="button" className="btn line small" onClick={() => write("", topic)}>Write to us</button></div>
      : <div className="conv"><ul className="l">{list.map((x) => <li key={x.id}><button type="button" aria-current={x.id === t.id || undefined} onClick={() => { setCur(x.id); setBadReply(""); }}><b>{x.subject}</b><span><St kind={STATUS[x.status][1]}>{STATUS[x.status][0]}</St> {x.urgent && x.status !== "closed" && "Urgent, "}{when(x.updated_at, tz)}</span></button></li>)}</ul>
        <div className="th"><h3>{t.subject}</h3>{t.thread.map((m, i) => <div key={i} className={`m ${m.from === "customer" ? "us" : ""}`}><small>{m.from === "customer" ? m.by || "You" : "Support"}, {day(m.at, tz)}, {clock(m.at, tz)}</small><p>{m.text}</p></div>)}
          <form className="reply" noValidate onSubmit={answer(t)}><Field label={t.status === "closed" ? "Write again to reopen it" : "Reply"} error={badReply}><textarea name="reply" maxLength={2000} value={reply[t.id] ?? ""} aria-invalid={Boolean(badReply)} onChange={(e) => { setBadReply(""); setReply({ ...reply, [t.id]: e.target.value }); }} /></Field><Go className="btn teal small" busy={busy === "reply"}>Send reply</Go></form></div></div>; }}</Loaded></section>
  </div>{guard}</div>;
}

// ----- the line check --------------------------------------------------------------

const LOOKS = ["The number is active", "Calls reach this account", "Your plan is running", "Texts reach this account", "Texts are approved by the carriers"];
const wayTo = (fix: string, id: string): [string, string] | null => (/Billing/.test(fix) ? ["Open Billing", "dashboard/billing"] : /AI Receptionist/.test(fix) ? ["Open AI Receptionist", `dashboard/receptionist?number=${id}`] : null);

function Check({ write }: { write: (number: string) => void }) {
  const { numbers } = useDash(), list = numbers.data?.numbers ?? [], [pick, setPick] = useState(""), n = list.find((x) => x.id === pick) ?? list[0];
  const [got, setGot] = useState<{ items: Item[]; id: string } | null>(null), [wrong, setWrong] = useState<{ words: string; soon: boolean } | null>(null), [p, setP] = useState(0), { busy, run } = useDo(), cv = useRef<HTMLCanvasElement>(null);
  const items = got && n && got.id === n.id ? got.items : null, running = busy === "check", labels = items ?? LOOKS.map((what) => ({ what, ok: true }) as Item), count = labels.length;
  const check = () => { if (!n) return; setGot(null); setWrong(null); void run(async () => { const r = await ask<{ items: Item[] }>(`me/numbers/${n.id}/check`); setGot({ items: r.items, id: n.id }); setP(calm() ? 1 : 0); }, "check", (e) => { setWrong({ words: e.message, soon: e.notConnected }); return true; }); };
  useEffect(() => { if (!items || calm()) return; let raf = 0, last = 0; const f = (t: number) => { const d = last ? Math.min(0.05, (t - last) / 1e3) : 0; last = t; setP((v) => Math.min(1, v + d / 1.8)); raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); const stop = setTimeout(() => cancelAnimationFrame(raf), 2600); return () => { cancelAnimationFrame(raf); clearTimeout(stop); }; }, [items]);
  const paint = useRef<() => void>(() => undefined);
  useEffect(() => {
    paint.current = () => {
      const el = cv.current; if (!el) return; const w = el.clientWidth, h = el.clientHeight, g = fit(el, w, h, 2); if (!g) return;
      const small = w < 600, y0 = h / 2, pad = small ? 18 : 28, cell = (w - 2 * pad + (small ? 0 : 22)) / count, X = (i: number) => pad + i * cell + (small ? 14 : 10), end = items ? w * p : 0; let col = "";
      g.lineWidth = small ? 2.8 : 4; g.strokeStyle = "#15180e26"; g.beginPath(); g.moveTo(0, y0); g.lineTo(w, y0); g.stroke();
      for (let x = 0; x <= end; x += 1.5) { let i = 0; while (i < count - 1 && x >= X(i + 1)) i++; const x0 = X(i) + 16, x1 = (i < count - 1 ? X(i + 1) : w) - 10, v = (x - x0) / (x1 - x0), no = !labels[i].ok, amp = x < X(0) || v < 0 || v > 1 ? 0 : (no ? 0.1 : 0.2 + 0.05 * i) * h * ends(v) * (no ? 1 : syll(x * 1.8)), y = y0 + amp * osc(x, 0, small ? 0.3 : no ? 0.4 : 0.18), c = no ? CORAL : TEAL; if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y); }
      if (col) g.stroke();
      labels.forEach((s, i) => { const x = X(i), k = small ? 0.62 : 1, on = items && x <= end + 1; g.fillStyle = !on ? "#fff" : s.ok ? TEAL : CORAL; g.beginPath(); g.arc(x, y0, small ? 9 : 13, 0, 7); g.fill(); if (!on) { g.strokeStyle = "#15180e80"; g.lineWidth = 2; g.stroke(); return; } g.strokeStyle = "#fff"; g.lineWidth = small ? 2 : 2.8; g.beginPath(); if (s.ok) { g.moveTo(x - 5 * k, y0); g.lineTo(x - 1.5 * k, y0 + 4 * k); g.lineTo(x + 5.5 * k, y0 - 4 * k); } else { g.moveTo(x - 4 * k, y0 - 4 * k); g.lineTo(x + 4 * k, y0 + 4 * k); g.moveTo(x + 4 * k, y0 - 4 * k); g.lineTo(x - 4 * k, y0 + 4 * k); } g.stroke(); });
    };
    paint.current();
  });
  useEffect(() => { const o = new ResizeObserver(() => paint.current()); if (cv.current) o.observe(cv.current); return () => o.disconnect(); }, []);
  const done = items && p >= 1, faults = items?.filter((i) => !i.ok) ?? [], fault = faults[0], way = fault?.fix && n ? wayTo(fault.fix, n.id) : null, shown = items ? Math.min(count, Math.floor(p * count + 0.9)) : 0;
  const ring = n && <button type="button" className="btn quiet small" onClick={() => write(pretty(n.e164))}>Still not ringing? Write to us</button>;
  return <section className="chk" data-standout="line-check" aria-label="Check a line"><div className="head"><h2>Calls not coming through?</h2>{numbers.data && (n ? <div className="go"><label className="f">Which number<select name="line" value={n.id} disabled={running} onChange={(e) => { setPick(e.target.value); setGot(null); setWrong(null); }}>{list.map((x) => <option key={x.id} value={x.id}>{pretty(x.e164)}{x.label ? `, ${x.label}` : ""}</option>)}</select></label><Go type="button" className="btn fill" busy={running} onClick={check} style={{ minHeight: 52 }}>{running ? "Checking" : "Check this line"}</Go></div> : <Link className="btn fill" href={to("dashboard/numbers")}>Get a number</Link>)}</div>
    <canvas ref={cv} aria-hidden="true" /><ol className="st4" style={{ ["--n" as string]: count }}>{labels.map((s, i) => <li key={s.what} className={`${items && i < shown && !s.ok ? "no" : ""} ${!items || i >= shown ? "wait" : ""}`}><b>{s.what}</b><p>{!items || i >= shown ? (running || items ? "Checking" : "Not checked yet") : s.ok ? "Yes" : "No"}</p></li>)}</ol>
    <div className="fix" aria-live="polite">{wrong ? <><p>{wrong.soon ? "Phone service is not connected yet, so there is no live line to check." : wrong.words}</p>{!wrong.soon && <button type="button" className="btn line small" onClick={check}>Try again</button>}{ring}</>
      : running || (items && !done) ? <p>Checking the number, your plan and your texts.</p> : done ? <><p>{fault ? `${plain(fault.fix ?? "Something is wrong here.")}${faults.length > 1 ? ` ${many(faults.length - 1, "more thing")} to fix above.` : ""}` : "This line looks fine. Call it from another phone to hear what your callers hear."}</p>{fault ? way && <Link className="btn line small" href={to(way[1])}>{way[0]}</Link> : <Link className="btn line small" href={to(`dashboard/numbers/${n!.id}`)}>See who answers it</Link>}{ring}</>
      : <p>{n ? "Pick a number and we look at the live line. Nothing is changed." : "Once you have a number, you can check its line here."}</p>}</div></section>;
}

// ----- quick answers -----------------------------------------------------------------

function Answers({ askIt }: { askIt: (q: string) => void }) {
  const store = useApi<Storefront>("public"), [q, setQ] = useState(""), [open, setOpen] = useState(0), box = useRef<HTMLElement>(null), rate = store.data ? ` for ${usd(store.data.overage.ai)} a minute` : " and pay for each minute";
  const all: [string, string, string, string][] = [["Why did a customer not get my text?", "They may have texted STOP, or your business may not be registered with the phone carriers yet. The message shows the reason we were given.", "Open Messages", "dashboard/messages"],
    ["How do I change who answers a number?", "Each number has one choice for open hours and one for closed: the AI receptionist, a phone you pick, or voicemail.", "Open Phone Numbers", "dashboard/numbers"],
    ["How do I change what the receptionist says?", "Edit the greeting, answers and prices. The example call beside them changes as you type.", "Open AI Receptionist", "dashboard/receptionist"],
    ["Is a time set once the receptionist takes it?", "No. It is a request until you confirm it by text or call.", "See appointment requests", "dashboard/contacts#requests"],
    ["How do I change my open hours?", "Set each day, or copy Monday to the rest of the work week.", "Open Business Settings", "dashboard/settings#hours"],
    ["Where do I hear a voicemail?", "Play it, then call or text the person back.", "Open Voicemail", "dashboard/voicemail"],
    ["What happens when my AI minutes run out?", `You choose. The receptionist stops until the plan renews, or it keeps going${rate}.`, "Open Billing", "dashboard/billing"],
    ["Can I turn on call recording?", "Yes, for calls the receptionist answers. Callers hear “This call may be recorded” first.", "Open call recording", "dashboard/settings#recording"]];
  // Questions that name the word come before answers that only mention it.
  const find = (v: string) => { const w = v.trim().toLowerCase().split(/\s+/).filter(Boolean), has = (t: string) => w.every((y) => t.toLowerCase().includes(y)); return all.map((x, i) => ({ x, i })).filter(({ x }) => has(x.slice(0, 3).join(" "))).sort((a, b) => Number(has(b.x[0])) - Number(has(a.x[0]))); };
  const hits = find(q);
  const move = (e: KeyboardEvent) => { const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!by) return; const l = [...(box.current?.querySelectorAll<HTMLElement>("input,[data-q]") ?? [])], i = l.indexOf(e.target as HTMLElement); if (i < 0) return; e.preventDefault(); l[Math.min(l.length - 1, Math.max(0, i + by))].focus(); };
  return <section className="box" data-component="command" ref={box} onKeyDown={move}><h2>Quick answers</h2><label className="cmd"><Icon n="seek" /><input placeholder="Type a word, like voicemail" aria-label="Search quick answers" autoComplete="off" value={q} onChange={(e) => { const v = e.target.value; setQ(v); setOpen(find(v)[0]?.i ?? -1); }} /></label>
    <div>{hits.map(({ x, i }) => <div className="qa" key={x[0]}><button type="button" data-q aria-expanded={i === open} onClick={() => setOpen(open === i ? -1 : i)}>{x[0]}<Icon n="plus" /></button>{i === open && <div><p>{x[1]}</p><Link className="btn quiet small" href={to(x[3])}>{x[2]}</Link></div>}</div>)}
      {!hits.length && <div className="empty" style={{ padding: "26px 0" }}><span>No answer for “{q.trim()}”.</span><button type="button" className="btn line small" onClick={() => askIt(q.trim())}>Send it as a question</button></div>}</div></section>;
}
