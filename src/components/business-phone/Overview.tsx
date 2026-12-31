"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from "react";
import { to } from "@/lib/business-phone/brand";
import type { PlanLimits } from "@/lib/business-phone/types";
import { api, useApi } from "./api";
import { Back, Words } from "./CallBits";
import { FromSelect } from "./CallText";
import { markOf, otherEnd, reachable, shown, told, useDesk, useFindKey, useWho, type CallRow } from "./callLog";
import { useDash } from "./Dash";
import { asked, clock, date, day, dayKey, length, many, textCount, when } from "./format";
import { Icon, Mini } from "./icons";
import { calm } from "./line";
import { Empty, Field, Go, Loaded, Meter, Sheet, useDo, useSay } from "./ui";
import { Recording } from "./Voice";
import "./css/overview.css";

interface RecentCall { kind: "call"; id: string; at: string; who: string; direction: CallRow["direction"]; status: CallRow["status"]; handledBy: CallRow["handledBy"]; secs: number; summary: string; voicemail: boolean; hasRecording: boolean }
interface RecentText { kind: "text"; id: string; at: string; who: string; direction: "incoming" | "outgoing"; status: string; body: string }
type Recent = RecentCall | RecentText;
interface Ask { id: string; kind: "appointment" | "lead" | "message"; contact_e164: string; created_at: string; data: Partial<Record<"name" | "reason" | "details" | "message" | "address" | "date" | "time", string>> }
interface Summary {
  since: string; activeNumbers: number; unreadTexts: number; requests: Ask[]; recent: Recent[]; limits: PlanLimits | null;
  calls: { total: number; missed: number; incoming: number; outgoing: number; ai: number }; texts: number;
  timeline: { at: string; ai: boolean; missed: boolean }[]; usage: { since: string; callMinutes: number; texts: number; aiMinutes: number };
}

export function Overview() {
  const { me, tz, call, text } = useDash(), over = useApi<Summary>("me/overview", 20), log = useApi<{ calls: CallRow[] }>("me/calls", 20), { aiName } = useDesk();
  const [picked, setPicked] = useState(""), panel = useRef<HTMLElement>(null), d = over.data;
  // An automatic text goes out within seconds. Anything later is a person getting back to them.
  const missed = d?.recent.find((r) => r.kind === "call" && r.direction === "incoming" && (r.status === "missed" || r.status === "voicemail") && reachable(r.who)
    && !d.recent.some((x) => x.who === r.who && Date.parse(x.at) > Date.parse(r.at) + (x.kind === "text" ? 120_000 : 0) && (x.direction === "outgoing" || (x.kind === "call" && x.status === "completed"))));
  const pick = (id: string) => { setPicked(id); requestAnimationFrame(() => { const p = panel.current; if (p && innerWidth <= 1240) p.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" }); }); };
  return <div className="pg-overview">
    <div className="dbar"><h1>Overview<small>{me.business.name}{d && `. Calls and texts since ${date(d.since, "UTC")}.`}</small></h1><Find />
      {missed ? <button type="button" className="btn teal small" onClick={() => text(missed.who)}>Reply to missed call</button> : <button type="button" className="btn teal small" onClick={() => call()}>Make a call</button>}</div>
    <Loaded from={over} rows={4}>{(s) => {
      const open = s.recent.find((r) => r.id === picked) ?? s.recent.find((r) => r.kind === "call") ?? s.recent[0];
      return <><Figures s={s} />
        {s.requests.length > 0 && <Requests list={s.requests} calls={log.data?.calls ?? []} changed={() => void over.reload()} aiName={aiName} />}
        {open ? <div className="work"><section className="box" style={{ paddingBottom: 12 }}><div className="bh"><h2>Recent activity</h2><Link href={to("dashboard/calls")}>All calls</Link></div>
          <ul className="acti" data-component="animated-list">{s.recent.map((r) => <Activity key={r.id} r={r} on={r.id === open.id} pick={() => pick(r.id)} detail={log.data?.calls.find((c) => c.id === r.id)} aiName={aiName} />)}</ul></section>
          <section className="box rec" data-standout="open-call" ref={panel} aria-label={open.kind === "call" ? "Open call" : "Open message"}>{open.kind === "call" ? <OpenCall key={open.id} r={open} c={log.data?.calls.find((c) => c.id === open.id)} aiName={aiName} failed={Boolean(log.error)} retry={() => void log.reload()} /> : <OpenText r={open} />}</section></div>
          : <section className="box" style={{ marginTop: 20 }} data-standout="open-call" data-component="animated-list"><Empty title="No calls or texts this month" actions={<><Link className="btn teal" href={to("dashboard/numbers")}>{s.activeNumbers ? "Choose who answers" : "Get a number"}</Link>{s.activeNumbers > 0 && <button type="button" className="btn line" onClick={() => call()}>Make a call</button>}</>}><p>{s.activeNumbers ? "Call your number from your own phone to try it. The call shows here a few seconds after it ends." : "Choose a number and customers can call and text it."}</p></Empty></section>}
        <div className="low"><Chart s={s} tz={tz} /><PlanUse s={s} /></div></>;
    }}</Loaded>
  </div>;
}

function Figures({ s }: { s: Summary }) {
  const list: [string, number, string, string?][] = [["Total calls", s.calls.total, "calls"], ["Active numbers", s.activeNumbers, "numbers"], ["Incoming", s.calls.incoming, "calls?show=incoming"], ["Outgoing", s.calls.outgoing, "calls?show=outgoing"], ["Missed", s.calls.missed, "calls?show=missed", s.calls.missed ? "miss" : ""], ["Messages", s.texts, "messages"], ["AI calls", s.calls.ai, "calls?show=ai"], ["AI minutes used", s.usage.aiMinutes, "billing"]];
  return <div className="figs">{list.map(([name, n, path, c]) => <Link key={name} href={to(`dashboard/${path}`)} className={c}>{name}<b className="num">{n.toLocaleString("en-US")}</b></Link>)}</div>;
}

// ----- find a person -------------------------------------------------------------

function Find() {
  const { contacts } = useDash(), [q, setQ] = useState(""), [on, setOn] = useState(false), box = useRef<HTMLInputElement>(null), wrap = useRef<HTMLDivElement>(null);
  useFindKey(box);
  const s = q.trim().toLowerCase(), digits = s.replace(/\D/g, "");
  const hits = s ? (contacts.data?.contacts ?? []).filter((c) => c.name.toLowerCase().includes(s) || (digits.length > 2 && c.e164.includes(digits))).slice(0, 6) : [];
  const move = (e: KeyboardEvent) => {
    if (e.key === "Escape") { setOn(false); box.current?.focus(); return; }
    const by = ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number>)[e.key];
    if (!by) return;
    e.preventDefault();
    const all = [box.current!, ...wrap.current!.querySelectorAll<HTMLElement>(".hits a")], i = all.indexOf(document.activeElement as HTMLInputElement);
    all[Math.max(0, Math.min(all.length - 1, i + by))].focus();
  };
  return <div className="findp" ref={wrap} onKeyDown={move} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOn(false); }}>
    <form role="search" onSubmit={(e) => { e.preventDefault(); wrap.current?.querySelector<HTMLElement>(".hits a")?.click(); }}><label className="seek"><Icon n="seek" /><input ref={box} value={q} placeholder="Find a person or number" aria-label="Find a person or number" autoComplete="off" onFocus={() => setOn(true)} onChange={(e) => { setQ(e.target.value); setOn(true); }} /><kbd>Ctrl K</kbd></label></form>
    {on && s && <div className="hits" role="group" aria-label="Results">{hits.map((c) => <Link key={c.id} href={to(`dashboard/contacts?id=${c.id}`)}><b>{c.name || shown(c.e164)}</b><span className="num">{shown(c.e164)}</span></Link>)}
      {contacts.error && <p>Your contacts did not load, so only calls can be searched.</p>}
      <Link href={to(`dashboard/calls?q=${encodeURIComponent(q.trim())}`)}><b>Search calls for “{q.trim()}”</b></Link></div>}
  </div>;
}

// ----- what callers asked for ------------------------------------------------------

function Requests({ list, calls, changed, aiName }: { list: Ask[]; calls: CallRow[]; changed: () => void; aiName: (id?: string | null) => string }) {
  const { tz, stopped } = useDash(), who = useWho(), { toast } = useSay(), { busy, run } = useDo(), [all, setAll] = useState(false), [confirm, setConfirm] = useState<Ask | null>(null);
  const lineOf = (r: Ask) => calls.find((c) => otherEnd(c) === r.contact_e164)?.numberId ?? null;
  const set = (r: Ask, status: "new" | "done") => run(async () => { await api("me/requests", "PATCH", { id: r.id, status }); changed(); if (status === "done") toast("Marked as done.", () => void set(r, "new")); }, r.id);
  return <section className="box asks"><div className="bh"><h2>Waiting for you</h2><span className="num">{many(list.length, "new request")}</span></div>
    <ul>{(all ? list : list.slice(0, 3)).map((r) => <li key={r.id}>
      <div><b>{r.data.name || who(r.contact_e164)}</b><small>{r.kind === "appointment" ? "Appointment request" : r.kind === "message" ? "Message" : "New lead"}, {when(r.created_at, tz)}</small></div>
      <div>{r.kind === "appointment" && <b>Asked for {asked(r.data.date, r.data.time)}</b>}<p>{[r.data.reason, r.data.message, r.data.details, r.data.address].filter(Boolean).join(". ") || `${aiName(lineOf(r))} wrote down their number. They gave no reason.`}</p></div>
      <div className="acts">{r.kind === "appointment" ? <button type="button" className="btn teal small" onClick={() => setConfirm(r)}>{reachable(r.contact_e164) && !stopped(r.contact_e164) ? "Confirm by text" : "Confirm"}</button> : <Back who={r.contact_e164} from={lineOf(r)} />}
        <Go type="button" className="btn line small" busy={busy === r.id} onClick={() => void set(r, "done")}>Mark as done</Go></div></li>)}</ul>
    {list.length > 3 && <button type="button" className="btn quiet small" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${list.length}`}</button>}
    {confirm && <Confirm r={confirm} from={lineOf(confirm)} close={() => setConfirm(null)} done={(words) => { setConfirm(null); toast(words); changed(); }} />}
  </section>;
}

function Confirm({ r, from, close, done }: { r: Ask; from: string | null; close: () => void; done: (words: string) => void }) {
  const { me, numbers, stopped, contacts } = useDash(), who = useWho(), mine = numbers.data?.numbers ?? [], can = reachable(r.contact_e164) && !stopped(r.contact_e164) && mine.length > 0 && me.connected.phone;
  const name = r.data.name || who(r.contact_e164), first = r.data.name?.split(" ")[0];
  const [line, setLine] = useState(from ?? ""), n = mine.find((x) => x.id === line) ?? mine[0], [bad, setBad] = useState(""), { busy, run } = useDo();
  const [words, setWords] = useState(`Hi${first ? ` ${first}` : ""}, this is ${me.business.name}. You are confirmed for ${asked(r.data.date, r.data.time)}.`);
  const save = (send: boolean) => run(async () => { await api("me/requests", "PATCH", { id: r.id, status: "confirmed", ...(send ? { text: words, numberId: n.id } : {}) }); void contacts.reload(); done(send ? `Confirmed, and ${name} was texted.` : "Confirmed."); }, send ? "text" : "quiet", (e) => { if (!send) return false; setBad(e.message); return true; });
  const go = (e: FormEvent) => { e.preventDefault(); if (!can) return void save(false); if (!words.trim()) return setBad("Write a message first."); setBad(""); void save(true); };
  return <Sheet title={`Confirm ${name}`} onClose={close}><form noValidate onSubmit={go}><p style={{ fontSize: 20 }}>Asked for {asked(r.data.date, r.data.time)}.{r.data.reason ? ` ${r.data.reason}.` : ""}</p>
    {can ? <div className="fg" style={{ marginTop: 16 }}><FromSelect label="Send from" value={n.id} set={setLine} /><Field label="Message" error={bad}><textarea value={words} maxLength={1600} aria-invalid={Boolean(bad)} onChange={(e) => { setWords(e.target.value); setBad(""); }} /><span className="num">{textCount(words)}</span></Field></div>
      : <p className="tell" style={{ marginTop: 16 }}>{stopped(r.contact_e164) ? "They replied STOP, so they cannot be texted. Call them to confirm." : !mine.length ? "You have no number to text from, so let them know yourself." : !me.connected.phone ? "Phone service is not connected yet, so no text can be sent. Let them know yourself." : "They hid their number, so they cannot be texted."}</p>}
    <div className="acts"><Go busy={busy === "text" || (!can && busy === "quiet")} disabled={Boolean(busy)}>{can ? "Send and confirm" : "Confirm without a text"}</Go>{can && <Go type="button" className="btn line" busy={busy === "quiet"} disabled={Boolean(busy)} onClick={() => void save(false)}>Confirm without a text</Go>}</div></form></Sheet>;
}

// ----- the list and what is open ------------------------------------------------------

function Activity({ r, on, pick, detail, aiName }: { r: Recent; on: boolean; pick: () => void; detail?: CallRow; aiName: (id?: string | null) => string }) {
  const { tz } = useDash(), who = useWho();
  const words = r.kind === "text" ? `${r.direction === "incoming" ? "" : r.status === "failed" ? "Not delivered: " : "You: "}“${r.body || "Picture"}”` : `${told(detail ?? r, aiName(detail?.numberId))}${r.status === "completed" && r.secs ? `, ${length(r.secs)}` : ""}`;
  return <li><button type="button" aria-current={on || undefined} onClick={pick}><Mini kind={r.kind === "text" ? "text" : markOf(r)} /><span style={{ color: "inherit" }}><b className="num">{who(r.who)}</b><span>{words}</span></span><time className="num" dateTime={r.at}>{when(r.at, tz)}</time></button></li>;
}

function OpenCall({ r, c, aiName, failed, retry }: { r: RecentCall; c?: CallRow; aiName: (id?: string | null) => string; failed: boolean; retry: () => void }) {
  const { tz, me, lineName } = useDash(), who = useWho(), name = who(r.who), ai = aiName(c?.numberId), caller = name.startsWith("(") || name === "Hidden number" ? "Caller" : name.split(" ")[0];
  return <><div className="rec-top"><div><h2 className="num">{name}</h2><p className="num">{name === shown(r.who) ? "" : `${shown(r.who)}, `}{when(r.at, tz) === clock(r.at, tz) ? "" : `${day(r.at, tz)} `}{clock(r.at, tz)}{r.secs ? `, ${length(r.secs)}` : ""}. {told(c ?? r, ai)}{c?.numberId ? ` on ${lineName(c.numberId)}` : ""}.</p></div><div className="acts"><Back who={r.who} from={c?.numberId ?? null} first="btn line small" /></div></div>
    {r.hasRecording && !r.voicemail && <Recording src={`/api/business-phone/me/calls/${r.id}/recording`} secs={r.secs} />}
    {r.voicemail && <p className="hush">They left a message. <Link href={to(`dashboard/voicemail?open=${r.id}`)}>Listen in Voicemail</Link></p>}
    {!r.hasRecording && r.status === "completed" && <p className="hush">There is no recording of this call.{!me.business.settings.recordCalls && <> Recording is off. <Link href={to("dashboard/settings")}>Recording settings</Link></>}</p>}
    {c?.transcript.length ? <Words lines={c.transcript} ai={ai} caller={caller} /> : null}
    {failed && !c && <p className="hush">The conversation did not load. <button type="button" className="btn quiet small" onClick={retry}>Try again</button></p>}
    {r.summary && <div className="sum"><b>{ai === "Your receptionist" ? "Summary" : `${ai}’s summary`}</b><p>{r.summary}</p></div>}
    <p className="go"><Link href={to(`dashboard/calls?open=${r.id}`)}>Open in Calls</Link></p></>;
}

function OpenText({ r }: { r: RecentText }) {
  const { tz, text, call } = useDash(), who = useWho(), name = who(r.who);
  return <><div className="rec-top"><div><h2 className="num">{name}</h2><p className="num">{name === shown(r.who) ? "" : `${shown(r.who)}, `}{day(r.at, tz)} {clock(r.at, tz)}. {r.direction === "incoming" ? "They texted you." : r.status === "failed" ? "Your text was not delivered." : "You texted them."}</p></div><div className="acts"><button type="button" className="btn line small" onClick={() => call(r.who)}>Call</button><button type="button" className="btn line small" onClick={() => text(r.who)}>{r.direction === "incoming" ? "Reply" : "Text again"}</button></div></div>
    <div className="talk"><p className={`bub ${r.direction === "incoming" ? "them" : "me"}`}>{r.body || "Picture"}{r.body.length === 120 ? "…" : ""}</p></div>
    <p className="go"><Link href={to(`dashboard/messages?with=${encodeURIComponent(r.who)}`)}>Open the conversation</Link></p></>;
}

// ----- the month -------------------------------------------------------------------------

function Chart({ s, tz }: { s: Summary; tz: string }) {
  const { days, today, month, sums } = useMemo(() => {
    const today = dayKey(new Date(), tz), keys = s.timeline.map((c) => dayKey(c.at, tz)), first = s.since.slice(0, 10), [y, m] = first.split("-").map(Number);
    const all = Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${first.slice(0, 8)}${String(i + 1).padStart(2, "0")}`);
    // The month starts at midnight UTC, so an evening call can belong to the day before it here.
    const early = [...new Set([...keys, today])].filter((k) => k < first).sort(), days = [...early, ...all].map((key) => ({ key, team: 0, ai: 0, missed: 0 })), at = new Map(days.map((d) => [d.key, d]));
    s.timeline.forEach((c, i) => { const d = at.get(keys[i]); if (d) d[c.missed ? "missed" : c.ai ? "ai" : "team"]++; });
    const sum = (k: "team" | "ai" | "missed") => days.reduce((n, d) => n + d[k], 0);
    return { days, today, month: new Date(`${first}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }), sums: { team: sum("team"), ai: sum("ai"), missed: sum("missed") } };
  }, [s, tz]);
  const last = Math.max(0, days.findIndex((d) => d.key === today)), [now, setNow] = useState(-1), i = now < 0 ? last : Math.min(now, last), d = days[i], top = Math.max(1, ...days.map((x) => x.team + x.ai + x.missed));
  const label = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }), read = `${label(d.key)}: ${many(d.team + d.ai + d.missed, "call")}, ${d.ai} by the receptionist, ${d.missed} missed`;
  const point = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setNow(Math.max(0, Math.min(last, Math.floor(((e.clientX - r.left) / r.width) * days.length)))); };
  const key = (e: KeyboardEvent) => { const to = ({ ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: last } as Record<string, number>)[e.key]; if (to !== undefined) { e.preventDefault(); setNow(Math.max(0, Math.min(last, to))); } };
  const marks = [0, 9, 19, days.length - 1];
  return <section className="box"><h2>Calls each day in {month}</h2><p className="read num">{read}</p>
    <div className="chart" role="slider" tabIndex={0} aria-label={`Calls each day in ${month}. Use the arrow keys to read a day.`} aria-valuemin={1} aria-valuemax={last + 1} aria-valuenow={i + 1} aria-valuetext={read} onPointerMove={point} onPointerDown={point} onKeyDown={key}>
      {days.map((x, j) => <div key={x.key} className={j === i ? "on" : ""}>{([["missed", 3], ["ai", 2], ["team", 1]] as const).map(([k, c]) => x[k] > 0 && <i key={k} className={`s${c}`} style={{ height: `${(x[k] / top) * 94}%` }} />)}</div>)}</div>
    <div className="xax num">{marks.map((m) => <span key={m}>{Number(days[m].key.slice(8))}</span>)}</div>
    <div className="key num"><span><i className="s1" />You and your team {sums.team}</span><span><i className="s2" />Receptionist {sums.ai}</span><span><i className="s3" />Missed {sums.missed}</span></div></section>;
}

function PlanUse({ s }: { s: Summary }) {
  const { me } = useDash(), l = s.limits, u = s.usage, own = me.business.house;
  const rows: [string, number, number, boolean?][] = [["Call minutes", u.callMinutes, l?.callMinutes ?? 0], ["Texts", u.texts, l?.texts ?? 0], ["AI minutes", u.aiMinutes, l?.aiMinutes ?? 0, !own && !l?.ai && !u.aiMinutes], ["Numbers", s.activeNumbers, l?.numbers ?? 0]];
  return <section className="box"><div className="bh"><h2>This month on your plan</h2><Link href={to("dashboard/billing")}>Billing</Link></div>
    <p className="read">{own ? "Your own account, with no limits" : l ? me.plan?.name ?? "Your plan" : "You have no plan running"}. Counted since {date(u.since, me.business.settings.timezone)}.</p>
    {rows.filter((r) => !r[3]).map(([name, used, of]) => (own || !l ? <div key={name} className="meter"><p>{name}<span className="num">{used.toLocaleString("en-US")}</span></p></div> : <Meter key={name} name={name} used={used} of={of} />))}
    {!own && !l && <p style={{ marginTop: 18 }}><Link className="btn teal small" href={to(me.subscription ? "dashboard/billing" : "get-started")}>Choose a plan</Link></p>}</section>;
}
