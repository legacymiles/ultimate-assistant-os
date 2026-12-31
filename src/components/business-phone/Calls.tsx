"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { to } from "@/lib/business-phone/brand";
import { localTime } from "@/lib/business-phone/routing";
import { useApi } from "./api";
import { Back, Words } from "./CallBits";
import { markOf, otherEnd, shown, told, useCallLog, useDesk, useFindKey, useWho, type CallRow } from "./callLog";
import { useDash } from "./Dash";
import { clock, day, dayKey, length, many } from "./format";
import { Icon, Mini } from "./icons";
import { calm, CORAL, fit, INK, osc, TEAL } from "./line";
import { Empty, Go, Loaded, Tabs } from "./ui";
import { Recording } from "./Voice";
import "./css/calls.css";

type Show = "" | "incoming" | "outgoing" | "missed" | "ai";
const SHOWS: Show[] = ["", "incoming", "outgoing", "missed", "ai"];
const NAMES: Record<Show, string> = { "": "All", incoming: "Incoming", outgoing: "Outgoing", missed: "Missed", ai: "AI" };
interface Month { calls: { total: number; missed: number; incoming: number; outgoing: number } }

export function Calls() {
  const { call, numbers, tz, lineName } = useDash(), path = usePathname(), sp = useSearchParams(), month = useApi<Month>("me/overview", 60), { aiName } = useDesk();
  const show = SHOWS.find((s) => s === sp.get("show")) ?? "", number = sp.get("number") ?? "", q = sp.get("q") ?? "", asked = sp.get("open") ?? sp.get("call");
  const log = useCallLog({ show, number, q }), calls = useMemo(() => log.data?.calls ?? [], [log.data]);
  const [typed, setTyped] = useState(q), [auto, setAuto] = useState<string | null>(null), [dayAt, setDay] = useState(""), box = useRef<HTMLInputElement>(null), went = useRef("");
  useFindKey(box);
  const url = useCallback((change: Record<string, string>) => {
    const p = new URLSearchParams(location.search);
    if ("open" in change) p.delete("call");
    for (const [k, v] of Object.entries(change)) if (v) p.set(k, v); else p.delete(k);
    window.history.replaceState(null, "", `${path}${p.size ? `?${p}` : ""}`);
  }, [path]);
  // Typing waits a moment before it searches.
  useEffect(() => { const t = setTimeout(() => { if (typed.trim() !== (new URLSearchParams(location.search).get("q") ?? "")) { setAuto(""); url({ q: typed.trim(), open: "" }); } }, 300); return () => clearTimeout(t); }, [typed, url]);
  // The newest call is open to begin with, except on a phone, where it would push the list off the screen.
  useEffect(() => { if (auto === null && log.data) setAuto(!show && !q && !number && innerWidth > 760 ? log.data.calls[0]?.id ?? "" : ""); }, [auto, log.data, show, q, number]);
  const openId = asked ?? auto ?? "", open = calls.find((c) => c.id === openId);
  const days = useMemo(() => { const m = new Map<string, CallRow[]>(); calls.forEach((c) => { const k = dayKey(c.at, tz); m.set(k, [...(m.get(k) ?? []), c]); }); return [...m]; }, [calls, tz]);
  const di = Math.max(0, days.findIndex(([k]) => k === (dayAt || (open ? dayKey(open.at, tz) : "")))), more = Boolean(log.data?.more), partial = more && di === days.length - 1;
  const { older, olderBusy } = log, tried = useRef("");
  // The oldest day in hand may be cut short by the page size, so finish it before counting it.
  useEffect(() => { const k = `${log.data?.cut}`; if (partial && dayAt && !olderBusy && tried.current !== k) { tried.current = k; void older(); } }, [partial, dayAt, olderBusy, older, log.data?.cut]);
  const pick = (id: string, jump: boolean) => {
    const c = calls.find((x) => x.id === id), next = id === openId && !jump ? "" : id;
    setAuto(""); url({ open: next }); went.current = id;
    if (c && next) setDay(dayKey(c.at, tz));
    if (jump) requestAnimationFrame(() => requestAnimationFrame(() => { const r = document.getElementById(`c-${id}`); r?.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" }); r?.querySelector("button")?.focus({ preventScroll: true }); }));
  };
  // A link to one call brings it into view, once.
  useEffect(() => { if (asked && open && went.current !== asked) { went.current = asked; document.getElementById(`c-${asked}`)?.scrollIntoView({ block: "center" }); } }, [asked, open]);
  const clear = () => { setTyped(""); setAuto(""); setDay(""); url({ show: "", number: "", q: "", open: "" }); };
  const filtered = Boolean(show || number || q), m = month.data?.calls, mine = numbers.data?.numbers ?? [];
  return <div className="pg-calls">
    <div className="dbar"><h1>Calls<small className="num">{m ? `${m.total.toLocaleString("en-US")} this month. ${m.incoming} in, ${m.outgoing} out, ${m.missed} missed.` : "Every call in and out shows here."}</small></h1><button type="button" className="btn teal small" onClick={() => call()}>Make a call</button></div>
    {days[di] && <section className="day" data-standout="day-line" data-component="timeline" aria-label="The day on one line"><div className="dh"><h2>{day(days[di][1][0].at, tz)}<small className="num">{partial ? "Loading the rest of the day" : tally(days[di][1], show)}</small></h2>
      <div className="acts"><button type="button" className="btn line small" disabled={di >= days.length - 1 && !more} aria-busy={olderBusy || undefined} onClick={() => { if (days[di + 1]) setDay(days[di + 1][0]); else void older(); }}>Day before</button><button type="button" className="btn line small" disabled={di === 0} onClick={() => setDay(days[di - 1][0])}>Day after</button></div></div>
      <DayLine key={days[di][0]} calls={days[di][1]} tz={tz} open={openId} pick={(id) => pick(id, true)} aiName={aiName} /></section>}
    {(filtered || calls.length > 0 || log.error) && <div className="tools"><Tabs label="Show" list={SHOWS.map((s) => [s, NAMES[s]])} now={show} pick={(s) => { setAuto(""); setDay(""); url({ show: s, open: "" }); }} />
      {(mine.length > 1 || number) && <select className="in-f line-f" aria-label="Which number" value={number} onChange={(e) => { setAuto(""); setDay(""); url({ number: e.target.value, open: "" }); }}><option value="">All numbers</option>{mine.map((n) => <option key={n.id} value={n.id}>{n.label ? `${n.label}, ` : ""}{shown(n.e164)}</option>)}{number && !mine.some((n) => n.id === number) && <option value={number}>{lineName(number)}</option>}</select>}
      <label className="seek"><Icon n="seek" /><input ref={box} type="search" value={typed} placeholder="Find a person or number" aria-label="Find a person or number" onChange={(e) => setTyped(e.target.value)} /><kbd>Ctrl K</kbd></label></div>}
    {asked && log.data && !open && <div className="tell" style={{ marginBottom: 16 }}><span>{more ? "That call is further back than the calls shown here." : "That call is not in this list."}</span>{more ? <Go type="button" className="btn line small" busy={olderBusy} onClick={() => void older()}>Load older calls</Go> : <button type="button" className="btn line small" onClick={clear}>Show all calls</button>}</div>}
    <Loaded from={log} rows={4}>{(d) => <>{d.calls.length ? <div className="log" data-component={days.length ? undefined : "accordion"}>{days.map(([k, list]) => <div key={k}><h2>{longDay(list[0].at, tz)}</h2>{list.map((c) => <Row key={c.id} c={c} open={c.id === openId} toggle={() => pick(c.id, false)} ai={aiName(c.numberId)} />)}</div>)}</div>
      : filtered ? <div className="empty" data-standout="day-line" data-component="timeline"><p>{more ? "No match in the newest calls" : "No calls match"}{q ? ` for “${q}”` : ""}{show ? ` in ${NAMES[show]}` : ""}{number ? ` on ${lineName(number)}` : ""}.</p><button type="button" className="btn line small" onClick={clear}>Show all calls</button></div>
        : <div data-standout="day-line" data-component="timeline"><Empty title="No calls yet" actions={<><Link className="btn teal" href={to("dashboard/numbers")}>{mine.length ? "Choose who answers" : "Get a number"}</Link>{mine.length > 0 && <button type="button" className="btn line" onClick={() => call()}>Make a call</button>}</>}><p>{mine.length ? <>Call <span className="num">{shown(mine[0].e164)}</span> from your own phone to try it. The call shows here a few seconds after it ends.</> : "Choose a number and customers can call it."}</p></Empty></div>}
      {(d.calls.length > 0 || d.more) && <div className="more"><span className="num">{d.more ? `The newest ${many(d.calls.length, "call")}${filtered ? " that match" : ""}.` : filtered ? `${many(d.calls.length, "call")} in all.` : "That is every call so far."}</span>{d.more && <Go type="button" className="btn line small" busy={olderBusy} onClick={() => void older()}>Load older calls</Go>}</div>}</>}</Loaded>
  </div>;
}

const longDay = (iso: string, tz: string) => { const d = day(iso, tz), full = new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: tz }); return d === "Today" || d === "Yesterday" ? `${d}, ${full}` : full; };
const isMissed = (c: CallRow) => c.direction === "incoming" && (c.status === "missed" || c.status === "voicemail");
const tally = (l: CallRow[], show: Show) => { const ai = l.filter((c) => c.handledBy === "ai").length, miss = l.filter(isMissed).length; return show ? many(l.length, `${show === "ai" ? "AI" : show} call`) : `${many(l.length, "call")}, ${ai} by the receptionist, ${miss} missed`; };

/** One day drawn as one line: a burst where each call was. */
function DayLine({ calls, tz, open, pick, aiName }: { calls: CallRow[]; tz: string; open: string; pick: (id: string) => void; aiName: (id: string | null) => string }) {
  const cv = useRef<HTMLCanvasElement>(null), track = useRef<HTMLDivElement>(null), who = useWho();
  const { spots, hours } = useMemo(() => {
    const at = calls.map((c) => ({ c, h: localTime(new Date(c.at), tz).minute / 60 })), lo = Math.min(7, ...at.map((x) => Math.floor(x.h - 0.4))), hi = Math.max(19, ...at.map((x) => Math.ceil(x.h + 0.4))), x = (h: number) => ((h - lo) / (hi - lo)) * 94 + 3;
    return { spots: at.map(({ c, h }) => ({ c, x: x(h) })), hours: Array.from({ length: 13 }, (_, i) => i * 2).filter((h) => h > lo && h < hi).map((h) => ({ h, x: x(h) })) };
  }, [calls, tz]);
  useEffect(() => {
    const el = cv.current!; let raf = 0; const t0 = performance.now(), still = calm();
    const draw = (now: number) => {
      const w = el.clientWidth, h = el.clientHeight, g = fit(el, w, h, 2);
      if (!g) return;
      const k = still ? 1 : Math.min(1, (now - t0) / 900), end = w * k, B = spots.map(({ c, x }) => ({ c, x: (x / 100) * w, miss: isMissed(c), r: isMissed(c) ? 13 : Math.min(23, 13 + c.secs / 14) }));
      for (const [lag, lw, al] of [[9, 1.5, 0.3], [0, 3.4, 1]]) {
        g.lineWidth = lw; g.globalAlpha = al; let col = "", y = h / 2;
        for (let i = 0; i <= end; i += 1.5) {
          const b = B.find((q) => Math.abs(i - q.x) <= q.r), u = b ? (i - b.x + b.r) / (2 * b.r) : 0, amp = b ? (b.miss ? 0.17 : 0.24 + Math.min(0.2, b.c.secs / 600)) : 0, c = b ? (b.miss ? CORAL : b.c.handledBy === "ai" ? TEAL : INK) : INK;
          y = h / 2 + Math.max(-0.46, Math.min(0.46, amp * Math.sin(Math.PI * u) * osc(i - lag, 0, b?.miss ? 0.62 : 0.3) * 1.15)) * h;
          if (c !== col) { if (col) { g.lineTo(i, y); g.stroke(); } g.beginPath(); g.moveTo(i, y); g.strokeStyle = col = c; } else g.lineTo(i, y);
        }
        if (col) g.stroke();
      }
      g.globalAlpha = 1;
      if (k < 1) raf = requestAnimationFrame(draw);
    };
    const size = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }); size.observe(el);
    return () => { cancelAnimationFrame(raf); size.disconnect(); };
  }, [spots]);
  useEffect(() => { const t = track.current!, s = spots.find((x) => x.c.id === open) ?? spots[0]; if (s && t.scrollWidth > t.clientWidth) t.scrollLeft = (s.x / 100) * t.scrollWidth - t.clientWidth / 2; }, [spots, open]);
  return <div className="track" ref={track}><div><canvas ref={cv} aria-hidden="true" />{spots.map(({ c, x }) => { const say = `${clock(c.at, tz)}, ${who(otherEnd(c))}`; return <button key={c.id} type="button" style={{ left: `${x}%` }} aria-label={`${say}, ${told(c, aiName(c.numberId))}`} title={say} aria-current={c.id === open || undefined} onClick={() => pick(c.id)} />; })}{hours.map(({ h, x }) => <span key={h} className="num" style={{ left: `${x}%` }}>{h % 12 || 12} {h < 12 ? "AM" : "PM"}</span>)}</div></div>;
}

function Row({ c, open, toggle, ai }: { c: CallRow; open: boolean; toggle: () => void; ai: string }) {
  const { tz, lineName } = useDash(), who = useWho();
  return <div className={`row ${isMissed(c) && !c.voicemail ? "k-miss" : ""}`} id={`c-${c.id}`}><button type="button" aria-expanded={open} onClick={toggle}><Mini kind={markOf(c)} /><b className="num">{who(otherEnd(c))}</b><span className="d">{c.summary && c.handledBy === "ai" ? c.summary : told(c, ai)}</span><span className="ln">{lineName(c.numberId)}</span><time className="num" dateTime={c.at}>{clock(c.at, tz)}</time><span className="s num">{c.secs ? length(c.secs) : ""}</span></button>{open && <Opened c={c} ai={ai} />}</div>;
}

function Opened({ c, ai }: { c: CallRow; ai: string }) {
  const { me, tz, numbers, lineName } = useDash(), who = useWho(), other = otherEnd(c), name = who(other), line = numbers.data?.numbers.find((n) => n.id === c.numberId), out = c.direction === "outgoing", isAi = c.handledBy === "ai";
  const caller = name.startsWith("(") || name === "Hidden number" ? "Caller" : name.split(" ")[0], fresh = Date.now() - Date.parse(c.at) < 15 * 60_000 + c.secs * 1000, talked = c.status === "completed";
  const acts = <div className="acts"><Back who={other} from={c.numberId} /></div>, off = !me.business.settings.recordCalls;
  return <div className="open"><div>
    {!isAi && <p className="sumx" style={{ marginBottom: 12 }}>{told(c, ai)}{c.secs ? `, ${length(c.secs)}` : ""}.</p>}
    {c.voicemail ? <div className="hush"><p>They left a message on {lineName(c.numberId)} at {clock(c.at, tz)}.</p><div className="acts" style={{ marginBottom: 0 }}><Link className="btn line small" href={to(`dashboard/voicemail?open=${c.id}`)}>Listen in Voicemail</Link></div></div>
      : c.hasRecording ? <Recording src={`/api/business-phone/me/calls/${c.id}/recording`} secs={c.secs} />
        : talked && <div className="hush"><p>{off ? <>Recording is off, so there is nothing to play. When it is on, callers are told. <Link href={to("dashboard/settings")}>Recording settings</Link></> : fresh ? "The recording shows here a few minutes after the call ends." : "This call was not recorded, so there is nothing to play."}</p></div>}
    {c.transcript.length > 0 ? <Words lines={c.transcript} ai={ai} caller={caller} /> : talked && <p className="note">{isAi ? "There is no written conversation for this call." : "Calls your team answers are not written out. Only the receptionist’s calls have a transcript."}</p>}
    {!isAi && acts}</div>
    <div>{isAi && <><h3>{ai === "Your receptionist" ? "Summary" : `${ai}’s summary`}</h3><p className="sumx">{c.summary || (fresh ? "The summary shows here a minute after the call ends." : "There is no summary for this call.")}</p>{acts}</>}
      <dl className="facts num" style={isAi ? undefined : { border: 0, paddingTop: 4 }}><dt>Number</dt><dd>{shown(other)}</dd><dt>{out ? "Called from" : "Called"}</dt><dd>{line ? <Link href={to(`dashboard/numbers/${line.id}`)}>{line.label ? `${line.label}, ` : ""}{shown(line.e164)}</Link> : `${shown(out ? c.from : c.to)}, no longer yours`}</dd>{c.aiSecs > 0 && <><dt>AI time</dt><dd>{length(c.aiSecs)}</dd></>}{c.textBack && <><dt>Text</dt><dd>{c.textBack === "sent" ? "Your missed-call text was sent." : `Your missed-call text was not sent. ${c.textBack}`}</dd></>}</dl>
      {/\d{7}/.test(other) && <p className="also"><Link className="btn quiet small" href={to(`dashboard/contacts?q=${encodeURIComponent(other)}`)}>Open contact</Link><Link className="btn quiet small" href={to(`dashboard/messages?with=${encodeURIComponent(other)}`)}>See texts</Link></p>}</div></div>;
}
