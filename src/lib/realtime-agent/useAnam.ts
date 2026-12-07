"use client";

// ---------------------------------------------------------------------------
// Alex's face, from Anam's API.
//
// The shape deliberately matches `useFace` (the LiveTalking one), so the page
// treats all three agents the same: a state, a way to say a line, a way to cut
// him off, and a way to try again. The one difference is that Anam's SDK
// attaches itself to a <video> by element id rather than handing over a
// MediaStream, so the page renders `<video id={VIDEO_ID}>` for this agent.
//
// Two things are deliberate here, and both are about money:
//
//   * `stop()` runs on unmount, on leaving the page, and on going quiet. Anam
//     bills by the second from session start whether or not anyone is talking,
//     so an abandoned session is the only way this can waste the free minutes.
//   * The session also has a cap on Anam's own side (`maxSessionLengthSeconds`
//     in anam.ts), so even if every stop here failed at once, it ends anyway.
//
// Anam does not think. `say()` is given the finished sentence by the hub's own
// brain, exactly as the other two faces are.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";

import type { Blocker } from "./anam";

export const VIDEO_ID = "anam-face-video";

export type AnamState = "idle" | "checking" | "unset" | "connecting" | "live" | "offline";

export interface AnamFace {
  state: AnamState;
  /** True while he is mid-sentence. */
  speaking: boolean;
  /** Say a line out loud. The words come from the hub, not from Anam. */
  say: (text: string) => Promise<boolean>;
  /** Cut the current line short — barge-in. */
  interrupt: () => Promise<void>;
  /** Open a session (or open one again after it closed). */
  retry: () => void;
  /** End the session now. Safe to call when there isn't one. */
  stop: () => void;
  error: string | null;
  /** What it is doing, or why it can't, in the owner's words. */
  note: string;
  /** What is missing, when that is the reason. */
  blocker: Blocker;
  /** Which face Anam is using, once it has said. */
  avatar: string;
}

/** The SDK's client, kept loose so this file does not import it at build time. */
interface Client {
  streamToVideoElement: (id: string) => Promise<void>;
  talk: (text: string) => Promise<void>;
  interruptPersona: () => void;
  stopStreaming: () => Promise<void>;
  isStreaming: () => boolean;
  addListener: (event: string, cb: (...args: unknown[]) => void) => void;
}

export function useAnam(active: boolean): AnamFace {
  const [state, setState] = useState<AnamState>("idle");
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [blocker, setBlocker] = useState<Blocker>(null);
  const [avatar, setAvatar] = useState("");
  const client = useRef<Client | null>(null);
  const starting = useRef(false);

  const stop = useCallback(() => {
    const c = client.current;
    client.current = null;
    starting.current = false;
    setSpeaking(false);
    setState((s) => (s === "live" || s === "connecting" ? "idle" : s));
    // Fire and forget: the page may be closing, and Anam's own cap ends it regardless.
    if (c) void c.stopStreaming().catch(() => undefined);
  }, []);

  const retry = useCallback(() => {
    if (starting.current || client.current) return;
    starting.current = true;
    setError(null);
    setBlocker(null);
    setState("connecting");
    setNote("Starting him — a few seconds.");
    void (async () => {
      try {
        const res = await fetch("/api/realtime-agent/anam/session", { method: "POST" });
        const body = (await res.json().catch(() => ({}))) as {
          sessionToken?: string;
          avatar?: string;
          error?: string;
          blocker?: Blocker;
        };
        if (!res.ok || !body.sessionToken) {
          setBlocker(body.blocker ?? null);
          setError(body.error ?? "Anam couldn't start a session.");
          setState(body.blocker ? "unset" : "offline");
          setNote("");
          starting.current = false;
          return;
        }
        setAvatar(body.avatar ?? "");
        const { createClient } = (await import("@anam-ai/js-sdk")) as unknown as {
          createClient: (token: string, opts?: Record<string, unknown>) => Client;
        };
        // The page already runs its own microphone and speech recognition, so
        // Anam must not open a second one: two mics on one conversation is
        // echo, and its own voice detection would fight the page's.
        const c = createClient(body.sessionToken, { disableInputAudio: true });
        client.current = c;
        c.addListener("CONNECTION_CLOSED", () => {
          client.current = null;
          starting.current = false;
          setSpeaking(false);
          setState("idle");
          setNote("");
        });
        await c.streamToVideoElement(VIDEO_ID);
        setState("live");
        setNote("");
      } catch {
        client.current = null;
        setError("Anam couldn't start a session just now.");
        setState("offline");
        setNote("");
      } finally {
        starting.current = false;
      }
    })();
  }, []);

  const say = useCallback(async (text: string) => {
    const c = client.current;
    if (!c || !text.trim()) return false;
    setSpeaking(true);
    try {
      await c.talk(text);
      return true;
    } catch {
      setError("He couldn't say that — the session may have ended.");
      return false;
    } finally {
      setSpeaking(false);
    }
  }, []);

  const interrupt = useCallback(async () => {
    try {
      client.current?.interruptPersona();
    } catch {
      /* nothing to cut short */
    }
    setSpeaking(false);
  }, []);

  // Is he set up at all? Asked once when this agent is picked, so the page can
  // say "add a key" instead of offering a button that cannot work.
  useEffect(() => {
    if (!active) return;
    let gone = false;
    setState((s) => (s === "idle" ? "checking" : s));
    void (async () => {
      try {
        const res = await fetch("/api/realtime-agent/anam/session");
        const body = (await res.json()) as { ready?: boolean; blocker?: Blocker };
        if (gone) return;
        if (!body.ready) {
          setBlocker(body.blocker ?? "no-key");
          setState("unset");
        } else {
          setBlocker(null);
          setState((s) => (s === "checking" ? "idle" : s));
        }
      } catch {
        if (!gone) setState((s) => (s === "checking" ? "idle" : s));
      }
    })();
    return () => {
      gone = true;
    };
  }, [active]);

  // Switching away from this agent, or leaving the page, ends the session.
  useEffect(() => {
    if (active) return;
    stop();
  }, [active, stop]);

  useEffect(() => stop, [stop]);

  useEffect(() => {
    if (!active) return;
    const leave = () => stop();
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, [active, stop]);

  return { state, speaking, say, interrupt, retry, stop, error, note, blocker, avatar };
}
