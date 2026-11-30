"use client";

// A spoken conversation: press once, then just talk.
//
//   listening → you speak → thinking → he answers → listening again
//
// until it is pressed off, or nobody has said anything for a while. The
// microphone is closed while he thinks and talks, so he can never hear himself
// and answer his own answer. Cutting him off is `interrupt` (the button, or
// speaking again after it).
//
// Hears through LiveTalking on this PC when its recognizer is ready, otherwise
// through the browser. Used by the Realtime Agent and the TikTok Live agent;
// Jarvis's Chat has its own (useWakeVoice), with a wake word and tools.

import { useCallback, useEffect, useRef, useState } from "react";
import { HEARING_MARK, LocalRecognition, localAsrAvailable } from "@/lib/ai-live-studio/localRecognition";

export type TalkState = "off" | "listening" | "hearing" | "thinking" | "speaking";

interface RecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type Ctor = new () => RecognitionLike;

/** Nobody has spoken for this long: let go of the microphone. */
export const QUIET_OFF_MS = 120_000;
/** The browser's recognizer says words as they come; this much silence ends the sentence. */
const BROWSER_PAUSE_MS = 1_100;

async function ears(): Promise<Ctor | null> {
  if (await localAsrAvailable(true)) return LocalRecognition as unknown as Ctor;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface TalkOptions {
  /** What he says back. Throw an Error with a plain sentence when he can't. */
  think: (text: string) => Promise<string>;
  /** Say it; resolve when the last word is out. */
  say: (text: string) => Promise<void>;
  /** Stop him mid-sentence. */
  hush: () => void;
}

export interface Talk {
  state: TalkState;
  on: boolean;
  /** What is being heard, as it is heard. */
  heard: string;
  error: string;
  toggle: () => void;
  stop: () => void;
  /** Say something to him in text — the same turn, without the microphone. */
  send: (text: string) => Promise<void>;
  /** Cut him off and, in a conversation, listen again. */
  interrupt: () => void;
}

export function useTalk({ think, say, hush }: TalkOptions): Talk {
  const [state, setStateNow] = useState<TalkState>("off");
  const [on, setOn] = useState(false);
  const [heard, setHeard] = useState("");
  const [error, setError] = useState("");

  const fns = useRef({ think, say, hush });
  fns.current = { think, say, hush };
  const onRef = useRef(false);
  const rec = useRef<RecognitionLike | null>(null);
  const turn = useRef(0);
  const busy = useRef(false);
  const lastSound = useRef(0);
  const opening = useRef(false);
  const failures = useRef(0);

  const setState = useCallback((s: TalkState) => setStateNow(s), []);

  const closeEars = useCallback(() => {
    const r = rec.current;
    rec.current = null;
    if (!r) return;
    r.onend = null;
    r.onresult = null;
    r.onerror = null;
    try {
      r.abort();
    } catch {
      /* already closed */
    }
  }, []);

  const stop = useCallback(() => {
    onRef.current = false;
    turn.current += 1;
    busy.current = false;
    closeEars();
    fns.current.hush();
    setOn(false);
    setHeard("");
    setState("off");
  }, [closeEars, setState]);

  // The two call each other: a turn ends by listening, and listening starts a turn.
  const listenRef = useRef<() => Promise<void>>(async () => {});

  const takeTurn = useCallback(
    async (text: string) => {
      const words = text.trim();
      if (!words || busy.current) return;
      busy.current = true;
      const mine = (turn.current += 1);
      closeEars();
      setHeard(words);
      setError("");
      setState("thinking");
      try {
        const reply = await fns.current.think(words);
        if (mine !== turn.current) return;
        if (reply) {
          setState("speaking");
          await fns.current.say(reply);
        }
      } catch (e) {
        if (mine === turn.current) setError(e instanceof Error && e.message ? e.message : "Alex couldn't answer that. Try again.");
      } finally {
        if (mine === turn.current) {
          busy.current = false;
          setHeard("");
          lastSound.current = Date.now();
          if (onRef.current) void listenRef.current();
          else setState("off");
        }
      }
    },
    [closeEars, setState],
  );

  const listen = useCallback(async () => {
    if (!onRef.current || busy.current || rec.current || opening.current) return;
    opening.current = true;
    const C = await ears().finally(() => {
      opening.current = false;
    });
    if (!onRef.current || busy.current || rec.current) return;
    if (!C) {
      stop();
      setError("This browser can't listen. Use Chrome or Edge.");
      return;
    }
    const r = new C();
    const local = (C as unknown) === LocalRecognition;
    r.continuous = true;
    r.interimResults = true;
    r.lang = "en-US";
    let words = "";
    let pause: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (pause) clearTimeout(pause);
      pause = null;
      const said = words.trim();
      words = "";
      if (said) void takeTurn(said);
    };
    r.onresult = (e) => {
      if (rec.current !== r || busy.current) return;
      failures.current = 0;
      lastSound.current = Date.now();
      let interim = "";
      let final = "";
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const t = e.results[i][0]?.transcript ?? "";
        if (e.results[i].isFinal) final += `${t} `;
        else interim += t;
      }
      setState("hearing");
      if (interim.trim() === HEARING_MARK) interim = "";
      if (local) {
        // A whole sentence at a time, already ended by its own pause detector.
        if (final.trim()) {
          words = final;
          finish();
        }
        return;
      }
      if (final.trim()) words = `${words} ${final}`;
      setHeard(`${words} ${interim}`.trim());
      if (pause) clearTimeout(pause);
      if (!words.trim() && interim.trim()) {
        // Chrome can sit on an interim for ever; take it after a longer pause.
        pause = setTimeout(() => {
          words = interim;
          finish();
        }, BROWSER_PAUSE_MS * 2);
      } else pause = setTimeout(finish, BROWSER_PAUSE_MS);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        stop();
        setError("The microphone is blocked. Allow it in the address bar, then press Talk again.");
      } else if (e.error !== "no-speech" && e.error !== "aborted") {
        failures.current += 1;
        if (failures.current >= 5) {
          stop();
          setError("The microphone keeps dropping out. Check it's plugged in, then press Talk again.");
        }
      }
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      // Browsers end a session by themselves; that is the normal path back.
      if (onRef.current && !busy.current) setTimeout(() => void listenRef.current(), 250 * (1 + failures.current));
    };
    rec.current = r;
    setState("listening");
    try {
      r.start();
    } catch {
      rec.current = null;
      setTimeout(() => void listenRef.current(), 600);
    }
  }, [setState, stop, takeTurn]);
  listenRef.current = listen;

  const toggle = useCallback(() => {
    if (onRef.current) return stop();
    onRef.current = true;
    failures.current = 0;
    lastSound.current = Date.now();
    setOn(true);
    setError("");
    void listen();
  }, [listen, stop]);

  const interrupt = useCallback(() => {
    turn.current += 1;
    busy.current = false;
    fns.current.hush();
    setHeard("");
    if (onRef.current) void listenRef.current();
    else setState("off");
  }, [setState]);

  // "Hearing" is only while words are arriving.
  useEffect(() => {
    if (state !== "hearing") return;
    const t = setInterval(() => {
      if (Date.now() - lastSound.current > 1_500) setStateNow((s) => (s === "hearing" ? "listening" : s));
    }, 400);
    return () => clearInterval(t);
  }, [state]);

  // Nobody there: give the microphone back rather than listen to a room for ever.
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => {
      if (!busy.current && Date.now() - lastSound.current > QUIET_OFF_MS) stop();
    }, 5_000);
    return () => clearInterval(t);
  }, [on, stop]);

  // Leaving the tab or the page lets go of the microphone.
  useEffect(() => {
    const onHide = () => document.hidden && onRef.current && stop();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      onRef.current = false;
      turn.current += 1;
      closeEars();
    };
  }, [closeEars, stop]);

  return { state, on, heard, error, toggle, stop, send: takeTurn, interrupt };
}
