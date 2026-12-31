"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import { mmss } from "./format";
import { Icon } from "./icons";
import { calm, CORAL, drawVoice, ends, fit, INK, osc, syll, TEAL, trace, type Trace, type TraceOptions } from "./line";

/** The line, drawn as it scrolls into view. */
export function Voice({ segs = "r:.12-.46 k:.54-.88", className = "", style, standout, component }: { segs?: string; className?: string; style?: CSSProperties; standout?: string; component?: string }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => drawVoice(cv.current!, segs), [segs]);
  return <span className={`voice ${className}`} style={style} aria-hidden="true" data-standout={standout} data-component={component}><canvas ref={cv} /></span>;
}

/** Mounts a line the page shapes itself. Put the canvas in a sized, positioned box and call wake() after a change. */
export function useTrace(options: TraceOptions) {
  const ref = useRef<HTMLCanvasElement>(null), now = useRef(options), line = useRef<Trace | null>(null);
  useEffect(() => { now.current = options; line.current?.wake(900); });
  useEffect(() => { const t = trace(ref.current!, () => now.current); line.current = t; return () => { t.stop(); line.current = null; }; }, []);
  const wake = useCallback((ms?: number) => line.current?.wake(ms), []);
  return { ref, wake };
}

// ----- one call that can be moved through ------------------------------------

/** Who is speaking: "r" the receptionist, "k" the caller. */
export type Line = ["r" | "k", string];
interface Seg { a: number; b: number; who: "r" | "k" }
const segsOf = (lines: Line[]): Seg[] => {
  const total = lines.reduce((n, l) => n + l[1].length + 9, 0); let c = 0;
  return lines.map((l) => { const a = c / total; c += l[1].length + 9; return { a: a + 0.006, b: c / total - 0.006, who: l[0] }; });
};

/** A script played as text: the example calls on the website. `speed` 2 = twice as fast as the real call. */
export function useScript(lines: Line[], secs: number, speed = 2) {
  const segs = useMemo(() => segsOf(lines), [lines]);
  const [t, setT] = useState(0), [playing, setPlaying] = useState(false), [touched, setTouched] = useState(false);
  useEffect(() => { setT(0); setPlaying(false); setTouched(false); }, [lines, secs]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = 0;
    const step = (now: number) => { const d = last ? Math.min(0.1, (now - last) / 1e3) : 0; last = now; setT((v) => Math.min(secs, v + d * speed)); raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, secs, speed]);
  useEffect(() => { if (playing && t >= secs) setPlaying(false); }, [playing, t, secs]);
  const p = secs ? t / secs : 0, at = segs.findIndex((s) => p <= s.b + 0.006), idle = !touched || t >= secs;
  return {
    lines, segs, secs, t, p, playing, touched, at, idle,
    play: () => { setTouched(true); setT((v) => (v >= secs - 0.05 ? 0 : v)); setPlaying(true); },
    replay: () => { setTouched(true); setT(0); setPlaying(true); },
    pause: () => setPlaying(false),
    seek: (to: number) => { setTouched(true); setT(Math.max(0, Math.min(1, to)) * secs); },
  };
}
export type Script = ReturnType<typeof useScript>;

export function ScriptLines({ call, riley = "Riley", name = "Caller" }: { call: Script; riley?: string; name?: string }) {
  return <div className="script">{call.lines.map(([who, words], i) => (
    <button key={i} type="button" className={`${who} ${!call.idle && i > call.at && call.at > -1 ? "wait" : ""} ${!call.idle && i === call.at ? "now" : ""}`} onClick={() => call.seek(call.segs[i].a + 0.004)}><i>{who === "r" ? riley : name}</i><span>{words}</span></button>
  ))}</div>;
}

/** Drag, arrow keys and space for anything with a place in it. */
export function sliderProps(o: { p: number; secs: number; seek: (p: number) => void; toggle: () => void; pause?: () => void; label: string; inset?: number }) {
  const go = (e: PointerEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(), i = o.inset ?? 16; o.seek((e.clientX - r.left - i) / (r.width - i * 2)); };
  return {
    role: "slider", tabIndex: 0, "aria-label": o.label, "aria-valuemin": 0, "aria-valuemax": Math.round(o.secs), "aria-valuenow": Math.round(o.p * o.secs), "aria-valuetext": mmss(o.p * o.secs),
    onPointerDown: (e: PointerEvent<HTMLElement>) => { e.currentTarget.setPointerCapture(e.pointerId); o.pause?.(); go(e); },
    onPointerMove: (e: PointerEvent<HTMLElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) go(e); },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const by = ({ ArrowRight: 0.03, ArrowUp: 0.03, ArrowLeft: -0.03, ArrowDown: -0.03 } as Record<string, number>)[e.key];
      if (by) { e.preventDefault(); o.seek(o.p + by); }
      if (e.key === "Home" || e.key === "End") { e.preventDefault(); o.seek(e.key === "End" ? 1 : 0); }
      if (e.key === " ") { e.preventDefault(); o.toggle(); }
    },
  };
}

/** Draws a call with a playhead. `loud` is real loudness, 0 to 1 along the call; without it the shape is a drawing. */
function drawCall(cv: HTMLCanvasElement, o: { p: number; t: number; segs?: Seg[]; loud?: number[] | null; colour?: string; seed: number }) {
  const w = cv.clientWidth, h = cv.clientHeight, g = fit(cv, w, h, 2);
  if (!g) return;
  g.lineWidth = 3;
  const x0 = 16, x1 = w - 16, ph = x0 + (x1 - x0) * o.p, time = calm() ? 0 : o.t * 0.8; let col = "";
  for (let x = x0; x <= x1; x += 1.5) {
    const p = (x - x0) / (x1 - x0), done = x <= ph;
    let amp: number, caller = false;
    if (o.segs) { const s = o.segs.find((q) => p >= q.a && p <= q.b); caller = o.segs.find((q) => p <= q.b + 0.006)?.who === "k"; amp = s ? ends((p - s.a) / (s.b - s.a)) * syll(x * 1.7 + o.seed) : 0; }
    else amp = o.loud ? o.loud[Math.min(o.loud.length - 1, Math.floor(p * o.loud.length))] : 0;
    const y = h / 2 + h * 0.4 * amp * (done ? 1 : 0.62) * osc(x, done ? time : 0, 0.27);
    const c = o.segs ? (caller ? (done ? CORAL : "#f3b3a6") : done ? TEAL : "#9cc6bd") : done ? o.colour ?? TEAL : o.colour === CORAL ? "#f3b3a6" : "#9cc6bd";
    if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y);
  }
  g.stroke();
  g.fillStyle = INK; g.fillRect(ph - 1.5, 8, 3, h - 16); g.beginPath(); g.arc(ph, h / 2, 9, 0, 7); g.fill();
}
function useDrawn(draw: (cv: HTMLCanvasElement) => void) {
  const ref = useRef<HTMLCanvasElement>(null), now = useRef(draw);
  useEffect(() => { now.current = draw; if (ref.current) draw(ref.current); });
  useEffect(() => { const el = ref.current!, o = new ResizeObserver(() => now.current(el)); o.observe(el); return () => o.disconnect(); }, []);
  return ref;
}

/** An example call: the line, play, and the words. */
export function Player({ lines, secs, riley, name, quiet, speed }: { lines: Line[]; secs: number; riley?: string; name?: string; quiet?: boolean; speed?: number }) {
  const call = useScript(lines, secs, speed);
  const cv = useDrawn((c) => drawCall(c, { p: call.p, t: call.t, segs: call.segs, seed: secs * 31 }));
  return <div className="player rec">
    <div className="scrub" {...sliderProps({ ...call, toggle: call.playing ? call.pause : call.play, label: "Place in the example call" })}><canvas ref={cv} /></div>
    <div className="pl"><button type="button" className="btn teal small" onClick={call.playing ? call.pause : call.play}><Icon n={call.playing ? "pause" : "play"} />{call.playing ? "Pause" : "Play"}</button><button type="button" className="btn line small" onClick={call.replay}><Icon n="again" />Replay</button><span className="num">{mmss(call.t)} of {mmss(secs)}</span></div>
    {!quiet && <ScriptLines call={call} riley={riley} name={name} />}
  </div>;
}

/** A real recording. The shape of the line is the real loudness of the call. `onPlayed` runs once it has been heard. */
export function Recording({ src, secs, caller, onPlayed, children }: { src: string; secs: number; caller?: boolean; onPlayed?: () => void; children?: ReactNode }) {
  const audio = useRef<HTMLAudioElement>(null), heard = useRef(false);
  const [loud, setLoud] = useState<number[] | null>(null), [state, setState] = useState<"idle" | "loading" | "ready" | "bad">("idle");
  const [url, setUrl] = useState(""), [t, setT] = useState(0), [dur, setDur] = useState(secs), [playing, setPlaying] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    setState("loading");
    try {
      const res = await fetch(src, { signal });
      if (!res.ok) throw new Error(`Recording answered ${res.status}`);
      const blob = await res.blob();
      if (signal?.aborted) return;
      setUrl((was) => { if (was) URL.revokeObjectURL(was); return URL.createObjectURL(blob); });
      setState("ready");
      const ctx = new OfflineAudioContext(1, 1, 22050), pcm = (await ctx.decodeAudioData(await blob.arrayBuffer())).getChannelData(0), n = 420, step = Math.max(1, Math.floor(pcm.length / n));
      const peaks = Array.from({ length: n }, (_, i) => { let s = 0; for (let j = i * step; j < Math.min(pcm.length, (i + 1) * step); j += 8) s += pcm[j] ** 2; return Math.sqrt(s / (step / 8)); }), top = Math.max(...peaks, 0.001);
      if (!signal?.aborted) setLoud(peaks.map((x) => Math.min(1, (x / top) ** 0.7)));
    } catch (e) {
      if (signal?.aborted) return;
      reportCaught(e, "business-phone/recording");
      // The sound can still play when only its shape could not be read.
      setState((s) => (s === "ready" ? s : "bad"));
    }
  }, [src]);
  useEffect(() => { const stop = new AbortController(); setLoud(null); setT(0); setPlaying(false); heard.current = false; void load(stop.signal); return () => stop.abort(); }, [load]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => { if (!playing) return; let raf = 0; const f = () => { setT(audio.current?.currentTime ?? 0); raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf); }, [playing]);
  const seek = (p: number) => { const x = Math.max(0, Math.min(1, p)) * dur; if (audio.current) audio.current.currentTime = x; setT(x); };
  const play = () => { if (!audio.current) return; if (t >= dur - 0.1) seek(0); audio.current.play().catch((e) => { reportCaught(e, "business-phone/recording"); setState("bad"); }); if (!heard.current) { heard.current = true; onPlayed?.(); } };
  const cv = useDrawn((c) => drawCall(c, { p: dur ? t / dur : 0, t, loud, colour: caller ? CORAL : TEAL, seed: 0 }));
  if (state === "bad") return <div className="tell bad" role="alert"><span>This recording could not be played.</span><button type="button" className="btn line small" onClick={() => void load()}>Try again</button></div>;
  const ready = state === "ready";
  return <div className="player rec">
    {url && <audio ref={audio} src={url} preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDur(e.currentTarget.duration)} />}
    <div className="scrub" {...sliderProps({ p: dur ? t / dur : 0, secs: dur, seek, toggle: () => (playing ? audio.current?.pause() : play()), label: "Place in the recording" })}><canvas ref={cv} /></div>
    <div className="pl"><button type="button" className="btn teal small" disabled={!ready} onClick={() => (playing ? audio.current?.pause() : play())}><Icon n={playing ? "pause" : "play"} />{!ready ? "Loading" : playing ? "Pause" : "Play"}</button>
      <button type="button" className="btn line small" disabled={!ready} onClick={() => { seek(0); play(); }}><Icon n="again" />Replay</button>{children}<span className="num">{mmss(t)} of {mmss(dur)}</span></div>
  </div>;
}
