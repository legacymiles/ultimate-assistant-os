"use client";

// The finished video over the same cut without its effects: drag to peel them
// off. Both play together. Under it, the receipt: what is in the picture, what
// was left clean, and what was not done and why, in the renderer's own words.

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { FinishedEdit } from "@/lib/seedance/create/bridge";
import { outcomeLine, receiptOf, type VfxEdit } from "@/lib/seedance/create/vfxEdit";
import { techniqueById } from "@/lib/seedance/vfx/techniques";
import "./fx.css";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function Peel({ url, beforeUrl, styleName, seek, showAt = 0 }: { url: string; beforeUrl: string | null; styleName: string; seek?: { at: number; n: number } | null; /** The moment on screen before anyone presses play. Play still starts from the top. */ showAt?: number }) {
  const after = useRef<HTMLVideoElement>(null);
  const before = useRef<HTMLVideoElement>(null);
  const [x, setX] = useState(50);
  const [shape, setShape] = useState(16 / 9);
  const parked = useRef<number | null>(null);

  // The edited film leads; the plain one follows it to within a frame or two.
  useEffect(() => {
    const a = after.current;
    const b = before.current;
    if (!a || !b) return;
    const follow = () => {
      if (Math.abs(b.currentTime - a.currentTime) > 0.06) b.currentTime = a.currentTime;
      // A follower that may not start just holds its frame; the next event tries again.
      if (a.paused !== b.paused) a.paused ? b.pause() : void b.play().catch(() => undefined);
    };
    const on = ["play", "pause", "seeking", "seeked", "timeupdate", "playing"];
    on.forEach((e) => a.addEventListener(e, follow));
    return () => on.forEach((e) => a.removeEventListener(e, follow));
  }, [beforeUrl, url]);
  // A film that fades up from black would sit here as a black box: hold a good moment until it is played.
  const opened = (v: HTMLVideoElement) => {
    setShape(v.videoWidth / v.videoHeight || 16 / 9);
    if (showAt > 0 && v.paused && v.currentTime === 0) v.currentTime = parked.current = Math.min(showAt, v.duration * 0.9);
  };
  // On a busy page the film can load before React is listening, and that event never comes again: look once it is mounted.
  useEffect(() => {
    const v = after.current;
    if (v && v.readyState >= 1) opened(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `opened` only reads showAt, and a new film is a new url
  }, [url]);
  const started = (v: HTMLVideoElement) => {
    if (parked.current !== null && Math.abs(v.currentTime - parked.current) < 0.05) v.currentTime = 0;
    parked.current = null;
  };
  useEffect(() => {
    const a = after.current;
    if (!a || !seek) return;
    parked.current = null;
    a.currentTime = Math.max(0, seek.at - 0.4);
    // A browser that refuses to autoplay leaves it parked on the moment, with its own play button.
    void a.play().catch(() => undefined);
  }, [seek]);

  return (
    <div className="fxs-peel" data-standout="peel the effects off your own video" data-component="@aceternity/compare">
      <div className="fxs-film" style={{ aspectRatio: String(shape), maxWidth: shape < 1 ? `calc(72vh * ${shape})` : undefined }}>
        <video ref={after} src={url} controls playsInline onLoadedMetadata={(e) => opened(e.currentTarget)} onPlay={(e) => started(e.currentTarget)} />
        {beforeUrl && (
          <>
            <video ref={before} src={beforeUrl} muted playsInline preload="auto" aria-hidden="true" className="fxs-under" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} />
            <span className="fxs-lb" style={{ left: 16, opacity: x > 14 ? 1 : 0 }}>Without effects</span>
            <span className="fxs-lb" style={{ right: 16, opacity: x < 86 ? 1 : 0 }}>{styleName}</span>
            <span className="fxs-line" style={{ left: `${x}%` }} aria-hidden="true"><i>◂ ▸</i></span>
            <input type="range" min={0} max={100} value={x} aria-label="Peel the effects off: left is without effects, right is with them" onChange={(e) => setX(+e.target.value)} />
          </>
        )}
      </div>
    </div>
  );
}

export function PeelResult({ edit, finish, styleName, title = "Your video is ready", children }: { edit: FinishedEdit; finish: VfxEdit | null; styleName: string; title?: string; children?: ReactNode }) {
  const [seek, setSeek] = useState<{ at: number; n: number } | null>(null);
  const o = edit.vfx;
  const rows = receiptOf(o);
  const inIt = rows.filter((r) => r.done + r.swapped > 0);
  const notDone = [
    ...rows.filter((r) => !(r.done + r.swapped) && r.why).map((r) => ({ id: r.technique, name: r.name, why: r.why!, instead: techniqueById(r.technique)?.instead })),
    ...(finish?.vfx?.couldNot ?? []).filter((c) => !rows.some((r) => r.technique === c.technique)).map((c) => ({ id: c.technique, name: techniqueById(c.technique)?.name ?? c.technique, why: c.why, instead: c.instead })),
  ];
  const broken = !!o && !o.ok;
  // The rarest effect is the one the cut was built around: open on it, half a second in, when it is at full height.
  const best = [...inIt].reverse().flatMap((r) => r.at).find((t) => t >= 1);
  const showAt = best === undefined ? 1.5 : best + 0.5;
  return (
    <section className="fxs-result" aria-label="Your finished video">
      <Peel url={edit.url} beforeUrl={edit.beforeUrl} styleName={styleName} seek={seek} showAt={showAt} />
      <div className="fxs-res">
        <div>
          <h2>{broken ? "Your cut is ready, without its effects" : title}</h2>
          <p className={broken ? "fxs-err" : "fxs-lede"}>{o ? outcomeLine(o, styleName) : "This cut was made without composited effects."}{edit.beforeUrl && !broken ? " Drag across the film to peel them off." : ""}</p>
          <div className="fxs-acts">{children}</div>
        </div>
        {o && (
          <div className="fxs-receipt">
            <ul>
              {inIt.map((r) => (
                <li key={r.technique}>
                  <b>{r.done + r.swapped}×</b> <span>{r.name}{r.swapped ? <small>{r.swapped} swapped: {r.why}</small> : null}</span>
                  <span className="fxs-at">{[...new Map(r.at.map((t) => [clock(t), t])).values()].slice(0, 4).map((t) => <button key={t} type="button" aria-label={`Watch ${r.name} at ${clock(t)}`} onClick={() => setSeek((s) => ({ at: t, n: (s?.n ?? 0) + 1 }))}>{clock(t)}</button>)}</span>
                </li>
              ))}
              {!!finish?.vfx?.clean && <li><b>{finish.vfx.clean}</b> <span>shots left clean on purpose</span></li>}
              {!!finish?.broll?.cutaways.length && <li><b>{finish.broll.cutaways.length}</b> <span>cutaways added from your other clips</span></li>}
            </ul>
            {notDone.map((n) => <p key={n.id} className="fxs-miss"><b>Not done: {n.name}.</b> {n.why[0]?.toUpperCase()}{n.why.slice(1)}.{n.instead && techniqueById(n.instead) ? ` The closest it can do is ${techniqueById(n.instead)!.name}.` : ""}</p>)}
            {(finish?.broll?.missing ?? []).map((m) => <p key={m.need} className="fxs-miss"><b>Worth filming: {m.need}.</b> {m.without}</p>)}
          </div>
        )}
      </div>
    </section>
  );
}
