"use client";

// The one video player: photo, room and guest all mount this. It plays the real
// file from Drive through a five-minute ticket and never shows a pretend picture
// moving: when there is nothing to play, it says so and offers a way out.

import Link from "next/link";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from "react";
import { clock } from "@/lib/images-videos/format";
import type { ApiFailure } from "@/lib/images-videos/client";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { onlyAPicture, takeOriginal, ticketFor, whyNot } from "./ticket";
import "./player.css";

export interface PlayerHandle { currentMs(): number; seek(ms: number): void }
export interface PlayerPin { id: string; atMs: number; label: string }
export interface PlayerProps {
  mediaId: string;
  poster: string | null;
  durationMs: number | null;
  pins?: PlayerPin[];
  /** Where the first Play begins. */
  startMs?: number;
  onTime?: (ms: number) => void;
  handle?: Ref<PlayerHandle>;
  /** False hides "Download the original" when the format won't play (a client without permission). */
  canDownload?: boolean;
  name?: string;
  /** Drive no longer has it: the page can show the new truth on its receipt. */
  onLost?: () => void;
}

/** Older than this and a failure is most likely the ticket, not the video. */
const TICKET_STALE_MS = 60_000;

type Trouble = { text: string; kind: "failure"; error: ApiFailure } | { text: string; kind: "format" | "sample" };

export function Player({ mediaId, poster, durationMs, pins = [], startMs = 0, onTime, handle, canDownload = true, name = "video", onLost }: PlayerProps) {
  const { oops, me } = useKitchen();
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const place = useRef(startMs);
  const want = useRef(false); // should it be moving once it is ready?
  const ticket = useRef<{ url: string; at: number; note?: string } | null>(null);
  const turn = useRef(0);
  const [ms, setMs] = useState(startMs);
  const [length, setLength] = useState(durationMs ?? 0);
  const [state, setState] = useState<"idle" | "opening" | "ready">("idle");
  const [playing, setPlaying] = useState(false);
  const [noPoster, setNoPoster] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const lost = trouble?.kind === "failure" && trouble.error.code === "missing";
  const tell = useRef(onLost); tell.current = onLost;
  useEffect(() => { if (lost) tell.current?.(); }, [lost]);

  const mark = useCallback((v: number) => { place.current = v; setMs(v); onTime?.(v); }, [onTime]);

  // A different video starts over, and nothing from the old one may land here.
  useEffect(() => {
    const el = video.current;
    turn.current++;
    ticket.current = null; want.current = false; place.current = startMs;
    setMs(startMs); setLength(durationMs ?? 0); setState("idle"); setPlaying(false); setTrouble(null); setNote(null); setNoPoster(false);
    return () => { turn.current++; if (el) { el.pause(); el.removeAttribute("src"); el.load(); } };
  }, [mediaId, startMs, durationMs]);

  const start = useCallback(async () => {
    try {
      await video.current?.play();
    } catch (e) {
      // Browsers may want a fresh tap after the wait for Drive. Play is right there.
      if (!(e instanceof DOMException) || !["AbortError", "NotAllowedError", "NotSupportedError"].includes(e.name)) oops(e);
    }
  }, [oops]);

  const open = useCallback(async () => {
    const mine = ++turn.current;
    setTrouble(null); setState("opening");
    try {
      const t = await ticketFor(mediaId);
      if (mine !== turn.current || !video.current) return;
      ticket.current = { url: t.url, at: Date.now(), note: t.note };
      setNote(t.note ?? null);
      video.current.src = t.url;
      video.current.load();
    } catch (e) {
      if (mine !== turn.current) return;
      const error = asFailure(e, "images-videos/player");
      setState("idle"); setPlaying(false); setTrouble({ kind: "failure", text: error.message, error });
    }
  }, [mediaId]);

  const seek = useCallback((to: number) => {
    const at = Math.max(0, length ? Math.min(to, length) : to), el = video.current;
    mark(at);
    if (el && state === "ready") el.currentTime = at / 1000;
  }, [length, mark, state]);

  useImperativeHandle(handle, () => ({
    currentMs: () => place.current,
    seek: (to: number) => { seek(to); if (state === "idle") { want.current = true; void open(); } },
  }), [seek, state, open]);

  const toggle = () => {
    const el = video.current;
    if (state === "opening") { want.current = !want.current; return; }
    if (state === "idle" || !el) { want.current = true; void open(); return; }
    if (el.paused) void start(); else el.pause();
  };

  const loaded = () => {
    const el = video.current!;
    // Sound without a picture: the browser knows the box but not the camera's format.
    if (!el.videoWidth) return cannot();
    if (Number.isFinite(el.duration) && el.duration > 0) setLength(el.duration * 1000);
    if (place.current > 0) el.currentTime = place.current / 1000;
    setState("ready");
    if (want.current) void start();
  };

  const cannot = () => {
    video.current?.pause();
    setState("idle"); setPlaying(false);
    setTrouble({ kind: "format", text: ticket.current?.note ?? "This browser can't play the format this camera uses." });
  };

  const failed = async () => {
    const t = ticket.current;
    if (!t || !video.current?.getAttribute("src")) return;
    if (Date.now() - t.at > TICKET_STALE_MS) { want.current = want.current || playing; void open(); return; }
    const mine = turn.current, no = await whyNot(t.url);
    if (mine !== turn.current) return;
    if (!no) {
      try {
        if (me?.sample && (await onlyAPicture(t.url)) && mine === turn.current) {
          setState("idle"); setPlaying(false);
          return setTrouble({ kind: "sample", text: "This is the sample shoebox. There's no real video behind this picture, so there's nothing to play. Your own videos play right here." });
        }
      } catch (e) { return oops(e); }
      return mine === turn.current ? cannot() : undefined;
    }
    setState("idle"); setPlaying(false); setTrouble({ kind: "failure", text: no.message, error: no });
  };

  const wide = async () => {
    const el = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (box.current?.requestFullscreen) await box.current.requestFullscreen();
      else el?.webkitEnterFullscreen?.();
    } catch (e) { oops(e); }
  };

  const keys = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = (e.target as HTMLElement).closest("button,a");
    if ((e.key === " " && !onButton) || e.key === "k") { e.preventDefault(); toggle(); }
    else if (e.key === "f") { e.preventDefault(); void wide(); }
    else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); seek(place.current + (e.key === "ArrowRight" ? 5000 : -5000)); }
  };

  const at = (v: number) => (length ? `${Math.min(100, (v / length) * 100)}%` : "0%");
  const pretend = trouble?.kind === "sample";
  const label = state === "opening" ? "Opening…" : playing ? "Pause" : "Play";
  const save = () => { void takeOriginal(mediaId, name).catch((e) => oops(e, save)); };

  return (
    <div className={`player${playing ? " on" : ""}`} ref={box} onKeyDown={keys} role="group" aria-label={`Video: ${name}`}>
      <div className="screen">
        {/* eslint-disable-next-line jsx-a11y/media-has-caption -- family videos; what is said is listed beside the player */}
        <video
          ref={video} playsInline preload="metadata" data-hidden={state !== "ready"}
          onLoadedMetadata={loaded} onError={() => void failed()}
          onPlay={() => { setPlaying(true); want.current = true; }} onPause={() => { setPlaying(false); want.current = false; }}
          onTimeUpdate={(e) => { if (state === "ready") mark(e.currentTarget.currentTime * 1000); }}
          onClick={toggle}
        />
        {state !== "ready" && (
          <button type="button" className="cover" onClick={toggle} aria-label={`${label} ${name}`} tabIndex={-1}>
            {poster && !noPoster
              // eslint-disable-next-line @next/next/no-img-element -- private preview from our own route
              ? <img src={poster} alt="" draggable={false} onError={() => setNoPoster(true)} />
              : <div className="noprev">{name}</div>}
            {state === "opening" && <span>Getting it from Drive…</span>}
          </button>
        )}
        {trouble && (
          <div className="msg" role="alert">
            <p>{trouble.text}</p>
            <div className="row">
              {!pretend && trouble.kind === "failure" && trouble.error.button.href
                ? <Link className="btn" href={trouble.error.button.href}>{trouble.error.button.label}</Link>
                : <button type="button" className="btn" onClick={() => {
                    if (pretend || (trouble.kind === "failure" && trouble.error.button.action === "back")) return setTrouble(null);
                    want.current = true; void open();
                  }}>{pretend ? "Back to the picture" : trouble.kind === "failure" ? trouble.error.button.label : "Try again"}</button>}
              {trouble.kind === "format" && canDownload && <button type="button" className="btn line" onClick={save}>Download the original</button>}
            </div>
          </div>
        )}
      </div>
      <div className="pbar">
        <button type="button" className="btn" onClick={toggle}>{label}</button>
        <div className="track" style={{ "--t": at(ms) } as CSSProperties}>
          <input
            className="scrub" type="range" min={0} max={Math.max(1, Math.round(length))} step={100} value={Math.min(Math.round(ms), Math.round(length))}
            aria-label="Place in the video" aria-valuetext={`${clock(ms)} of ${clock(length)}`} onChange={(e) => seek(Number(e.target.value))}
          />
          {pins.map((p, i) => <button key={p.id} type="button" className="pin" style={{ "--x": at(p.atMs) } as CSSProperties} aria-label={`Go to ${clock(p.atMs)}: ${p.label}`} title={p.label} onClick={() => seek(p.atMs)}>{i + 1}</button>)}
        </div>
        <span className="clk">{clock(ms)}{length ? ` / ${clock(length)}` : ""}</span>
        <button type="button" className="btn wide" onClick={() => void wide()}>Full screen</button>
      </div>
      {note && !trouble && <p className="aside">{note}</p>}
    </div>
  );
}
