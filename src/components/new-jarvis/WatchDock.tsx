"use client";

// ---------------------------------------------------------------------------
// Jarvis is watching your screen — and this is how you know, and how you stop.
//
// Owner, 2026-12-29: "there should be like a flashing pulsing button so i know
// and remember its watching me. and so i can turn it off with the pulsing
// button … there should be another larger circle thats a popup powerful jarvis
// chat harness so users can see the responses the ai is saying and they can
// talk or text back from this collapsable popup button." He picked Polished
// (docs/mockups/jarvis-watch, 2-*).
//
// Two things at rest: the red pulse (press = off) and the big Talk circle,
// which grows into the chat. It is the SAME conversation as the Chat tab, with
// the same agent, tools and gates: this draws the turns NewJarvis already
// holds and hands words back to it. It is not a second chat.
//
// Everything on it is read off the real stream (screenWatch.ts), so the pulse
// cannot say on when nothing is shared.
// ---------------------------------------------------------------------------

import { Camera, ChevronDown, Mic, Pause, PictureInPicture2, Play, ScreenShare } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { PulsatingButton } from "../magicui/pulsating-button";
import { Ripple } from "../magicui/ripple";
import { ChatComposer } from "../chat-shell/ChatComposer";
import { useHubVoice } from "../voice/VoiceProvider";
import { floatSupported, openFloat } from "@/lib/new-jarvis/floatWindow";
import { lookedLine, screenWatch, WATCH_OFF, type WatchState } from "@/lib/new-jarvis/screenWatch";
import { useChatModel } from "@/lib/new-jarvis/useChatModel";
import { reportCaught } from "@/lib/site-errors/client";
import type { ErrorFix } from "@/lib/new-jarvis/errorFix";
import type { Block } from "@/lib/new-jarvis/types";
import { Turn } from "./ChatView";
import "./new-jarvis-chat.css";
import "./watch-dock.css";

const RED = "#d3261f";
const BIG = { width: 440, height: 690 };
const SMALL = { width: 370, height: 190 };

export function useScreenWatch(): WatchState {
  return useSyncExternalStore(screenWatch.subscribe, screenWatch.get, () => WATCH_OFF);
}

/** Opens the browser's picker. A fault is logged; the reason is already on screen. */
export function shareScreen(): void {
  void screenWatch.start().catch((e) => reportCaught(e, "jarvis/watch-screen"));
}

/** How far up to stand so nothing here ever lies on the chat box's Send button. */
function useLift(active: boolean): number | undefined {
  const [lift, setLift] = useState<number | undefined>();
  useEffect(() => {
    if (!active) return;
    const measure = () => {
      const box = document.querySelector(".njc-dock")?.getBoundingClientRect();
      setLift(box && box.height ? Math.min(window.innerHeight - box.top + 14, window.innerHeight - 220) : undefined);
    };
    measure();
    const t = setInterval(measure, 400); // the box grows, and tabs come and go
    return () => clearInterval(t);
  }, [active]);
  return lift;
}

export function WatchDock({
  blocks,
  onAsk,
  onStop,
  onAnswerGate,
  onRerun,
  onFix,
  onPhoto,
}: {
  /** The open conversation, oldest first. */
  blocks: Block[];
  onAsk: (text: string) => void;
  onStop: (blockId: string) => void;
  onAnswerGate: (blockId: string, answer: boolean | "always") => void;
  onRerun: (block: Block) => void;
  onFix?: (fix: ErrorFix) => void;
  /** Where the browser can't share a screen (a phone), a photo can still be shown. */
  onPhoto: (files: File[]) => void;
}) {
  const watch = useScreenWatch();
  const hub = useHubVoice();
  const on = watch.status === "watching" || watch.status === "paused";
  const [open, setOpen] = useState(true);
  const [win, setWin] = useState<Window | null>(null);
  const [floatNote, setFloatNote] = useState("");
  const winRef = useRef<Window | null>(null);
  winRef.current = win;

  // Leaving Jarvis ends it: nothing here would be left to say it is on.
  useEffect(() => () => {
    screenWatch.stop();
    winRef.current?.close();
  }, []);

  // While it watches, he is looking at another window and still talking to it.
  const setBackground = hub?.setBackground;
  useEffect(() => {
    if (!on || !setBackground) return;
    setOpen(true);
    return () => setBackground(false);
  }, [on, setBackground]);
  useEffect(() => {
    if (on) setBackground?.(true);
    else winRef.current?.close();
  }, [on, setBackground]);

  const float = useCallback(async () => {
    try {
      const w = await openFloat(BIG);
      w.addEventListener("pagehide", () => setWin(null));
      setFloatNote("");
      setOpen(true);
      setWin(w);
    } catch (e) {
      setFloatNote("That window didn't open. Press Keep on top again.");
      reportCaught(e, "jarvis/watch-float");
    }
  }, []);

  const lift = useLift(on ? !open || win !== null : watch.note !== "");

  /** The floating window follows its contents: a tall chat, or just the circle. */
  const size = useCallback((next: boolean) => {
    setOpen(next);
    const w = winRef.current;
    if (!w) return;
    const s = next ? BIG : SMALL;
    try {
      w.resizeTo(s.width, s.height);
    } catch {
      /* only the window's size: the contents already fit either way */
    }
  }, []);

  if (typeof document === "undefined") return null;
  // Inside the wrapper that carries the page's fonts, not on the bare body.
  const root = document.querySelector("[data-nj-fonts]") ?? document.body;

  if (!on) {
    if (!watch.note) return null;
    return createPortal(<WatchNote note={watch.note} lift={lift} onPhoto={onPhoto} />, root);
  }

  const talking = hub?.voice.state === "hearing" || hub?.voice.state === "thinking" || hub?.voice.state === "speaking";
  const pill = (
    <PulsatingButton className="wd-pill" pulseColor={watch.status === "paused" ? "transparent" : RED} data-paused={watch.status === "paused" || undefined} onClick={() => screenWatch.stop()}>
      <span className="wd-dot" aria-hidden />
      <span>
        {watch.status === "paused" ? "Watching is paused" : "Watching your screen"}
        <b>Tap to stop</b>
      </span>
    </PulsatingButton>
  );
  const rest = (
    <div className="wd-rest" style={win ? undefined : { bottom: lift }}>
      {pill}
      <button
        type="button"
        className="wd-orb"
        onClick={() => {
          size(true);
          if (!talking && hub?.voice.supported) void hub.converse();
        }}
      >
        <Ripple />
        <span>
          <Mic size={38} strokeWidth={2.2} aria-hidden />
          Talk
        </span>
      </button>
    </div>
  );
  const panel = (
    <WatchPanel
      watch={watch}
      blocks={blocks}
      floating={win !== null}
      floatNote={floatNote}
      onFloat={floatSupported() ? () => void float() : undefined}
      onShrink={() => size(false)}
      onAsk={onAsk}
      onStop={onStop}
      onAnswerGate={onAnswerGate}
      onRerun={onRerun}
      onFix={onFix}
    />
  );

  return (
    <>
      {win && createPortal(<div className="njc-room wd wd--win">{open ? panel : rest}</div>, win.document.body)}
      {createPortal(
        <div className="njc-room wd">
          {win ? (
            <div className="wd-rest" style={{ bottom: lift }}>
              {pill}
              <button type="button" className="wd-orb" onClick={() => win.close()}>
                <span>
                  <ChevronDown size={34} aria-hidden />
                  Bring back
                </span>
              </button>
            </div>
          ) : open ? (
            panel
          ) : (
            rest
          )}
        </div>,
        root,
      )}
    </>
  );
}

/** Not watching, and why, with the next thing to press. */
function WatchNote({ note, lift, onPhoto }: { note: string; lift?: number; onPhoto: (files: File[]) => void }) {
  const can = typeof navigator.mediaDevices?.getDisplayMedia === "function";
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="njc-room wd">
      <div className="wd-note" role="status" style={{ bottom: lift }}>
        <p>{note}</p>
        <div>
          {can ? (
            <button type="button" className="njc-btn njc-btn--go" onClick={shareScreen}>
              <ScreenShare size={20} aria-hidden /> Share my screen
            </button>
          ) : (
            <button type="button" className="njc-btn njc-btn--go" onClick={() => file.current?.click()}>
              <Camera size={20} aria-hidden /> Add a photo
            </button>
          )}
          <button type="button" className="njc-btn" onClick={() => screenWatch.stop()}>
            Close
          </button>
        </div>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (!files.length) return;
            onPhoto(files);
            screenWatch.stop();
          }}
        />
      </div>
    </div>
  );
}

function WatchPanel({
  watch,
  blocks,
  floating,
  floatNote,
  onFloat,
  onShrink,
  onAsk,
  onStop,
  onAnswerGate,
  onRerun,
  onFix,
}: {
  watch: WatchState;
  blocks: Block[];
  floating: boolean;
  floatNote: string;
  onFloat?: () => void;
  onShrink: () => void;
  onAsk: (text: string) => void;
  onStop: (blockId: string) => void;
  onAnswerGate: (blockId: string, answer: boolean | "always") => void;
  onRerun: (block: Block) => void;
  onFix?: (fix: ErrorFix) => void;
}) {
  const paused = watch.status === "paused";
  const [text, setText] = useState("");
  const { model, setModel } = useChatModel();
  const running = [...blocks].reverse().find((b) => b.status === "running")?.id;
  const [now, setNow] = useState(() => Date.now());
  const log = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useLayoutEffect(() => {
    if (log.current && stick.current) log.current.scrollTop = log.current.scrollHeight;
  });

  const send = () => {
    const t = text.trim();
    if (!t) return;
    stick.current = true;
    setText("");
    onAsk(t);
  };

  return (
    <section className="wd-panel" aria-label="Jarvis, watching your screen">
      <header className="wd-top">
        <h2>Jarvis</h2>
        {onFloat && !floating && (
          <button type="button" className="njc-btn" onClick={onFloat}>
            <PictureInPicture2 size={20} aria-hidden /> Keep on top
          </button>
        )}
        <button type="button" className="njc-btn" onClick={onShrink}>
          <ChevronDown size={20} aria-hidden /> Shrink
        </button>
      </header>

      <div className="wd-see" data-paused={paused || undefined}>
        <LiveView stream={watch.stream} paused={paused} />
        <p>
          <b>{watch.what}</b>
          {paused ? "Paused. I can't see anything." : `Live now. ${lookedLine(watch.lookedAt, now)}`}
        </p>
      </div>
      {floatNote && <p className="wd-warn">{floatNote}</p>}
      <div className="wd-ctl">
        <PulsatingButton className="wd-stop" pulseColor={paused ? "transparent" : RED} distance="10px" onClick={() => screenWatch.stop()}>
          <span className="wd-dot" aria-hidden /> Stop watching
        </PulsatingButton>
        <button type="button" className="njc-btn" onClick={() => (paused ? screenWatch.resume() : screenWatch.pause())}>
          {paused ? <Play size={20} aria-hidden /> : <Pause size={20} aria-hidden />}
          {paused ? "Watch again" : "Pause"}
        </button>
      </div>

      <div
        ref={log}
        className="wd-log"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
      >
        {blocks.length === 0 && <p className="wd-empty">I can see it. Ask me anything about what&rsquo;s on your screen.</p>}
        {blocks.slice(-12).map((b) => (
          <Turn
            key={b.id}
            block={b}
            onAnswerGate={(yes) => onAnswerGate(b.id, yes)}
            onRerun={() => onRerun(b)}
            onStop={() => onStop(b.id)}
            onFix={onFix}
          />
        ))}
      </div>

      <VoiceRow running={running} onStop={onStop} />
      <div className="wd-type">
        <ChatComposer
          value={text}
          onChange={setText}
          onSend={send}
          // Words typed while it answers still go; with an empty box the button stops it.
          busy={Boolean(running) && !text.trim()}
          onStop={() => running && onStop(running)}
          placeholder="Or type here"
          label="Type to Jarvis"
          // The big Talk row right above is this panel's one microphone.
          mic={false}
          // Its menu opens on the page, which a floating window cannot show.
          model={floating ? undefined : { value: model, onChange: setModel }}
        />
      </div>
    </section>
  );
}

/** What is really being shared, playing. */
function LiveView({ stream, paused }: { stream: MediaStream | null; paused: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) {
      void el.play().catch(() => {
        // Fine to ignore: it is muted, and a refusal only leaves this small
        // picture still. What Jarvis sees is read off the stream, not off this.
      });
    }
    return () => {
      el.srcObject = null;
    };
  }, [stream]);
  return (
    <span className="wd-live" data-paused={paused || undefined}>
      <video ref={ref} muted playsInline autoPlay aria-label="Live picture of your shared screen" />
    </span>
  );
}

function VoiceRow({ running, onStop }: { running?: string; onStop: (blockId: string) => void }) {
  const hub = useHubVoice();
  if (!hub) return null;
  const { state, heard, error, supported, level } = hub.voice;
  if (!supported) {
    return <p className="wd-warn">This browser can&rsquo;t listen. Chrome or Edge can. You can still type.</p>;
  }
  const words =
    state === "hearing"
      ? { title: heard || "Listening", sub: heard ? "Listening" : "Go ahead. Tap when you want me to stop listening." }
      : state === "thinking"
        ? { title: "Looking", sub: "Tap to cancel." }
        : state === "speaking"
          ? { title: "Answering", sub: "Tap to cut in and say something." }
          : { title: "Talk to me", sub: "Tap once. I keep listening after each answer." };
  const live = state === "hearing" || state === "thinking" || state === "speaking";
  return (
    <button
      type="button"
      className="wd-voice"
      data-state={state}
      onClick={() => {
        if (state === "thinking" && running) onStop(running);
        void hub.converse();
      }}
    >
      <span className="wd-core" style={{ ["--level" as string]: live ? level : 0 }}>
        {live && <Ripple reach={1.25} />}
        {live ? (
          <span className="wd-wave" aria-hidden>
            <i /><i /><i /><i />
          </span>
        ) : (
          <Mic size={32} strokeWidth={2.2} aria-hidden />
        )}
      </span>
      <span className="wd-voice__words" aria-live="polite">
        <b>{words.title}</b>
        <span className={error ? "is-err" : undefined}>{error || words.sub}</span>
      </span>
    </button>
  );
}
