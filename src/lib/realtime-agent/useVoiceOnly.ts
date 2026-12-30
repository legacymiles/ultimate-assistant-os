"use client";

// A voice without LiveTalking: the 3D agent's, and what speaks when the real
// face can't. The hub's voice server when there is one, else the browser's.
// Exposes the same analyser and speech clock the 3D head's mouth already reads.

import { useCallback, useEffect, useRef } from "react";
import type { SpeechClock } from "@/lib/new-jarvis/useWakeVoice";
import { loadVoiceSettings, ttsBody } from "@/lib/voice-settings/settings";
import { phononSpeak } from "@/lib/voice-settings/localPhonon";

export function useVoiceOnly() {
  const analyser = useRef<AnalyserNode | null>(null);
  const speech = useRef<SpeechClock>({ text: "", startedAt: 0, interruptedAt: 0 });
  const audio = useRef<HTMLAudioElement | null>(null);
  const ctx = useRef<AudioContext | null>(null);

  const hush = useCallback(() => {
    if (speech.current.startedAt) speech.current = { ...speech.current, startedAt: 0, interruptedAt: performance.now() };
    audio.current?.pause();
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, []);

  const fromServer = useCallback(async (text: string): Promise<boolean> => {
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ttsBody(text, loadVoiceSettings())),
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("audio")) return false;
      const url = URL.createObjectURL(await res.blob());
      const el = new Audio(url);
      audio.current = el;
      try {
        ctx.current ??= new AudioContext();
        await ctx.current.resume().catch(() => undefined);
        // Routing is one-way: into a context that isn't running, it would be silent.
        if (ctx.current.state === "running") {
          const a = ctx.current.createAnalyser();
          a.fftSize = 512;
          const src = ctx.current.createMediaElementSource(el);
          src.connect(a);
          src.connect(ctx.current.destination);
          analyser.current = a;
        }
        await el.play();
        speech.current = { ...speech.current, text, startedAt: performance.now(), boundary: undefined };
        await new Promise<void>((done) => {
          el.onended = el.onpause = el.onerror = () => done();
        });
        return true;
      } finally {
        URL.revokeObjectURL(url);
        audio.current = null;
        analyser.current = null;
      }
    } catch {
      return false;
    }
  }, []);

  const fromBrowser = useCallback(async (text: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text);
    u.onstart = () => {
      speech.current = { ...speech.current, text, startedAt: performance.now(), boundary: undefined };
    };
    u.onboundary = (e) => {
      const at = speech.current.startedAt;
      if (at) speech.current = { ...speech.current, boundary: { charIndex: e.charIndex, atMs: performance.now() - at } };
    };
    await new Promise<void>((done) => {
      // Some voices never report the end; the mic must come back anyway.
      const cap = setTimeout(done, Math.max(4_000, text.length * 110));
      u.onend = u.onerror = () => {
        clearTimeout(cap);
        done();
      };
      window.speechSynthesis.speak(u);
    });
  }, []);

  const say = useCallback(async (text: string) => {
    if (!(await fromServer(text))) await fromBrowser(text);
    speech.current = { ...speech.current, startedAt: 0 };
  }, [fromBrowser, fromServer]);

  useEffect(
    () => () => {
      hush();
      void ctx.current?.close().catch(() => undefined);
      ctx.current = null;
    },
    [hush],
  );

  return { say, hush, analyser, speech };
}
