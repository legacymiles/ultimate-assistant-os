"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { to } from "@/lib/business-phone/brand";
import { reportCaught } from "@/lib/site-errors/client";
import { api } from "./api";
import { Back } from "./CallBits";
import { otherEnd, shown, useCallLog, useWho, type CallRow } from "./callLog";
import { useDash } from "./Dash";
import { clock, day, many, mmss } from "./format";
import { Icon } from "./icons";
import { calm, CORAL, fit, INK, osc } from "./line";
import { Empty, Go, Loaded, Tabs, useDo, useSay } from "./ui";
import { sliderProps } from "./Voice";
import "./css/voicemail.css";

type View = "all" | "new" | "heard";

export function Voicemail() {
  const { me, reloadMe, numbers } = useDash(), log = useCallLog({ show: "voicemail" }), { set } = log, { toast, fail } = useSay(), { busy, run } = useDo(), who = useWho();
  const [view, setView] = useState<View>("all"), [picked, setPicked] = useState<string | null>(null), [on, setOn] = useState(""), [queue, setQueue] = useState<string[]>([]), [total, setTotal] = useState(0);
  // Messages heard while looking at them stay where they are until the view changes.
  const [keep, setKeep] = useState<string[]>([]);
  const all = log.data?.calls ?? [], fresh = all.filter((v) => !v.heard), behind = log.data?.more ? Math.max(0, me.badges.voicemail - fresh.length) : 0;
  const list = all.filter((v) => (view === "all" ? true : view === "new" ? !v.heard || keep.includes(v.id) : v.heard));
  useEffect(() => { if (picked !== null || !log.data) return; const want = new URLSearchParams(location.search).get("open"), hit = log.data.calls.find((v) => v.id === want); setPicked(hit?.id ?? log.data.calls[0]?.id ?? ""); if (hit) requestAnimationFrame(() => document.getElementById(`v-${hit.id}`)?.scrollIntoView({ block: "center" })); }, [picked, log.data]);
  const mark = useCallback((id: string, heard: boolean, say: boolean) => {
    const put = (h: boolean) => set((was) => ({ ...was, calls: was.calls.map((v) => (v.id === id ? { ...v, heard: h } : v)) }));
    setKeep((k) => [...k, id]);
    const save = async () => { await api(`me/calls/${id}`, "PATCH", { heard }); put(heard); void reloadMe(); };
    // Playing marks by itself, also when several play in a row, so it does not wait its turn.
    if (!say) return save().catch(fail);
    return run(async () => { await save(); toast(heard ? "Marked as heard." : "Marked as new.", () => void mark(id, !heard, false)); }, id);
  }, [set, reloadMe, run, toast, fail]);
  const play = (ids: string[]) => { setOn(ids[0]); setPicked(ids[0]); setQueue(ids.slice(1)); setTotal(ids.length); };
  const stop = useCallback(() => { setOn(""); setQueue([]); setTotal(0); }, []);
  const next = () => { if (!queue.length) return stop(); const id = queue[0]; setOn(id); setPicked(id); setQueue(queue.slice(1)); document.getElementById(`v-${id}`)?.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" }); };
  const playing = all.find((v) => v.id === on);
  return <div className="pg-voicemail">
    <div className="dbar"><h1>Voicemail<small className="num">{!log.data ? "Messages callers leave" : !all.length ? "Messages callers leave show here." : fresh.length || behind ? `${fresh.length + behind} new` : "You have heard them all"}</small></h1>
      {(on || fresh.length > 0) && <button type="button" className="btn teal small" onClick={() => { if (on) return stop(); if (view === "heard") setView("all"); play(fresh.map((v) => v.id)); }}><Icon n={on ? "pause" : "play"} />{on ? "Pause" : `Play all new, ${fresh.length}`}</button>}</div>
    <Loaded from={log} rows={3}>{(d) => !d.calls.length ? <div data-standout="message-stack" data-component="waveform"><Empty title="No voicemail yet" actions={<Link className="btn teal" href={to("dashboard/numbers")}>{numbers.data?.numbers.length ? "Choose which numbers take voicemail" : "Get a number"}</Link>}><p>When a caller leaves a message it waits here with their number.</p></Empty></div> : <>
      <div className="tools"><Tabs label="Show" list={[["all", "All"], ["new", "New"], ["heard", "Heard"]]} now={view} pick={(v) => { setView(v); setKeep([]); setPicked(all.find((m) => v === "all" || m.heard === (v === "heard"))?.id ?? ""); }} /><p className="now num" role="status">{playing ? `Playing ${total > 1 ? `${total - queue.length} of ${total}, ` : ""}${who(otherEnd(playing))}` : ""}</p></div>
      {list.length ? <div className="field" data-standout="message-stack" data-component="waveform">{list.map((v) => <Message key={v.id} v={v} isNew={!v.heard} open={picked === v.id} on={on === v.id} busy={busy === v.id} pick={() => setPicked(picked === v.id ? "" : v.id)} play={() => play([v.id])} stop={stop} ended={() => { if (!v.heard) void mark(v.id, true, false); next(); }} mark={() => void mark(v.id, !v.heard, true)} />)}</div>
        : <div className="empty" data-standout="message-stack" data-component="waveform"><p>{view === "new" ? (behind ? `${many(behind, "new message")} further back.` : "No new messages. You have heard them all.") : "You have not heard any messages yet."}</p><button type="button" className="btn line small" onClick={() => setView("all")}>Show all messages</button></div>}
      {d.more && <div className="acts" style={{ marginTop: 18 }}><Go type="button" className="btn line small" busy={log.olderBusy} onClick={() => void log.older()}>{behind ? `Load older messages, ${behind} new` : "Load older messages"}</Go></div>}
      <p className="foot">Voicemail is sound only, it is not written out. Change what callers hear before the beep on each <Link href={to("dashboard/numbers")}>phone number</Link>.</p></>}</Loaded>
  </div>;
}

type Sound = { state: "wait" | "loading" | "ready" | "bad"; url: string; loud: number[] | null };

function Message({ v, isNew, open, on, busy, pick, play, stop, ended, mark }: { v: CallRow; isNew: boolean; open: boolean; on: boolean; busy: boolean; pick: () => void; play: () => void; stop: () => void; ended: () => void; mark: () => void }) {
  const { tz, lineName } = useDash(), who = useWho(), { fail } = useSay(), other = otherEnd(v), name = who(other);
  const root = useRef<HTMLElement>(null), audio = useRef<HTMLAudioElement>(null), cv = useRef<HTMLCanvasElement>(null), made = useRef("");
  const [near, setNear] = useState(false), [sound, setSound] = useState<Sound>({ state: "wait", url: "", loud: null }), [t, setT] = useState(0), [dur, setDur] = useState(0), [again, setAgain] = useState(0);
  // A message is fetched as it comes near the screen, so a long list stays light.
  useEffect(() => { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); o.disconnect(); } }, { rootMargin: "300px" }); o.observe(root.current!); return () => o.disconnect(); }, []);
  const want = (near || on) && v.hasRecording;
  useEffect(() => {
    if (!want) return;
    const gone = new AbortController();
    setSound({ state: "loading", url: "", loud: null });
    void (async () => {
      try {
        const res = await fetch(`/api/business-phone/me/calls/${v.id}/recording`, { signal: gone.signal });
        if (!res.ok) throw new Error(`Voicemail answered ${res.status}`);
        const blob = await res.blob();
        if (gone.signal.aborted) return;
        const url = made.current = URL.createObjectURL(blob);
        setSound({ state: "ready", url, loud: null });
        const pcm = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(await blob.arrayBuffer()), x = pcm.getChannelData(0), n = 300, step = Math.max(1, Math.floor(x.length / n));
        const peaks = Array.from({ length: n }, (_, i) => { let s = 0, c = 0; for (let j = i * step; j < Math.min(x.length, (i + 1) * step); j += 8) { s += x[j] ** 2; c++; } return Math.sqrt(s / Math.max(1, c)); }), top = Math.max(...peaks, 0.001);
        if (!gone.signal.aborted) { setDur(pcm.duration); setSound((s) => ({ ...s, loud: peaks.map((p) => Math.min(1, (p / top) ** 0.7)) })); }
      } catch (e) {
        if (gone.signal.aborted) return;
        reportCaught(e, "business-phone/voicemail-sound");
        // The sound can still play when only its shape could not be read.
        setSound((s) => (s.state === "ready" ? s : { state: "bad", url: "", loud: null }));
      }
    })();
    return () => { gone.abort(); if (made.current) { URL.revokeObjectURL(made.current); made.current = ""; } };
  }, [want, v.id, again]);
  const { state, url, loud } = sound, act = useRef({ stop, ended });
  useEffect(() => { act.current = { stop, ended }; });
  useEffect(() => {
    const a = audio.current;
    if (on && (state === "bad" || !v.hasRecording)) return act.current.stop();
    if (!a || state !== "ready") return;
    if (!on) { a.pause(); return; }
    if (a.duration && a.currentTime >= a.duration - 0.05) a.currentTime = 0;
    let raf = 0, over = false;
    a.play().catch((e) => { if (over || e?.name === "AbortError") return; reportCaught(e, "business-phone/voicemail-play"); fail(new Error("This message would not play. Press play again.")); act.current.stop(); });
    const f = () => { setT(a.currentTime); raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f);
    return () => { over = true; cancelAnimationFrame(raf); a.pause(); };
  }, [on, state, url, v.hasRecording, fail]);
  const p = dur ? Math.min(1, t / dur) : 0, seek = (x: number) => { const s = Math.max(0, Math.min(0.995, x)) * dur; if (audio.current) audio.current.currentTime = s; setT(s); };
  const draw = useRef<() => void>(() => undefined);
  useEffect(() => {
    draw.current = () => {
      const el = cv.current; if (!el) return;
      const w = el.clientWidth, h = el.clientHeight, g = fit(el, w, h, 2); if (!g) return;
      const x1 = w - 10, ph = 6 + (x1 - 6) * p, tm = on && !calm() ? t * 5 : 0; let col = ""; g.lineWidth = isNew ? 3.4 : 2.4;
      for (let x = 6; x <= x1; x += 1.5) {
        const a = loud ? loud[Math.min(loud.length - 1, Math.floor(((x - 6) / (x1 - 6)) * loud.length))] : 0, y = h / 2 + h * 0.43 * a * osc(x, x <= ph ? tm : 0, 0.24);
        const c = x <= ph && (t || on) ? (isNew || on ? CORAL : "#5e6549") : isNew ? (t ? "#f0a797" : CORAL) : t ? "#c4c8b2" : "#8b9465";
        if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y);
      }
      if (col) g.stroke();
      if (t || on) { g.fillStyle = INK; g.fillRect(ph - 1.5, 8, 3, h - 16); g.beginPath(); g.arc(ph, h / 2, 8, 0, 7); g.fill(); }
    };
    draw.current();
  });
  const has = state !== "bad" && v.hasRecording;
  useEffect(() => { const el = cv.current; if (!el) return; const o = new ResizeObserver(() => draw.current()); o.observe(el); return () => o.disconnect(); }, [has]);
  return <section ref={root} id={`v-${v.id}`} className={`vm ${isNew ? "new" : ""} ${open ? "sel" : ""}`} aria-label={`Message from ${name}`}><div className="ln">
    <button type="button" className="nm" aria-expanded={open} onClick={pick}><h2 className="num">{name}</h2><p className="w num">{isNew ? "New. " : ""}{day(v.at, tz)}, {clock(v.at, tz)}</p></button>
    {state === "bad" ? <><p className="lost" role="alert">This message did not load.</p><button type="button" className="btn line small" onClick={() => setAgain(again + 1)}>Try again</button></>
      : !v.hasRecording ? <p className="lost">The sound of this message has not arrived yet.</p>
        : <><div className="wv" style={{ maxWidth: `${dur ? 34 + 66 * Math.min(1, dur / 31) : 100}%` }} {...sliderProps({ p, secs: dur, seek, toggle: on ? stop : play, label: `Place in the message from ${name}`, inset: 6 })}><canvas ref={cv} /></div>
          <button type="button" className={`btn ${isNew ? "teal" : "line"} small num`} aria-label={`${on ? "Pause" : "Play"} message from ${name}`} onClick={on ? stop : play}><Icon n={on ? "pause" : "play"} />{on && state === "loading" ? "Loading" : on || t ? mmss(t) : dur ? mmss(dur) : "Play"}</button></>}
    {url && <audio ref={audio} src={url} preload="auto" onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDur(e.currentTarget.duration)} onEnded={() => { setT(0); if (audio.current) audio.current.currentTime = 0; ended(); }} />}</div>
    {open && <div className="more"><Back who={other} from={v.numberId} first="btn line small" /><Go type="button" className="btn line small" busy={busy} onClick={mark}>{isNew ? "Mark as heard" : "Mark as new"}</Go><p className="num">{name === shown(other) ? "" : `${shown(other)}. `}Left on {lineName(v.numberId)}</p></div>}
  </section>;
}
