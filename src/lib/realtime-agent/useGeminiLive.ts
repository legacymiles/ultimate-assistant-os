"use client";

// ---------------------------------------------------------------------------
// Talking to Gemini Live, with a face.
//
// This agent is unlike the other three in one way that changes everything:
// Gemini HEARS and THINKS. The hub's brain is not in this loop at all — the
// microphone goes straight to Google and the answer comes back as video with
// the voice already in it. So there is no `say()` here: nothing to say to.
//
// Three details are Google's, not ours, and each one is a silent failure if
// got wrong:
//
//   * Audio in is 16-bit PCM at 16 kHz, little-endian, tagged
//     `audio/pcm;rate=16000`. The browser's AudioContext runs at 48 kHz, so
//     it is downsampled here.
//   * In VIDEO mode the reply arrives as fragmented MP4 with the audio muxed
//     in, fed to a <video> through MediaSource. That is why there is no
//     separate audio playback: the element plays both.
//   * Camera and screen go at ONE frame a second as JPEG. More is refused.
//
// And the money: Google bills this by the minute, so the meter is not
// decoration. It counts the seconds the microphone is actually open, the
// seconds he is actually talking, and the seconds a camera is on — and stops
// the session itself at a limit the owner set.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";

import {
  AUDIO_IN,
  NO_USAGE,
  VIDEO_IN,
  blockerFromClose,
  costOf,
  limitState,
  sessionCapSec,
  type GeminiBlocker,
  type Usage,
} from "./gemini";

export const GEMINI_VIDEO_ID = "gemini-face-video";

export type GeminiState = "idle" | "checking" | "unset" | "connecting" | "live";
export type Feed = "none" | "camera" | "screen";

export interface GeminiLine {
  role: "you" | "agent";
  text: string;
}

export interface GeminiFace {
  state: GeminiState;
  blocker: GeminiBlocker;
  error: string | null;
  note: string;
  /** True while he is answering. */
  speaking: boolean;
  usage: Usage;
  /** Seconds since the session opened. */
  elapsed: number;
  /** Seconds left before Google's own cap ends it. */
  leftSec: number;
  lines: GeminiLine[];
  feed: Feed;
  /** The camera or screen being sent, so the page can show what he sees. */
  feedStream: MediaStream | null;
  project: string;
  region: string;
  /** True when the session opened with the owner's own photo. */
  custom: boolean;
  start: (face: { data: string; mime: string } | null) => void;
  stop: (why?: string) => void;
  setFeed: (f: Feed) => void;
  recheck: () => void;
}

const SESSION_URL = "/api/realtime-agent/gemini/session";

/** 16-bit little-endian PCM from the browser's float samples, downsampled. */
function toPcm16(input: Float32Array, from: number, to: number): ArrayBuffer {
  const ratio = from / to;
  const out = new Int16Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const s = input[Math.floor(i * ratio)] ?? 0;
    // Clamp before scaling: a sample over 1 wraps to a loud click otherwise.
    const c = Math.max(-1, Math.min(1, s));
    out[i] = c < 0 ? c * 0x8000 : c * 0x7fff;
  }
  return out.buffer;
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The audio worklet, inline so it needs no file in /public. */
const WORKLET = `
class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) this.port.postMessage(new Float32Array(ch));
    return true;
  }
}
registerProcessor('rta-tap', Tap);
`;

export function useGeminiLive(active: boolean, limit: number | null): GeminiFace {
  const [state, setState] = useState<GeminiState>("idle");
  const [blocker, setBlocker] = useState<GeminiBlocker>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [usage, setUsage] = useState<Usage>(NO_USAGE);
  const [elapsed, setElapsed] = useState(0);
  const [lines, setLines] = useState<GeminiLine[]>([]);
  const [feed, setFeedState] = useState<Feed>("none");
  const [feedStream, setFeedStream] = useState<MediaStream | null>(null);
  const [project, setProject] = useState("");
  const [region, setRegion] = useState("");
  const [custom, setCustom] = useState(false);

  const ws = useRef<WebSocket | null>(null);
  const audio = useRef<{ ctx: AudioContext; node: AudioWorkletNode; src: MediaStreamAudioSourceNode; mic: MediaStream } | null>(null);
  const media = useRef<{ stream: MediaStream; timer: number } | null>(null);
  const began = useRef(0);
  const usageRef = useRef<Usage>(NO_USAGE);
  const speakingSince = useRef(0);
  const feedRef = useRef<Feed>("none");
  const stopRef = useRef<(why?: string) => void>(() => undefined);

  const bump = useCallback((k: keyof Usage, seconds: number) => {
    usageRef.current = { ...usageRef.current, [k]: usageRef.current[k] + seconds };
    setUsage(usageRef.current);
  }, []);

  // --- ending it ------------------------------------------------------------

  const stop = useCallback((why?: string) => {
    if (why) setNote(why);
    const a = audio.current;
    audio.current = null;
    if (a) {
      try {
        a.node.disconnect();
        a.src.disconnect();
        a.mic.getTracks().forEach((t) => t.stop());
        void a.ctx.close();
      } catch {
        /* already gone */
      }
    }
    const m = media.current;
    media.current = null;
    if (m) {
      clearInterval(m.timer);
      m.stream.getTracks().forEach((t) => t.stop());
    }
    setFeedStream(null);
    setFeedState("none");
    feedRef.current = "none";
    const socket = ws.current;
    ws.current = null;
    try {
      socket?.close(1000, "done");
    } catch {
      /* already closing */
    }
    began.current = 0;
    setSpeaking(false);
    setState((s) => (s === "live" || s === "connecting" ? "idle" : s));
  }, []);
  stopRef.current = stop;

  // --- the camera and the screen -------------------------------------------
  // One frame a second, as JPEG. Google refuses more, and a second feed on the
  // same session is not a thing — picking one replaces the other.

  const setFeed = useCallback(
    (want: Feed) => {
      const old = media.current;
      media.current = null;
      if (old) {
        clearInterval(old.timer);
        old.stream.getTracks().forEach((t) => t.stop());
      }
      setFeedStream(null);
      feedRef.current = want;
      setFeedState(want);
      if (want === "none") return;

      void (async () => {
        let stream: MediaStream;
        try {
          stream =
            want === "camera"
              ? await navigator.mediaDevices.getUserMedia({ video: { width: 768, height: 768 } })
              : await navigator.mediaDevices.getDisplayMedia({ video: true });
        } catch {
          setError(
            want === "camera"
              ? "The camera was refused. Allow it in the browser and press Camera again."
              : "Screen sharing was cancelled.",
          );
          feedRef.current = "none";
          setFeedState("none");
          return;
        }
        // Stopping the share from the browser's own bar must turn the button
        // off too, or the page claims to be sending something it isn't.
        stream.getVideoTracks()[0]?.addEventListener("ended", () => setFeed("none"));
        setFeedStream(stream);

        const el = document.createElement("video");
        el.srcObject = stream;
        el.muted = true;
        await el.play().catch(() => undefined);
        const canvas = document.createElement("canvas");
        canvas.width = VIDEO_IN.width;
        canvas.height = VIDEO_IN.height;
        const ctx = canvas.getContext("2d");

        const timer = window.setInterval(() => {
          const socket = ws.current;
          if (!socket || socket.readyState !== WebSocket.OPEN || !ctx) return;
          ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
          const data = canvas.toDataURL("image/jpeg", 0.7).split(",")[1];
          if (!data) return;
          socket.send(JSON.stringify({ realtime_input: { media_chunks: [{ mime_type: VIDEO_IN.mime, data }] } }));
          bump("videoInSec", 1 / VIDEO_IN.fps);
        }, 1000 / VIDEO_IN.fps);
        media.current = { stream, timer };
      })();
    },
    [bump],
  );

  // --- starting it ----------------------------------------------------------

  const start = useCallback(
    (face: { data: string; mime: string } | null) => {
      if (ws.current) return;
      setError(null);
      setBlocker(null);
      setLines([]);
      usageRef.current = NO_USAGE;
      setUsage(NO_USAGE);
      setElapsed(0);
      setState("connecting");
      setNote("Asking Google for a session…");

      void (async () => {
        let url: string;
        let setup: unknown;
        try {
          const res = await fetch(SESSION_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ face }),
          });
          const body = (await res.json().catch(() => ({}))) as {
            url?: string;
            setup?: unknown;
            error?: string;
            blocker?: GeminiBlocker;
            project?: string;
            region?: string;
            custom?: boolean;
          };
          if (!res.ok || !body.url || !body.setup) {
            setBlocker(body.blocker ?? null);
            setError(body.error ?? "Google wouldn't open a session.");
            setState(body.blocker ? "unset" : "idle");
            setNote("");
            return;
          }
          url = body.url;
          setup = body.setup;
          setProject(body.project ?? "");
          setRegion(body.region ?? "");
          setCustom(Boolean(body.custom));
        } catch {
          setError("Couldn't reach Google. Check the connection and try again.");
          setState("idle");
          setNote("");
          return;
        }

        const socket = new WebSocket(url);
        socket.binaryType = "arraybuffer";
        ws.current = socket;
        setNote("Opening the line…");

        // The face arrives as fragmented MP4 with the voice muxed in, so one
        // <video> plays both. MediaSource is how a stream of fragments becomes
        // a playing element.
        let buffer: SourceBuffer | null = null;
        const queue: Uint8Array[] = [];
        const el = document.getElementById(GEMINI_VIDEO_ID) as HTMLVideoElement | null;
        const source = new MediaSource();
        if (el) el.src = URL.createObjectURL(source);
        source.addEventListener("sourceopen", () => {
          try {
            buffer = source.addSourceBuffer('video/mp4; codecs="avc1.42E01E, mp4a.40.2"');
            buffer.mode = "sequence";
            buffer.addEventListener("updateend", () => {
              const next = queue.shift();
              if (next && buffer && !buffer.updating) buffer.appendBuffer(next as BufferSource);
            });
          } catch {
            setError("This browser can't play Google's avatar video.");
          }
        });
        const feedVideo = (bytes: Uint8Array) => {
          if (!buffer || buffer.updating) {
            queue.push(bytes);
            return;
          }
          try {
            buffer.appendBuffer(bytes as BufferSource);
          } catch {
            queue.push(bytes);
          }
        };

        socket.addEventListener("open", () => {
          socket.send(JSON.stringify(setup));
          began.current = Date.now();
          setState("live");
          setNote("");
          void openMic(socket);
        });

        socket.addEventListener("message", (ev) => {
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(typeof ev.data === "string" ? ev.data : new TextDecoder().decode(ev.data));
          } catch {
            return;
          }
          // Vertex answers in snake_case, the SDK in camelCase. Read both
          // rather than betting on one.
          const content = (msg.serverContent ?? msg.server_content) as
            | {
                modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
                model_turn?: { parts?: { inline_data?: { data?: string; mime_type?: string } }[] };
                interrupted?: boolean;
                turnComplete?: boolean;
                turn_complete?: boolean;
                inputTranscription?: { text?: string };
                input_transcription?: { text?: string };
                outputTranscription?: { text?: string };
                output_transcription?: { text?: string };
              }
            | undefined;
          if (!content) return;

          const heard = content.inputTranscription?.text ?? content.input_transcription?.text;
          if (heard) setLines((l) => mergeLine(l, "you", heard));
          const said = content.outputTranscription?.text ?? content.output_transcription?.text;
          if (said) setLines((l) => mergeLine(l, "agent", said));

          const parts = content.modelTurn?.parts ?? content.model_turn?.parts ?? [];
          for (const p of parts) {
            const inline = (p as { inlineData?: { data?: string }; inline_data?: { data?: string } }).inlineData ??
              (p as { inline_data?: { data?: string } }).inline_data;
            if (inline?.data) {
              if (!speakingSince.current) {
                speakingSince.current = Date.now();
                setSpeaking(true);
              }
              feedVideo(fromBase64(inline.data));
            }
          }

          if (content.interrupted || content.turnComplete || content.turn_complete) {
            if (speakingSince.current) {
              bump("audioOutSec", (Date.now() - speakingSince.current) / 1000);
              speakingSince.current = 0;
            }
            setSpeaking(false);
          }
        });

        socket.addEventListener("close", (ev) => {
          // The reason is the half that actually says which allowlist was hit;
          // the code is the same 1007 for both. See blockerFromClose.
          const why = blockerFromClose(ev.code, ev.reason);
          if (why) setBlocker(why);
          stopRef.current(
            why
              ? ""
              : ev.code === 1000
                ? ""
                : "Google closed the session. Starting him again opens a new one.",
          );
        });

        socket.addEventListener("error", () => {
          setError("The line to Google dropped.");
        });
      })();

      // The microphone. Its seconds are what Google charges for on the way in,
      // so the clock starts when it opens, not when the session does.
      async function openMic(socket: WebSocket) {
        try {
          const mic = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
          });
          const ctx = new AudioContext();
          const blob = new Blob([WORKLET], { type: "application/javascript" });
          await ctx.audioWorklet.addModule(URL.createObjectURL(blob));
          const src = ctx.createMediaStreamSource(mic);
          const node = new AudioWorkletNode(ctx, "rta-tap");
          node.port.onmessage = (e: MessageEvent<Float32Array>) => {
            if (socket.readyState !== WebSocket.OPEN) return;
            const pcm = toPcm16(e.data, ctx.sampleRate, AUDIO_IN.rate);
            socket.send(
              JSON.stringify({
                realtime_input: { media_chunks: [{ mime_type: AUDIO_IN.mime, data: toBase64(pcm) }] },
              }),
            );
            bump("audioInSec", e.data.length / ctx.sampleRate);
          };
          src.connect(node);
          // Connected to the destination with no gain: some browsers will not
          // run a worklet that reaches nothing.
          const mute = ctx.createGain();
          mute.gain.value = 0;
          node.connect(mute).connect(ctx.destination);
          audio.current = { ctx, node, src, mic };
        } catch {
          setError("The microphone was refused, so he can't hear you. Allow it and start him again.");
        }
      }
    },
    [bump],
  );

  // --- the clock, the cap and the limit ------------------------------------

  useEffect(() => {
    if (state !== "live") return;
    const t = setInterval(() => {
      const secs = began.current ? (Date.now() - began.current) / 1000 : 0;
      setElapsed(secs);
      // Google's own cap, said before it happens rather than after.
      if (secs > sessionCapSec(feedRef.current !== "none")) {
        stopRef.current("Google caps a session at this length. Start him again and it carries on.");
        return;
      }
      if (limitState(costOf(usageRef.current), limit) === "over") {
        stopRef.current("Stopped at your spending limit. Nothing more was charged.");
      }
    }, 1000);
    return () => clearInterval(t);
  }, [state, limit]);

  // --- is he set up at all? -------------------------------------------------

  const check = useCallback(async () => {
    setState((s) => (s === "idle" ? "checking" : s));
    try {
      const res = await fetch(SESSION_URL);
      const body = (await res.json()) as { ready?: boolean; blocker?: GeminiBlocker; project?: string; region?: string };
      setProject(body.project ?? "");
      setRegion(body.region ?? "");
      if (!body.ready) {
        setBlocker(body.blocker ?? "no-credentials");
        setState("unset");
      } else {
        setBlocker(null);
        setState((s) => (s === "checking" || s === "unset" ? "idle" : s));
      }
    } catch {
      setState((s) => (s === "checking" ? "idle" : s));
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void check();
  }, [active, check]);

  // Switching away, or leaving the page, ends it — Google bills by the minute.
  useEffect(() => {
    if (active) return;
    stopRef.current();
  }, [active]);

  useEffect(() => () => stopRef.current(), []);

  useEffect(() => {
    if (!active) return;
    const leave = () => stopRef.current();
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, [active]);

  const leftSec = Math.max(0, sessionCapSec(feed !== "none") - elapsed);

  return {
    state,
    blocker,
    error,
    note,
    speaking,
    usage,
    elapsed,
    leftSec,
    lines,
    feed,
    feedStream,
    project,
    region,
    custom,
    start,
    stop,
    setFeed,
    recheck: () => void check(),
  };
}

/**
 * Transcripts arrive in pieces. Appending each piece as its own line turns one
 * sentence into eight; merging into the last line of the same speaker is what
 * makes it read as speech.
 */
function mergeLine(lines: GeminiLine[], role: GeminiLine["role"], text: string): GeminiLine[] {
  const last = lines[lines.length - 1];
  if (last && last.role === role) {
    const merged = [...lines];
    merged[merged.length - 1] = { role, text: (last.text + text).slice(-2000) };
    return merged;
  }
  return [...lines, { role, text }].slice(-60);
}
