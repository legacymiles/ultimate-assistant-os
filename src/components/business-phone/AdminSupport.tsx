"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { admin } from "@/lib/business-phone/brand";
import { useApi } from "./api";
import type { Me } from "./Dash";
import { date, many, when } from "./format";
import { exact, post, Ready, Seek, State, useBusiness, useStill, type Customer, type Ticket } from "./AdminParts";
import { calm, CORAL, ends, INK, osc, syll, TEAL } from "./line";
import { Empty, Field, Go, St, Tabs, useDo, useSay } from "./ui";
import { Voice } from "./Voice";
import "./css/admin-support.css";

const SAY: Record<Ticket["status"], ["" | "bad" | "off", string]> = { open: ["bad", "Waiting for you"], answered: ["", "Answered"], closed: ["off", "Closed"] };
type Show = "active" | "closed" | "all";
/** Urgent and waiting first, then waiting, then the rest. Newest first inside each. */
const order = (a: Ticket, b: Ticket) => { const r = (t: Ticket) => (t.status === "open" ? (t.urgent ? 3 : 2) : t.status === "answered" ? 1 : 0); return r(b) - r(a) || Date.parse(b.updated_at) - Date.parse(a.updated_at); };
const quiet = (iso: string) => { const m = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000)); return m < 1 ? "a moment" : m < 60 ? many(m, "minute") : m < 2880 ? many(Math.floor(m / 60), "hour") : many(Math.floor(m / 1440), "day"); };

/** The request drawn as a call: they speak in coral, you answer in teal, and the line stays flat while they wait. */
function Talk({ t }: { t: Ticket }) {
  const open = t.status === "open", last = t.thread[t.thread.length - 1]?.at ?? t.updated_at;
  const cv = useStill((g, w, h) => {
    g.lineWidth = w < 500 ? 3 : 4; const len = t.thread.map((x) => Math.min(320, 70 + x.text.length * 1.5)), k = (w * (open ? 0.66 : 0.88)) / Math.max(len.reduce((a, b) => a + b + 26, 0), w * 0.55), m = h / 2 + 6; let x = 0;
    t.thread.forEach((l, i) => { const e = x + len[i] * k; g.beginPath(); g.strokeStyle = l.from === "support" ? TEAL : CORAL; for (let q = x; q <= e; q += 1.5) g.lineTo(q, m + h * 0.36 * ends((q - x) / (e - x)) * syll(q * 1.9 + i * 50) * osc(q, i, 0.2)); g.stroke(); x = e; g.beginPath(); g.strokeStyle = INK; g.moveTo(x, m); x += 26 * k; g.lineTo(x, m); g.stroke(); });
    g.beginPath(); g.strokeStyle = open ? INK : "#15180e40"; g.moveTo(x, m); g.lineTo(w, m); g.stroke();
    if (open) { g.beginPath(); g.arc(w - (w < 500 ? 16 : 28), m, 8, 0, 7); g.fillStyle = CORAL; g.fill(); }
  });
  return <div className="call" data-standout="conversation-line"><canvas ref={cv} role="img" aria-label={`${many(t.thread.length, "message")}. ${open ? "The customer is waiting for you." : SAY[t.status][1]}`} /><p className={open ? "c" : ""}>{open ? `Quiet for ${quiet(last)}` : SAY[t.status][1]}</p></div>;
}

function Thread({ t, c, email, draft, setDraft, saved }: { t: Ticket; c?: Customer; email: boolean; draft: string; setDraft: (v: string) => void; saved: (t: Ticket) => void }) {
  const { busy, run } = useDo(), { toast } = useSay(), [bad, setBad] = useState(""), [again, setAgain] = useState(false), box = useRef<HTMLTextAreaElement>(null), name = c?.name ?? "The customer";
  const send = (close: boolean, words: string) => {
    if (words && !words.trim()) return;
    void run(async () => {
      const r = await post<{ ticket: Ticket; emailed: boolean }>("reply", { id: t.id, text: words.trim(), ...(close ? { close: true } : {}) });
      saved(r.ticket); setAgain(false); if (words) setDraft("");
      toast(!words ? "Request closed. It opens again if they write back." : `Reply sent to ${name}${close ? " and closed" : ""}. ${r.emailed ? `Also emailed to ${c?.email}.` : "It was not emailed, so they see it on their Support page."}`);
    }, close ? (words ? "sendclose" : "close") : "send");
  };
  const write = (close: boolean) => { if (!draft.trim()) { setBad("Write your reply."); box.current?.focus(); return; } send(close, draft); };
  return <><div className="top2"><div><h2>{t.subject}</h2><p>{[name, c?.email].filter(Boolean).join(", ")}</p></div>{c && <Link className="btn line small" href={admin(`customers?c=${c.id}`)}>Open customer</Link>}</div>
    <div className="facts">{t.urgent && <St kind="bad">Marked urgent</St>}{c && <><span><State c={c} /></span><span><b>{c.house ? "No subscription" : c.plan ?? "No plan"}</b></span><span><b>{c.numbers}</b> {c.numbers === 1 ? "number" : "numbers"}</span><span>Customer since <b>{date(c.since)}</b></span></>}</div>
    <Talk t={t} />
    <div className="msg" aria-live="polite">{t.thread.map((l, i) => <div key={i} className={l.from === "support" ? "me" : ""}><small>{l.from === "support" ? "You" : l.by || name}, {exact(l.at)}</small><p>{l.text}</p></div>)}</div>
    {t.status === "closed" && !again ? <div className="tell"><span>This request is closed. It opens again if they write back.</span><button type="button" className="btn line small" onClick={() => setAgain(true)}>Write another reply</button></div>
      : <form noValidate onSubmit={(e) => { e.preventDefault(); write(false); }}><Field label="Your reply" help={email ? "They read it on their Support page, and it is emailed to them." : "They read it on their Support page. Email is not connected, so nothing is emailed."} error={bad}><textarea ref={box} maxLength={4000} value={draft} aria-invalid={Boolean(bad)} onChange={(e) => { setDraft(e.target.value); setBad(""); }} /></Field>
        <div className="acts" style={{ marginTop: 14 }}><Go className="btn teal small" busy={busy === "send"} disabled={Boolean(busy)}>Send reply</Go><Go type="button" className="btn line small" busy={busy === "sendclose"} disabled={Boolean(busy)} onClick={() => write(true)}>Send and close</Go>{t.status !== "closed" && <Go type="button" className="btn quiet small" busy={busy === "close"} disabled={Boolean(busy)} onClick={() => send(true, "")}>Close without a reply</Go>}</div></form>}</>;
}

export function AdminSupport() {
  const list = useApi<{ tickets: Ticket[] }>("admin?view=tickets", 30), biz = useBusiness(), me = useApi<Me>("me"), asked = useSearchParams().get("t") ?? "";
  const [show, setShow] = useState<Show>("active"), [q, setQ] = useState(""), [drafts, setDrafts] = useState<Record<string, string>>({}), side = useRef<HTMLDivElement>(null);
  const who = (id: string) => biz.data?.customers.find((c) => c.id === id), waiting = list.data?.tickets.filter((t) => t.status === "open").length ?? 0;
  const stay = (id: string) => window.history.replaceState(null, "", `?t=${encodeURIComponent(id)}`);
  const open = (id: string) => { stay(id); if (innerWidth < 1000) requestAnimationFrame(() => side.current?.scrollIntoView({ behavior: calm() ? "auto" : "smooth" })); };
  return <div className="pg-admin-support"><div className="dbar"><h1>Support<small>{!list.data ? "Questions from customers." : waiting ? `${many(waiting, "customer request")} waiting for an answer.` : "Nobody is waiting."}</small></h1></div>
    <Ready from={list}>{({ tickets }) => {
      if (!tickets.length) return <section className="box" data-component="animated-list"><Voice segs="r:0-0" standout="conversation-line" /><Empty title="No requests yet"><p>When a customer writes from their Support page, it lands here. The line above moves when somebody speaks.</p></Empty></section>;
      const s = q.trim().toLowerCase(), hits = tickets.filter((t) => (show === "all" || (show === "closed") === (t.status === "closed")) && (!s || `${t.subject} ${who(t.tenant_id)?.name ?? ""} ${t.thread.map((l) => l.text).join(" ")}`.toLowerCase().includes(s))).sort(order), now = tickets.find((t) => t.id === asked) ?? hits[0];
      return <><div className="tools"><Tabs label="Show" now={show} pick={setShow} list={[["active", `Open ${tickets.filter((t) => t.status !== "closed").length}`], ["closed", `Closed ${tickets.filter((t) => t.status === "closed").length}`], ["all", `All ${tickets.length}`]]} /><Seek value={q} set={setQ} hint="Words or customer" label="Find a request" /></div>
        {biz.error && <p className="note" style={{ margin: "0 0 14px" }}>Customer names could not be loaded. <button type="button" className="btn quiet small" onClick={() => void biz.reload()}>Try again</button></p>}
        <section className="box desk"><div className="lst"><ul data-component="animated-list">{hits.length ? hits.map((t) => <li key={t.id}><button type="button" aria-current={t.id === now?.id} onClick={() => open(t.id)}><b>{t.subject}</b><time className="num" dateTime={t.updated_at}>{when(t.updated_at)}</time><span className="s">{who(t.tenant_id)?.name ?? (biz.loading ? "Loading" : "Customer")}</span><St kind={SAY[t.status][0]}>{t.urgent && t.status === "open" ? "Urgent, waiting for you" : SAY[t.status][1]}</St></button></li>) : <li><Empty><p>{s ? `Nothing matches “${q.trim()}”.` : "No requests here."}</p></Empty></li>}</ul>{!hits.length && <button type="button" className="btn line small" onClick={() => { setQ(""); setShow("all"); }}>Show all requests</button>}</div>
          <div className="th" ref={side}>{now ? <Thread key={now.id} t={now} c={who(now.tenant_id)} email={Boolean(me.data?.connected?.email)} draft={drafts[now.id] ?? ""} setDraft={(v) => setDrafts((d) => ({ ...d, [now.id]: v }))} saved={(t) => { list.set((w) => ({ tickets: w.tickets.map((x) => (x.id === t.id ? t : x)) })); stay(t.id); }} /> : <Empty><p>Choose a request to read it.</p></Empty>}</div></section></>;
    }}</Ready></div>;
}
