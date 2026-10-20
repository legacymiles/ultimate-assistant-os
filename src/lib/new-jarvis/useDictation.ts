"use client";

// ---------------------------------------------------------------------------
// Tap the mic, say it, see it typed. For text boxes that build something
// (Studio's composer and its chat), where what is wanted is the words in the
// box to read over and send — not a spoken command that goes off on its own,
// which is what the wake-word voice in the Chat tab does.
//
// The browser's own speech recognition: free, no key, nothing leaves the
// device until it is text. Chrome ends a continuous session by itself after a
// while; while the mic is meant to be on, it is quietly restarted, and what was
// already heard is kept.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { dictated, dictationError } from "./dictation";

interface Recognition extends EventTarget {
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

function ctor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface UseDictation {
  supported: boolean;
  listening: boolean;
  error: string;
  toggle: () => void;
  stop: () => void;
}

/**
 * `read` returns what is in the box right now (taken when the mic turns on);
 * `write` puts the box's new text in. The hook never owns the text.
 */
export function useDictation(read: () => string, write: (text: string) => void): UseDictation {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false);
  const base = useRef("");
  const spoken = useRef("");
  const io = useRef({ read, write });
  io.current = { read, write };

  useEffect(() => setSupported(Boolean(ctor())), []);

  const stop = useCallback(() => {
    wanted.current = false;
    setListening(false);
    try {
      rec.current?.stop();
    } catch {
      /* already stopped */
    }
  }, []);

  const begin = useCallback(() => {
    const C = ctor();
    if (!C) return;
    const r = new C();
    r.continuous = true;
    r.interimResults = true;
    r.lang = typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US";
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const piece = e.results[i][0]?.transcript ?? "";
        if (e.results[i].isFinal) spoken.current = `${spoken.current} ${piece}`;
        else interim += ` ${piece}`;
      }
      io.current.write(dictated(base.current, spoken.current, interim));
    };
    r.onerror = (e) => {
      const msg = dictationError(e.error);
      if (msg) {
        setError(msg);
        wanted.current = false;
        setListening(false);
      }
    };
    r.onend = () => {
      // Chrome ends sessions on its own; keep going while the mic is meant to be on.
      if (wanted.current) {
        try {
          r.start();
          return;
        } catch {
          /* fall through to off */
        }
      }
      wanted.current = false;
      setListening(false);
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      setError("The microphone is busy — try again in a moment.");
      wanted.current = false;
    }
  }, []);

  const toggle = useCallback(() => {
    if (wanted.current) return stop();
    setError("");
    base.current = io.current.read();
    spoken.current = "";
    wanted.current = true;
    begin();
  }, [begin, stop]);

  useEffect(
    () => () => {
      wanted.current = false;
      try {
        rec.current?.abort();
      } catch {
        /* gone */
      }
    },
    [],
  );

  return { supported, listening, error, toggle, stop };
}
