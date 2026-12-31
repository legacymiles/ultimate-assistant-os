"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { admin } from "@/lib/business-phone/brand";
import { useApi } from "./api";
import { clock, when } from "./format";
import { cap, exact, Ready, Seek, useBusiness, useStill, type LogRow } from "./AdminParts";
import { calm, CORAL, osc, TEAL } from "./line";
import { Empty, Li, St, Tabs } from "./ui";
import "./css/admin-logs.css";

interface Event { id: string; provider: "telnyx" | "stripe"; type: string; status: "processing" | "done" | "failed" | "ignored"; attempts: number; error: string | null; tenant_id: string | null; received_at: string; updated_at: string }
type Kind = ["" | "warn" | "bad" | "off", string];
const EV: Record<Event["status"], Kind> = { failed: ["bad", "Failed"], processing: ["warn", "Working"], done: ["", "Done"], ignored: ["off", "Not ours"] };
const LV: Record<LogRow["level"], Kind> = { error: ["bad", "Error"], warn: ["warn", "Warning"], info: ["", "Info"] };
const FROM = { telnyx: "Telnyx", stripe: "Stripe" }, DAY = 864e5;

/** The last day as one line: every event is a beat, a failed one is a tall coral spike. */
function Beat({ all, sel, pick }: { all: Event[]; sel?: Event; pick: (e: Event) => void }) {
  const [now, setNow] = useState(() => Date.now()), [over, setOver] = useState<Event | null>(null), xs = useRef<number[]>([]);
  useEffect(() => setNow(Date.now()), [all]);
  // The server sends the newest 300. On a busy day the line starts at the oldest of those.
  const oldest = all.length >= 300 ? Date.parse(all[all.length - 1].received_at) : 0, from = Math.max(now - DAY, oldest), evs = all.filter((e) => Date.parse(e.received_at) >= from), failed = evs.filter((e) => e.status === "failed").length, say = over ?? (sel && evs.includes(sel) ? sel : null);
  const cv = useStill((g, w, h) => {
    const X = (e: Event) => 12 + ((Date.parse(e.received_at) - from) / Math.max(1, now - from)) * (w - 24), m = h / 2; xs.current = evs.map(X);
    const loud = (x: number) => { let v = 0; for (const e of xs.current) v += Math.exp(-(((x - e) / (w / 210)) ** 2)); return Math.min(1, v * 0.62); };
    if (sel && evs.includes(sel)) { g.fillStyle = "#e3f24f"; g.beginPath(); g.roundRect(X(sel) - 13, 2, 26, h - 4, 13); g.fill(); }
    g.lineWidth = w < 600 ? 2 : 3; g.strokeStyle = TEAL; g.beginPath(); for (let x = 4; x <= w - 4; x += 1.2) g.lineTo(x, m + h * 0.3 * loud(x) * osc(x, 0, 0.55)); g.stroke();
    evs.forEach((e, i) => { if (e.status !== "failed") return; const spike = () => { g.beginPath(); for (const [q, y] of [[-13, 0], [-7, -0.16], [-3, 0.36], [3, -0.44], [8, 0.18], [13, 0]]) g.lineTo(xs.current[i] + q, m + y * h); g.stroke(); }; g.strokeStyle = sel === e ? "#e3f24f" : "#fff"; g.lineWidth = 10; spike(); g.strokeStyle = CORAL; g.lineWidth = 4; spike(); });
  });
  const near = (x: number) => { let best: Event | null = null, d = Infinity; evs.forEach((e, i) => { const k = Math.abs(xs.current[i] - x) - (e.status === "failed" ? 8 : 0); if (k < d) { d = k; best = e; } }); return best as Event | null; };
  const i = sel ? evs.indexOf(sel) : -1, step = (to: number) => { const e = evs[Math.max(0, Math.min(evs.length - 1, to))]; if (e) pick(e); };
  return <section className="box beat" data-standout="event-line"><div className="bh"><h2>{oldest > now - DAY ? "The newest 300 events" : "The last 24 hours"}</h2><div className="key" style={{ margin: 0 }}><span>{evs.length} events</span><span><i className="s3" />{failed} failed</span></div></div>
    <p className="read" aria-live="polite">{say ? `${clock(say.received_at)}, ${say.type}: ${EV[say.status][1].toLowerCase()}` : evs.length ? "Press a beat to read it." : "Nothing came in."}</p>
    <canvas ref={cv} tabIndex={evs.length ? 0 : -1} role="slider" aria-label="Events on the line. Use the arrow keys to move through them." aria-valuemin={0} aria-valuemax={Math.max(0, evs.length - 1)} aria-valuenow={Math.max(0, evs.length - 1 - i)} aria-valuetext={say ? `${say.type}, ${clock(say.received_at)}` : "None chosen"}
      onClick={(e) => { const x = near(e.clientX - e.currentTarget.getBoundingClientRect().left); if (x) pick(x); }} onPointerMove={(e) => setOver(near(e.clientX - e.currentTarget.getBoundingClientRect().left))} onPointerLeave={() => setOver(null)}
      onKeyDown={(e) => { const by = ({ ArrowLeft: 1, ArrowRight: -1 } as Record<string, number>)[e.key]; if (by) { e.preventDefault(); step(i < 0 ? 0 : i + by); } }} />
    <div className="xax num">{[0, 1, 2, 3, 4].map((k) => <span key={k}>{k === 4 ? "Now" : clock(new Date(from + ((now - from) * k) / 4).toISOString())}</span>)}</div></section>;
}

const NOTE = (e: Event) => ({
  failed: e.provider === "telnyx" ? "Telnyx sends a failed event again by itself a few times, and repeats never count twice. If it stays failed, open the event at Telnyx and send it once more." : "Stripe sends a failed event again by itself for up to 3 days, and repeats never count twice. You can also resend it from the event’s page at Stripe.",
  processing: "Being worked right now. If that stops halfway, the event is asked for again.", done: e.attempts > 1 ? `Worked on try ${e.attempts}. Repeats never count twice.` : "Worked the first time.", ignored: `This event belongs to something else in your ${FROM[e.provider]} account, so nothing was done.`,
})[e.status];
const FIX: Record<string, [string, string]> = { numbers: ["numbers", "See the orders"], setup: ["connections", "Open connections"], webhooks: ["logs", "See the events"], billing: ["customers", "Open customers"], calls: ["connections", "Check connections"], texts: ["connections", "Check connections"], receptionist: ["connections", "Check connections"] };

export function AdminLogs() {
  const logs = useSearchParams().get("view") === "log", biz = useBusiness(), [f, setF] = useState("all"), [src, setSrc] = useState(""), [q, setQ] = useState(""), [chosen, setChosen] = useState(""), [lim, setLim] = useState(14), det = useRef<HTMLElement>(null);
  const base = logs ? "admin?view=logs" : "admin?view=webhooks", all = useApi<{ logs?: LogRow[]; events?: Event[] }>(base, 30);
  // One state asks the server, so an old failure is found behind 300 newer events.
  const some = useApi<{ logs?: LogRow[]; events?: Event[] }>(f === "all" ? null : `${base}&${logs ? "level" : "status"}=${f}`, 30), from = f === "all" ? all : some;
  const swap = (v: "hooks" | "log") => { setF("all"); setSrc(""); setQ(""); setChosen(""); setLim(14); window.history.replaceState(null, "", v === "log" ? "?view=log" : window.location.pathname); };
  const name = (id: string | null) => (id ? biz.data?.customers.find((c) => c.id === id)?.name ?? "" : "");
  const pick = (id: string) => { setChosen(id); if (innerWidth < 1000) requestAnimationFrame(() => (document.getElementById(`ev-${id}`) ?? det.current)?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" })); };
  const clear = () => { setF("all"); setSrc(""); setQ(""); };
  return <div className="pg-admin-logs"><div className="dbar"><h1>Logs and webhooks<small>What Telnyx and Stripe told this site, and what the site did about it.</small></h1><Tabs label="Which log" now={logs ? "log" : "hooks"} pick={swap} list={[["hooks", "Webhooks"], ["log", "System log"]]} /></div>
    <Ready from={all}>{(a) => {
      const events = a.events ?? [], rows = a.logs ?? [], total = logs ? rows.length : events.length, say = (id: string | null) => name(id);
      if (!total) return <section className="box" data-standout="event-line" data-component="animated-list"><Empty title="Nothing has come in yet" actions={<Link className="btn teal" href={admin("connections")}>Check connections</Link>}><p>{logs ? "Problems and changes are written here as they happen." : "The first call, text or payment shows up here. If you expected one, check that Telnyx and Stripe have this site’s address."}</p></Empty></section>;
      const M: Record<string, Kind> = logs ? LV : EV, stateOf = (x: Event | LogRow) => ("level" in x ? x.level : x.status), s = q.trim().toLowerCase();
      const list: (Event | LogRow)[] = (from.data ? (logs ? from.data.logs : from.data.events) : null) ?? [];
      const hits = list.filter((x) => (!src || ("level" in x ? x.area : x.provider) === src) && (!s || ("level" in x ? `${x.message} ${x.area} ${say(x.tenant_id)}` : `${x.type} ${x.error ?? ""} ${x.id} ${say(x.tenant_id)}`).toLowerCase().includes(s)));
      const both: (Event | LogRow)[] = logs ? rows : events, bad = logs ? "error" : "failed", x = [...list, ...both].find((e) => e.id === chosen) ?? hits.find((e) => stateOf(e) === bad) ?? hits[0], count = (k: string) => both.filter((e) => stateOf(e) === k).length;
      const areas = logs ? [["", "Every area"], ...[...new Set(rows.map((l) => l.area))].map((v) => [v, cap(v)])] : [["", "Telnyx and Stripe"], ["telnyx", "Telnyx only"], ["stripe", "Stripe only"]];
      const detail = !x ? <p>Choose a line to see the details.</p> : "level" in x ? <><St kind={LV[x.level][0]}>{LV[x.level][1]}</St><h2 style={{ fontSize: 22, lineHeight: 1.3 }}>{x.message}</h2><Li a="When" b={exact(x.at)} /><Li a="Area" b={cap(x.area)} /><Li a="Customer" b={say(x.tenant_id) || (x.tenant_id ? "No longer here" : "None")} /><div className="acts">{x.tenant_id && <Link className="btn line small" href={admin(`customers?c=${x.tenant_id}`)}>Open customer</Link>}{FIX[x.area] && (x.area === "webhooks" ? <button type="button" className="btn line small" onClick={() => swap("hooks")}>See the events</button> : <Link className="btn line small" href={admin(FIX[x.area][0])}>{FIX[x.area][1]}</Link>)}</div></>
            : <><St kind={EV[x.status][0]}>{EV[x.status][1]}</St><h2>{x.type}</h2>{x.error && <div className="tell bad"><span>{x.error}</span></div>}<Li a="From" b={FROM[x.provider]} /><Li a="Customer" b={say(x.tenant_id) || "Not matched"} /><Li a="First received" b={exact(x.received_at)} /><Li a="Last tried" b={exact(x.updated_at)} /><Li a="Tries" b={x.attempts} /><Li a="Event id" b={x.id.replace(/^(telnyx|stripe):/, "")} /><div className="tell"><span>{NOTE(x)}</span></div>
              <div className="acts">{x.tenant_id && <Link className="btn line small" href={admin(`customers?c=${x.tenant_id}`)}>Open customer</Link>}<a className="btn line small" href={x.provider === "stripe" ? `https://dashboard.stripe.com/events/${encodeURIComponent(x.id.replace(/^stripe:/, ""))}` : "https://portal.telnyx.com/"} target="_blank" rel="noopener">Open {FROM[x.provider]}</a></div></>;
      // On a phone the details open under the line that was pressed, when that line is on the screen.
      const inline = Boolean(x && hits.slice(0, lim).includes(x));
      return <>{!logs && <Beat all={events} sel={x && !("level" in x) ? events.find((e) => e.id === x.id) : undefined} pick={(e) => pick(e.id)} />}
        <div className="tools" data-standout={logs ? "log-line" : undefined} style={{ margin: `${logs ? 0 : 20}px 0 0` }}><Tabs label="Show" now={f} pick={(v) => { setF(v); setLim(14); setChosen(""); }} list={[["all", `All ${total >= 300 ? "300+" : total}`], ...Object.entries(M).map(([k, [, n]]): [string, string] => [k, `${n} ${count(k)}`])]} /><select className="sel" aria-label="Where from" style={{ marginLeft: "auto" }} value={src} onChange={(e) => setSrc(e.target.value)}>{areas.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select><Seek value={q} set={setQ} hint={logs ? "Words or customer" : "Event, words or customer"} label="Search" /></div>
        <div className="two2" style={{ marginTop: 14 }}><section className="box"><Ready from={from} rows={2}>{() => hits.length ? <><ul className="ev" data-component="animated-list">{hits.slice(0, lim).map((e) => <li key={e.id} id={`ev-${e.id}`}><button type="button" aria-current={e.id === x?.id} onClick={() => pick(e.id)}><time className="num" dateTime={"level" in e ? e.at : e.received_at}>{when("level" in e ? e.at : e.received_at)}</time><b>{"level" in e ? e.message : e.type}</b><St kind={M[stateOf(e)][0]}>{M[stateOf(e)][1]}</St><small>{("level" in e ? [cap(e.area), say(e.tenant_id)] : [FROM[e.provider], say(e.tenant_id), e.attempts > 1 ? `${e.attempts} tries` : "", e.error]).filter(Boolean).join(". ")}</small></button>{e.id === x?.id && <div className="det phone-only">{detail}</div>}</li>)}</ul>{hits.length > lim && <button type="button" className="btn quiet small" onClick={() => setLim(lim + 20)}>Show {Math.min(20, hits.length - lim)} more</button>}</> : <Empty actions={<button type="button" className="btn line small" onClick={clear}>Show everything</button>}><p>Nothing matches{s ? ` “${q.trim()}”` : " these filters"}.</p></Empty>}</Ready></section>
          <section className={`box det ${inline ? "wide-only" : ""}`} ref={det} tabIndex={-1} aria-label="Details">{detail}</section></div>
        {total >= 300 && <p className="note">This shows the newest 300. Choose a state above to look further back for it.</p>}</>;
    }}</Ready></div>;
}
