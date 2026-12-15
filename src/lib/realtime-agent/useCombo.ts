"use client";

// ---------------------------------------------------------------------------
// The owner's own face, with Google's brain behind it.
//
//   microphone ──> Gemini Live ──> PCM audio ──> Anam ──> the owner's face
//   camera/screen ──┘                              lip-synced to that audio
//
// Two sessions, opened together and ended together. Google hears, thinks and
// sees; Anam does nothing but wear the face. Neither half knows about the
// other — this hook is the only place they meet, and the join is one line:
// Google's `inlineData.data` goes to Anam's `sendAudioChunk`.
//
// Why bother, when the Gemini agent already draws a face: that one needs
// `avatar_config.customized_avatar` for the owner's OWN face, and that is
// allowlisted. This asks Google for audio only, which nothing gates. See
// combo.ts for the measurement.
//
// Three things are easy to get wrong here and all three are silent:
//
//   * The Anam stream's sample rate. Read from the mime Google sends, not
//     assumed — the wrong rate lip-syncs a chipmunk and errors nowhere.
//   * `disableInputAudio: true` on the Anam client. Without it there are two
//     microphones on one conversation, which is echo, and Anam's own voice
//     detection fights the mic feeding Google.
//   * Ending the turn. Anam needs `endSequence()` when Google stops talking,
//     or the face keeps waiting for audio that is not coming.
//
// And the money: Google bills by the minute, Anam spends the month's free
// seconds from session start whether anyone talks or not. So stop() runs on
// unmount, on switching agent, and on leaving the page — and reports the
// seconds used, the same as the API agent.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";

import {
  COMBO_VIDEO_ID,
  anamAudioConfig,
  comboCapSec,
  type ComboBlocker,
} from "./combo";
import { AUDIO_IN, NO_USAGE, VIDEO_IN, audioFrame, costOf, limitState, videoFrame, type Usage } from "./gemini";
import { toBase64, toPcm16 } from "./pcm";
import type { MinutesView } from "./useAnam";
import { readVoiceChoice, type VoiceChoice } from "./voices";

export { COMBO_VIDEO_ID };

export type ComboState = "idle" | "checking" | "unset" | "connecting" | "live";
export type ComboFeed = "none" | "camera" | "screen";

export interface ComboLine {
  role: "you" | "agent";
  text: string;
}

export interface ComboFace {
  state: ComboState;
  blocker: ComboBlocker;
  error: string | null;
  note: string;
  speaking: boolean;
  /** Google's side of the bill. Anam's free seconds are in `minutes`. */
  usage: Usage;
  elapsed: number;
  leftSec: number;
  lines: ComboLine[];
  feed: ComboFeed;
  feedStream: MediaStream | null;
  /** Whose face is on screen, and whether the owner built it from a photo. */
  avatar: string;
  own: boolean;
  /** The worn face's Anam id and hosted still (a hint: it expires). */
  faceId: string;
  faceImage: string | null;
  /** Google's voice — the one you hear — and whether the photo picked it. */
  speaks: VoiceChoice | null;
  project: string;
  account: string;
  minutes: MinutesView | null;
  start: () => void;
  stop: (why?: string) => void;
  setFeed: (f: ComboFeed) => void;
  recheck: () => void;
}

const SESSION_URL = "/api/realtime-agent/combo/session";
const MINUTES_URL = "/api/realtime-agent/anam/minutes";

/** Its own processor name, so it can never collide with the Gemini agent's. */
const WORKLET = `
class ComboTap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) this.port.postMessage(new Float32Array(ch));
    return true;
  }
}
registerProcessor('rta-combo-tap', ComboTap);
`;

/** Anam's audio-passthrough stream, kept loose so this file needs no build-time import. */
interface AudioIn {
  sendAudioChunk: (data: ArrayBuffer | Uint8Array | string) => void;
  endSequence: () => void;
}

interface Client {
  streamToVideoElement: (id: string) => Promise<void>;
  createAgentAudioInputStream: (cfg: { encoding: string; sampleRate: number; channels: number }) => AudioIn;
  interruptPersona: () => void;
  stopStreaming: () => Promise<void>;
  addListener: (event: string, cb: (...args: unknown[]) => void) => void;
}

export function useCombo(active: boolean, limit: number | null): ComboFace {
  const [state, setState] = useState<ComboState>("idle");
  const [blocker, setBlocker] = useState<ComboBlocker>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [usage, setUsage] = useState<Usage>(NO_USAGE);
  const [elapsed, setElapsed] = useState(0);
  const [lines, setLines] = useState<ComboLine[]>([]);
  const [feed, setFeedState] = useState<ComboFeed>("none");
  const [feedStream, setFeedStream] = useState<MediaStream | null>(null);
  const [avatar, setAvatar] = useState("");
  const [own, setOwn] = useState(false);
  const [faceId, setFaceId] = useState("");
  const [faceImage, setFaceImage] = useState<string | null>(null);
  const [speaks, setSpeaks] = useState<VoiceChoice | null>(null);
  const [project, setProject] = useState("");
  const [account, setAccount] = useState("");
  const [minutes, setMinutes] = useState<MinutesView | null>(null);

  const ws = useRef<WebSocket | null>(null);
  const anam = useRef<Client | null>(null);
  const audioIn = useRef<AudioIn | null>(null);
  const mic = useRef<{ ctx: AudioContext; node: AudioWorkletNode; src: MediaStreamAudioSourceNode; stream: MediaStream } | null>(null);
  const media = useRef<{ stream: MediaStream; timer: number } | null>(null);
  const began = useRef(0);
  /** When Anam's session opened — what the month's free seconds are counted from. */
  const faceSince = useRef<number | null>(null);
  const usageRef = useRef<Usage>(NO_USAGE);
  const speakingSince = useRef(0);
  const feedRef = useRef<ComboFeed>("none");
  const capRef = useRef(comboCapSec());
  const starting = useRef(false);
  const stopRef = useRef<(why?: string) => void>(() => undefined);

  const bump = useCallback((k: keyof Usage, seconds: number) => {
    usageRef.current = { ...usageRef.current, [k]: usageRef.current[k] + seconds };
    setUsage(usageRef.current);
  }, []);

  /** Tell the hub how many of Anam's free seconds that session used. Nothing
   *  waits on it; `keepalive` is what carries it through the page closing. */
  const report = useCallback((seconds: number) => {
    if (seconds <= 0) return;
    const body = JSON.stringify({ seconds });
    try {
      void fetch(MINUTES_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      })
        .then((r) => r.json())
        .then((m: MinutesView) => setMinutes(m))
        .catch(() => undefined);
    } catch {
      navigator.sendBeacon?.(MINUTES_URL, new Blob([body], { type: "text/plain" }));
    }
  }, []);

  // --- ending both halves ---------------------------------------------------

  const stop = useCallback(
    (why?: string) => {
      if (why) setNote(why);
      starting.current = false;

      const m = mic.current;
      mic.current = null;
      if (m) {
        try {
          m.node.disconnect();
          m.src.disconnect();
          m.stream.getTracks().forEach((t) => t.stop());
          void m.ctx.close();
        } catch {
          /* already gone */
        }
      }

      const feedIn = media.current;
      media.current = null;
      if (feedIn) {
        clearInterval(feedIn.timer);
        feedIn.stream.getTracks().forEach((t) => t.stop());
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

      // The face half. Count its seconds before letting go of when it opened.
      audioIn.current = null;
      const client = anam.current;
      anam.current = null;
      const since = faceSince.current;
      faceSince.current = null;
      if (since) report(Math.ceil((Date.now() - since) / 1000));
      if (client) void client.stopStreaming().catch(() => undefined);

      began.current = 0;
      speakingSince.current = 0;
      setSpeaking(false);
      setState((s) => (s === "live" || s === "connecting" ? "idle" : s));
    },
    [report],
  );
  stopRef.current = stop;

  // --- the camera and the screen -------------------------------------------
  // Straight to Google, one JPEG a second. This is the half the other agents
  // cannot do at all, and it goes nowhere near Anam.

  const setFeed = useCallback(
    (want: ComboFeed) => {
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
          // `realtime_input.video`, NOT media_chunks: Vertex reads media_chunks
          // as audio and closes the socket on a JPEG. See videoFrame.
          socket.send(JSON.stringify(videoFrame(data)));
          bump("videoInSec", 1 / VIDEO_IN.fps);
        }, 1000 / VIDEO_IN.fps);
        media.current = { stream, timer };
      })();
    },
    [bump],
  );

  // --- starting both halves -------------------------------------------------

  const start = useCallback(() => {
    if (ws.current || anam.current || starting.current) return;
    starting.current = true;
    setError(null);
    setBlocker(null);
    setLines([]);
    usageRef.current = NO_USAGE;
    setUsage(NO_USAGE);
    setElapsed(0);
    setState("connecting");
    setNote("Opening Google's line and your face…");

    void (async () => {
      // --- ask for both sessions in one go --------------------------------
      let geminiUrl: string;
      let setup: unknown;
      let sessionToken: string;
      try {
        const res = await fetch(SESSION_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const body = (await res.json().catch(() => ({}))) as {
          gemini?: { url?: string; setup?: unknown };
          anam?: { sessionToken?: string };
          avatar?: string;
          own?: boolean;
          project?: string;
          account?: string;
          minutes?: MinutesView;
          capSec?: number;
          error?: string;
          blocker?: ComboBlocker;
        };
        if (body.minutes) setMinutes(body.minutes);
        if (!res.ok || !body.gemini?.url || !body.gemini?.setup || !body.anam?.sessionToken) {
          setBlocker(body.blocker ?? null);
          if (body.error) setError(body.error);
          // A missing key is "not set up"; a used-up month is not.
          setState(body.blocker && body.blocker !== "no-minutes" ? "unset" : "idle");
          setNote("");
          starting.current = false;
          return;
        }
        geminiUrl = body.gemini.url;
        setup = body.gemini.setup;
        sessionToken = body.anam.sessionToken;
        setAvatar(body.avatar ?? "");
        setOwn(Boolean(body.own));
        setProject(body.project ?? "");
        setAccount(body.account ?? "");
        capRef.current = body.capSec ?? comboCapSec(body.minutes?.leftSeconds);
      } catch {
        setError("Couldn't reach the hub to open a session.");
        setState("idle");
        setNote("");
        starting.current = false;
        return;
      }

      // --- the face first --------------------------------------------------
      // Anam goes up before Google starts talking, so the first words have a
      // face to come out of rather than arriving at an empty <video>.
      setNote("Putting your face on…");
      let client: Client;
      try {
        const { createClient } = (await import("@anam-ai/js-sdk")) as unknown as {
          createClient: (token: string, opts?: Record<string, unknown>) => Client;
        };
        // Anam must NOT open a microphone: the one mic on this page feeds
        // Google. Two mics on one conversation is echo, and Anam's own voice
        // detection would fight the tap below.
        client = createClient(sessionToken, { disableInputAudio: true });
        anam.current = client;
        client.addListener("CONNECTION_CLOSED", () => {
          // The face went away: there is nothing to put Google's voice on, so
          // the whole agent ends rather than talking into a blank panel.
          if (anam.current) stopRef.current("Your face's session closed. Starting him again opens a new one.");
        });
        await client.streamToVideoElement(COMBO_VIDEO_ID);
        faceSince.current = Date.now();
      } catch {
        anam.current = null;
        setError("Anam couldn't put your face up just now. Google's half is fine — try again.");
        setState("idle");
        setNote("");
        starting.current = false;
        return;
      }

      // --- then the brain --------------------------------------------------
      setNote("Opening the line to Google…");
      const socket = new WebSocket(geminiUrl);
      socket.binaryType = "arraybuffer";
      ws.current = socket;

      /**
       * Google's audio into Anam's face.
       *
       * The stream is made on the FIRST chunk rather than up front, because
       * that is the first moment the real sample rate is known: Google
       * declares it on the chunk (`audio/pcm;rate=24000`). Configuring it from
       * a guess is the chipmunk bug, and it reports no error at all.
       */
      const sendToFace = (b64: string, mime?: string) => {
        const client2 = anam.current;
        if (!client2) return;
        if (!audioIn.current) {
          try {
            audioIn.current = client2.createAgentAudioInputStream(anamAudioConfig(mime));
          } catch {
            setError("Your face couldn't take Google's audio. The voice is playing without it.");
            return;
          }
        }
        try {
          // Google's base64 goes straight across. The SDK takes a string as
          // base64 verbatim, and its byte path encodes with
          // `Array.from(bytes).join("")` — one string allocation per byte, so
          // decoding here only to have it re-encoded would cost ~90,000
          // allocations a sentence for nothing.
          audioIn.current.sendAudioChunk(b64);
        } catch {
          /* a dropped chunk is a glitch, not a reason to end the call */
        }
      };

      /** Google has stopped talking: tell the face, or it waits for more. */
      const endTurn = () => {
        try {
          audioIn.current?.endSequence();
        } catch {
          /* nothing open */
        }
      };

      socket.addEventListener("open", () => {
        socket.send(JSON.stringify(setup));
        began.current = Date.now();
        setState("live");
        setNote("");
        starting.current = false;
        void openMic(socket);
      });

      socket.addEventListener("message", (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(typeof ev.data === "string" ? ev.data : new TextDecoder().decode(ev.data));
        } catch {
          return;
        }
        // Vertex answers in snake_case, the SDK in camelCase. Read both rather
        // than betting on one.
        const content = (msg.serverContent ?? msg.server_content) as
          | {
              modelTurn?: { parts?: unknown[] };
              model_turn?: { parts?: unknown[] };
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
          const inline =
            (p as { inlineData?: { data?: string; mimeType?: string } }).inlineData ??
            (p as { inline_data?: { data?: string; mime_type?: string } }).inline_data;
          if (inline?.data) {
            if (!speakingSince.current) {
              speakingSince.current = Date.now();
              setSpeaking(true);
            }
            const mime =
              (inline as { mimeType?: string }).mimeType ?? (inline as { mime_type?: string }).mime_type;
            sendToFace(inline.data, mime);
          }
        }

        // Barge-in: Google abandons its turn, so the face must drop what it
        // was about to say instead of finishing a sentence nobody wants.
        if (content.interrupted) {
          try {
            anam.current?.interruptPersona();
          } catch {
            /* nothing to cut short */
          }
        }
        if (content.interrupted || content.turnComplete || content.turn_complete) {
          endTurn();
          if (speakingSince.current) {
            bump("audioOutSec", (Date.now() - speakingSince.current) / 1000);
            speakingSince.current = 0;
          }
          setSpeaking(false);
        }
      });

      socket.addEventListener("close", (ev) => {
        // This agent sends no avatar_config, so an allowlist close should be
        // impossible here. If Google ever closes with one anyway, say so
        // plainly rather than silently ending.
        const why = /allowlist/i.test(ev.reason ?? "")
          ? "Google closed the session over an allowlist. That shouldn't happen on this agent — nothing here asks Google for a face."
          : ev.code === 1000
            ? ""
            : "Google closed the session. Starting him again opens a new one.";
        stopRef.current(why);
      });

      socket.addEventListener("error", () => {
        setError("The line to Google dropped.");
      });

      // The microphone goes to Google, never to Anam. Its seconds are what
      // Google charges for on the way in, so the clock starts when it opens.
      async function openMic(socket2: WebSocket) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
          });
          const ctx = new AudioContext();
          const blob = new Blob([WORKLET], { type: "application/javascript" });
          await ctx.audioWorklet.addModule(URL.createObjectURL(blob));
          const src = ctx.createMediaStreamSource(stream);
          const node = new AudioWorkletNode(ctx, "rta-combo-tap");
          node.port.onmessage = (e: MessageEvent<Float32Array>) => {
            if (socket2.readyState !== WebSocket.OPEN) return;
            const pcm = toPcm16(e.data, ctx.sampleRate, AUDIO_IN.rate);
            socket2.send(JSON.stringify(audioFrame(toBase64(pcm))));
            bump("audioInSec", e.data.length / ctx.sampleRate);
          };
          src.connect(node);
          // Connected to the destination with no gain: some browsers will not
          // run a worklet that reaches nothing.
          const mute = ctx.createGain();
          mute.gain.value = 0;
          node.connect(mute).connect(ctx.destination);
          mic.current = { ctx, node, src, stream };
        } catch {
          setError("The microphone was refused, so he can't hear you. Allow it and start him again.");
        }
      }
    })();
  }, [bump]);

  // --- the clock, the caps and the limit -----------------------------------
  // THREE things can end this and the soonest wins: Anam's free conversation
  // cap, Google's connection cap, and the owner's spending limit.

  useEffect(() => {
    if (state !== "live") return;
    const t = setInterval(() => {
      const secs = began.current ? (Date.now() - began.current) / 1000 : 0;
      setElapsed(secs);
      if (secs > capRef.current) {
        stopRef.current("That's the cap on one conversation. Start him again and it carries on.");
        return;
      }
      if (limitState(costOf(usageRef.current), limit) === "over") {
        stopRef.current("Stopped at your spending limit. Nothing more was charged.");
      }
    }, 1000);
    return () => clearInterval(t);
  }, [state, limit]);

  // --- are both halves set up? ---------------------------------------------

  const check = useCallback(async () => {
    setState((s) => (s === "idle" ? "checking" : s));
    try {
      const res = await fetch(SESSION_URL);
      const body = (await res.json()) as {
        ready?: boolean;
        blocker?: ComboBlocker;
        avatar?: string;
        own?: boolean;
        faceId?: string;
        faceImage?: string | null;
        speaks?: unknown;
        project?: string;
        account?: string;
        minutes?: MinutesView;
        capSec?: number;
      };
      setAvatar(body.avatar ?? "");
      setOwn(Boolean(body.own));
      setFaceId(body.faceId ?? "");
      setFaceImage(body.faceImage ?? null);
      setSpeaks(readVoiceChoice(body.speaks));
      setProject(body.project ?? "");
      setAccount(body.account ?? "");
      if (body.minutes) setMinutes(body.minutes);
      capRef.current = body.capSec ?? comboCapSec(body.minutes?.leftSeconds);
      if (!body.ready) {
        setBlocker(body.blocker ?? "no-google");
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

  // Switching away, or leaving the page, ends both halves: Google bills by the
  // minute and Anam spends the month's free seconds from session start.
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

  return {
    state,
    blocker,
    error,
    note,
    speaking,
    usage,
    elapsed,
    leftSec: Math.max(0, capRef.current - elapsed),
    lines,
    feed,
    feedStream,
    avatar,
    own,
    faceId,
    faceImage,
    speaks,
    project,
    account,
    minutes,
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
function mergeLine(lines: ComboLine[], role: ComboLine["role"], text: string): ComboLine[] {
  const last = lines[lines.length - 1];
  if (last && last.role === role) {
    const merged = [...lines];
    merged[merged.length - 1] = { role, text: (last.text + text).slice(-2000) };
    return merged;
  }
  return [...lines, { role, text }].slice(-60);
}
