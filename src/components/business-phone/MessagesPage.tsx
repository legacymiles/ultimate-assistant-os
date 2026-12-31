"use client";

import Link from "next/link";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { to } from "@/lib/business-phone/brand";
import { toE164 } from "@/lib/business-phone/phone";
import { useApi } from "./api";
import { useDash, type Contact } from "./Dash";
import { ask, callLine, callWords, endless, plain, Seek, useParam, useWide, type CallPage, type CallRow } from "./DeskParts";
import { clock, day, length, many, pretty, textCount, when } from "./format";
import { Empty, Go, Loaded, St, Trouble, useDo, useSay, Waiting } from "./ui";
import { Voice } from "./Voice";
import "./css/messages.css";

interface Msg { id: string; numberId: string | null; direction: "incoming" | "outgoing"; body: string; media: { url: string; type?: string }[] | null; status: string; error: string | null; kind: string; at: string }
interface Thread { with: string; last: Msg; unread: number; name: string }
interface Open { contact: Contact | null; messages: Msg[] }

const failed = (m: Msg) => m.direction === "outgoing" && ["failed", "delivery_failed", "sending_failed"].includes(m.status);
const AUTO: Record<string, string> = { auto_reply: "Automatic reply", text_back: "Missed-call text", follow_up: "Follow-up after a receptionist call", help: "Automatic answer to HELP" };
const SENT: Record<string, string> = { sending: "sending", queued: "sending", sent: "sent", delivered: "delivered", delivery_unconfirmed: "sent, delivery not confirmed" };
const digits = (s: string) => s.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

export function MessagesPage() {
  const { me, reloadMe, numbers, tz, text } = useDash(), { run } = useDo();
  const [asked, setAsked] = useParam("with"), wide = useWide(), pushed = useRef(false);
  const list = useApi<{ threads: Thread[] }>("me/messages", 10), used = useApi<{ usage: { texts: number } }>("me/overview");
  const [first, setFirst] = useState(""), [q, setQ] = useState(""), [find, setFind] = useState(""), [info, setInfo] = useState(false), [drafts, setDrafts] = useState<Record<string, string>>({});
  const hits = useApi<{ threads: Thread[] }>(find ? `me/messages?q=${encodeURIComponent(find)}` : null);
  useEffect(() => { const t = setTimeout(() => setFind(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  // Opening a thread marks it read, so a phone, which shows only the list, opens nothing by itself.
  const top = list.data?.threads[0]?.with ?? "";
  useEffect(() => { if (wide && !first && top) setFirst(top); }, [wide, first, top]);
  const linked = toE164(asked), open = linked ?? (wide ? first : "");
  const threads = list.data?.threads ?? [], words = q.trim().toLowerCase(), num = digits(words);
  const near = words ? threads.filter((t) => t.name.toLowerCase().includes(words) || (num.length > 2 && t.with.includes(num))) : threads;
  const shown = words ? [...near, ...(hits.data?.threads ?? []).filter((t) => !near.some((n) => n.with === t.with))] : threads;
  const go = (who: string) => { pushed.current = !linked; setAsked(who, Boolean(linked)); setInfo(false); if (!wide) scrollTo(0, 0); };
  const back = () => { setInfo(false); if (pushed.current) { pushed.current = false; history.back(); } else setAsked("", true); };
  const write = () => text("", undefined, () => void run(async () => { const d = await ask<{ threads: Thread[] }>("me/messages"); await list.reload(); if (d.threads[0]) go(d.threads[0].with); }));
  const fresh = threads.filter((t) => t.unread).length, bad = threads.filter((t) => failed(t.last)).length, cap = me.limits?.texts ?? 0, n = used.data?.usage.texts;
  const reg = me.business.texting;
  return <div className="pg-messages">
    <div className="dbar"><h1>Messages<small>{list.data ? `${fresh} new, ${bad} not delivered.` : "Texts to and from your numbers."}{n !== undefined && (endless(cap) || !cap ? ` ${many(n, "text")} this billing month.` : ` ${n.toLocaleString("en-US")} of ${cap.toLocaleString("en-US")} texts used this billing month.`)}</small></h1><button type="button" className="btn teal small" onClick={write}>New message</button></div>
    {reg !== "approved" && !me.business.house && <div className="reg"><div className={`tell ${reg === "rejected" ? "bad" : ""}`}><span>{reg === "submitted" ? "The phone carriers are checking your texting registration. Texts you send may not be delivered until they approve it." : reg === "rejected" ? "The phone carriers turned down your texting registration, so texts you send may not be delivered. Support can help you fix it." : "Your business is not registered with the phone carriers yet, so texts you send may not be delivered until that is approved."}</span><Link className="btn line small" href={to("dashboard/support")}>Ask support</Link></div></div>}
    <Loaded from={list} rows={3}>{() => <div className={`desk ${linked ? "in-t" : ""} ${info ? "info" : ""}`}>
      <section className="thr" aria-label="Conversations"><Seek label="Find a person or word" placeholder="Find a person or word" value={q} set={setQ} />
        <ul aria-live="polite" data-component="animated-list">{shown.map((t) => <Row key={t.with} t={t} on={t.with === open} go={() => go(t.with)} tz={tz} />)}
          {words && !shown.length && (hits.error ? <li style={{ padding: 8 }}><Trouble error={hits.error} retry={() => void hits.reload()} /></li> : hits.data && find === q.trim() ? <li className="empty" style={{ fontSize: 18 }}><p>Nothing matches “{q.trim()}”.</p><button type="button" className="btn line small clear" onClick={() => setQ("")}>Clear search</button></li> : <li style={{ padding: 8 }}><Waiting rows={1} /></li>)}
          {!words && !threads.length && <li className="empty" style={{ fontSize: 18 }}>No conversations yet.{!wide && <button type="button" className="btn teal small clear" onClick={write}>Write the first message</button>}</li>}</ul></section>
      {open ? <Conversation key={open} who={open} info={info} setInfo={setInfo} back={back} draft={drafts[open] ?? ""} setDraft={(v) => setDrafts((d) => ({ ...d, [open]: v }))} changed={() => void list.reload()}
        read={() => { if (threads.find((t) => t.with === open)?.unread) { list.set((d) => ({ threads: d.threads.map((t) => (t.with === open ? { ...t, unread: 0 } : t)) })); void reloadMe(); } }} unread={threads.find((t) => t.with === open)?.unread ?? 0} />
        : <><section className="conv" aria-label="Open conversation" data-standout="call-in-thread">{!threads.length && <Empty actions={<button type="button" className="btn teal" onClick={write}>Write the first message</button>}><p>When a customer texts one of your numbers, it opens here.{numbers.data?.numbers[0] && <><br />Text <span className="num">{pretty(numbers.data.numbers[0].e164)}</span> from your own phone to try it.</>}</p></Empty>}</section><section className="who2" aria-label="Contact" /></>}
    </div>}</Loaded>
  </div>;
}

function Row({ t, on, go, tz }: { t: Thread; on: boolean; go: () => void; tz: string }) {
  const { stopped, nameOf } = useDash(), m = t.last, bad = failed(m);
  return <li><button type="button" className={t.unread ? "new" : bad ? "bad" : ""} aria-current={on || undefined} onClick={go}><b className="num">{t.name || nameOf(t.with)}</b><time className="num" dateTime={m.at}>{when(m.at, tz)}</time>
    <span>{t.unread ? <span className="hid">{many(t.unread, "new text")}. </span> : null}{stopped(t.with) ? "Replied STOP" : bad ? "Not delivered" : `${m.direction === "incoming" ? "" : AUTO[m.kind] ? "Automatic: " : "You: "}${m.body || (m.media?.length ? "Sent a picture" : "")}`}</span></button></li>;
}

function Conversation({ who, info, setInfo, back, draft, setDraft, changed, read, unread }: { who: string; info: boolean; setInfo: (v: boolean) => void; back: () => void; draft: string; setDraft: (v: string) => void; changed: () => void; read: () => void; unread: number }) {
  const { me, numbers, tz, nameOf, lineName, call } = useDash(), { busy, run } = useDo();
  const thread = useApi<Open>(`me/messages?with=${encodeURIComponent(who)}`, 10), calls = useApi<CallPage>(`me/calls?q=${digits(who)}`, 30);
  const [from, setFrom] = useState(""), [wrong, setWrong] = useState(""), flow = useRef<HTMLDivElement>(null), low = useRef(true), panel = useRef<HTMLElement>(null), box = useRef<HTMLTextAreaElement>(null);
  const got = thread.data, mine = numbers.data?.numbers ?? [], msgs = got?.messages;
  const last = msgs?.at(-1)?.numberId ?? "", line = mine.find((n) => n.id === from) ?? mine.find((n) => n.id === last) ?? mine[0];
  const mark = useRef(read);
  useEffect(() => { mark.current = read; });
  useEffect(() => { if (got && unread) mark.current(); }, [got, unread]);
  // Calls from before the first text would bury it, so the thread starts a day before that text.
  const rows = useMemo(() => {
    const start = msgs?.length ? Date.parse(msgs[0].at) - 864e5 : 0;
    const all: ({ at: string } & ({ m: Msg } | { c: CallRow }))[] = [...(msgs ?? []).map((m) => ({ at: m.at, m })), ...(calls.data?.calls ?? []).filter((c) => Date.parse(c.at) >= start).slice(0, 20).map((c) => ({ at: c.at, c }))];
    return all.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  }, [msgs, calls.data]);
  useLayoutEffect(() => { const f = flow.current; if (f && low.current) f.scrollTop = f.scrollHeight; }, [rows]);
  const name = got?.contact?.name || nameOf(who), stop = Boolean(got?.contact?.opted_out);
  const send = (words: string, numberId: string, again = "") => run(async () => {
    const { message } = await ask<{ message: Msg }>("me/messages", "POST", { numberId, to: who, text: words });
    if (!again) setDraft("");
    low.current = true; thread.set((d) => ({ ...d, messages: [...d.messages.filter((m) => m.id !== message.id), message] })); changed();
  }, again || "send", (e) => {
    // These two were saved as failed, so the thread shows them with their reason.
    if (e.code === "not_sent" || e.code === "network") { if (!again) setDraft(""); low.current = true; changed(); }
    if (!e.notConnected) void thread.reload();
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (!draft.trim()) { setWrong("Write a message first."); box.current?.focus(); return; } if (line) void send(draft, line.id); };
  return <><section className="conv" aria-label="Open conversation" data-standout="call-in-thread">
    <div className="th"><button type="button" className="btn line small bk" onClick={back}>Back</button><h2>{name}<small className="num">{name === pretty(who) ? "" : pretty(who)}{last ? `${name === pretty(who) ? "On" : ", on"} ${lineName(last)}` : ""}</small></h2>
      <button type="button" className="btn line small inf" aria-expanded={info} onClick={() => { setInfo(!info); if (!info) requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "nearest" })); }}>Details</button><button type="button" className="btn line small" onClick={() => call(who, line?.id)}>Call</button></div>
    <div className="flow" ref={flow} tabIndex={0} role="log" aria-label={`Messages with ${name}`} onScroll={(e) => { const f = e.currentTarget; low.current = f.scrollHeight - f.scrollTop - f.clientHeight < 120; }}>
      <Loaded from={thread} rows={2}>{() => rows.length ? rows.map((r, i) => <Fragment key={"m" in r ? r.m.id : r.c.id}>{(!i || day(rows[i - 1].at, tz) !== day(r.at, tz)) && <p className="dayl">{day(r.at, tz)}</p>}
        {"c" in r ? <Link className="ev" href={to(`dashboard/calls?call=${r.c.id}`)}><span><b>{callWords(r.c)}</b><small className="num">{clock(r.at, tz)}{r.c.secs ? `, ${length(r.c.secs)}` : ""}</small></span><Voice segs={callLine(r.c)} /><em>Open call</em></Link>
          : <Bubble m={r.m} tz={tz} resent={rows.slice(i + 1).some((x) => "m" in x && x.m.direction === "outgoing" && x.m.body === r.m.body)} busy={busy === r.m.id} again={!stop && line ? () => void send(r.m.body, mine.some((n) => n.id === r.m.numberId) ? r.m.numberId! : line.id, r.m.id) : undefined} />}</Fragment>)
        : <p className="dayl">No texts with {name} yet.</p>}</Loaded></div>
    {stop ? <div className="stopd"><p><b>You cannot text this person.</b> They replied STOP. If they text START, you can write to them again.</p></div>
      : numbers.data && !mine.length ? <div className="stopd plainer"><p><b>You need a business number to text from.</b> <Link href={to("dashboard/numbers")}>Get a number</Link></p></div>
      : <form className="write" noValidate onSubmit={submit}><textarea ref={box} name="body" maxLength={1600} rows={1} placeholder={`Write to ${name}`} aria-label={`Write to ${name}`} aria-invalid={Boolean(wrong)} value={draft} onChange={(e) => { setDraft(e.target.value); setWrong(""); }} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit(); }} />
        <span className="num" aria-live="polite">{draft && textCount(draft)}</span><span className="err" role="alert">{wrong}</span>
        {!me.connected.phone && <span className="off">Texts do not go out until phone service is connected.</span>}
        <div className="wr"><label>From <select name="from" aria-label="Send from" value={line?.id ?? ""} onChange={(e) => setFrom(e.target.value)}>{mine.map((n) => <option key={n.id} value={n.id}>{n.label || pretty(n.e164)}</option>)}</select></label><Go className="btn teal small" busy={busy === "send"} disabled={!line}>Send text</Go></div></form>}
  </section>
  <section className="who2" aria-label="Contact" ref={panel}>{got ? <Person key={who} who={who} contact={got.contact} calls={calls.data} saved={(contact) => { thread.set((d) => ({ ...d, contact })); changed(); }} /> : null}</section></>;
}

function Bubble({ m, tz, resent, busy, again }: { m: Msg; tz: string; resent: boolean; busy: boolean; again?: () => void }) {
  const bad = failed(m), out = m.direction === "outgoing", auto = AUTO[m.kind];
  return <div className={`m ${out ? "me" : ""} ${auto ? "auto" : ""} ${bad ? "bad" : ""}`}>{m.media?.map((x, i) => <Picture key={i} {...x} />)}{m.body && <p>{m.body}</p>}
    <small className="num">{bad ? <><span>{auto ? `${auto}. ` : ""}Not delivered, {clock(m.at, tz)}. {plain(m.error || "The phone network did not say why.")}</span>{resent ? <span>Sent again below.</span> : again && <button type="button" disabled={busy} onClick={again}>{busy ? "Sending" : "Try again"}</button>}</>
      : <span>{auto ? `Automatic. ${auto}, ` : ""}{clock(m.at, tz)}{out ? `, ${SENT[m.status] ?? "sent"}` : ""}</span>}</small></div>;
}
function Picture({ url, type = "" }: { url: string; type?: string }) {
  const [gone, setGone] = useState(false);
  if (!url || gone) return <p className="nopic">A picture came with this text, but it can no longer be opened.</p>;
  if (type && !type.startsWith("image/")) return <p><a href={url} target="_blank" rel="noreferrer">Open the {type.startsWith("video/") ? "video" : type.startsWith("audio/") ? "sound" : "file"} they sent</a></p>;
  // Sent by a customer and held by the phone network, so it cannot go through next/image.
  // eslint-disable-next-line @next/next/no-img-element
  return <a className="pic" href={url} target="_blank" rel="noreferrer"><img src={url} alt="Picture in this text" loading="lazy" onError={() => setGone(true)} /></a>;
}

/** Name and notes, saved when you leave the box. */
function Person({ who, contact, calls, saved }: { who: string; contact: Contact | null; calls: CallPage | null; saved: (c: Contact) => void }) {
  const { contacts, tz } = useDash(), { run } = useDo(), { toast } = useSay();
  const [name, setName] = useState(contact?.name ?? ""), [notes, setNotes] = useState(contact?.notes ?? "");
  const put = async (part: Partial<Pick<Contact, "name" | "notes">>) => {
    const r = await ask<{ contact: Contact }>("me/contacts", contact ? "PATCH" : "POST", contact ? { id: contact.id, ...part } : { number: who, ...part });
    saved(r.contact); void contacts.reload();
  };
  const save = (field: "name" | "notes", value: string, set: (v: string) => void) => {
    const was = contact?.[field] ?? "", now = value.trim();
    if (now === was) return;
    void run(async () => { await put({ [field]: now }); toast(field === "name" ? "Name saved." : "Notes saved.", contact ? () => void run(async () => { await put({ [field]: was }); set(was); }) : undefined); });
  };
  const n = calls?.calls.length ?? 0;
  return <><h3>Contact</h3><label className="f">Name<input name="name" value={name} placeholder="Add a name" maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} onBlur={() => save("name", name, setName)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
    <label className="f">Notes<textarea name="notes" maxLength={4000} placeholder="Anything worth remembering" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => save("notes", notes, setNotes)} /></label>
    <dl className="num"><div><dt>Number</dt><dd>{pretty(who)}</dd></div>{calls && <div><dt>Calls</dt><dd>{n ? `${calls.more ? "More than 50 calls" : many(n, "call")}, last ${day(calls.calls[0].at, tz) === "Today" ? "today" : day(calls.calls[0].at, tz) === "Yesterday" ? "yesterday" : day(calls.calls[0].at, tz)}` : "No calls yet"}</dd></div>}<div><dt>Texts</dt><dd>{contact?.opted_out ? <St kind="bad">Replied STOP</St> : "Can be texted"}</dd></div></dl>
    {contact && <Link className="btn line small" href={to(`dashboard/contacts?id=${contact.id}`)}>Open contact</Link>}</>;
}
