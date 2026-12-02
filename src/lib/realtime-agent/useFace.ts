"use client";

// One photoreal face over WebRTC, local or on the pod.
//
// This is the handshake AI Live Studio already uses (`useStudio.ts`), kept the
// same on purpose — it is the one known to work against LiveTalking:
//   · `iceServers: []` — a STUN round trip buys nothing for 127.0.0.1 and
//     delays the answer
//   · the stream comes from `e.streams[0]`, not from tracks assembled by hand
//   · the whole SDP goes in one offer, so ICE gathering is awaited first
//
// The part that makes it an agent rather than a video: `sessionid` from the
// answer. Without it you can see the face but cannot say anything to it.

import { useCallback, useEffect, useRef, useState } from "react";
import { LiveTalking } from "@/lib/ai-live-studio/livetalking";
import { ensureFace, isLocalFace, type LaunchFix } from "@/lib/live-face/launch";
import { linePieces, untilQuiet } from "@/lib/live-face/quiet";
import { MOVE_MS, nextIdleMs, pickAfterLine, pickIdle, type Move } from "@/lib/new-jarvis/avatar/moves";
import { speechMsForText } from "@/lib/new-jarvis/avatar/wav";

export type FaceState = "idle" | "checking" | "waking" | "offline" | "connecting" | "live";

/** LiveTalking's own voice (Edge). Suits Alex. */
const VOICE = "en-US-AndrewNeural";

export interface Face {
  state: FaceState;
  /** Attach to a <video>. Null until the first track arrives. */
  stream: MediaStream | null;
  /** True while the avatar is mid-sentence. */
  speaking: boolean;
  /** Say a line and wait for the last word. LiveTalking does the voice and the lip sync. */
  say: (text: string) => Promise<boolean>;
  /** Cut the current line short — barge-in. */
  interrupt: () => Promise<void>;
  /** Wake the face on this PC, or connect again. */
  retry: () => void;
  error: string | null;
  /** What it is doing while it wakes up, or why it couldn't. */
  note: string;
  fix: LaunchFix;
}

const OFFLINE: Pick<Face, "state" | "stream" | "speaking" | "error" | "note" | "fix"> = {
  state: "offline",
  stream: null,
  speaking: false,
  error: null,
  note: "",
  fix: "retry",
};

/**
 * @param base  LiveTalking's address, or null to stay disconnected.
 * @param label What to call it when something goes wrong, in the owner's words.
 */
export interface FaceOptions {
  /** A TURN relay: the rented face's pod takes no UDP, so its picture can only come through one. */
  iceServers?: RTCIceServer[];
}

export function useFace(base: string | null, label: string, opts: FaceOptions = {}): Face {
  const [state, setState] = useState<FaceState>("idle");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [fix, setFix] = useState<LaunchFix>("retry");
  const [attempt, setAttempt] = useState(0);
  const cut = useRef(false);
  const talking = useRef(false);
  const actingUntil = useRef(0);
  const lastMove = useRef<string | null>(null);

  const iceRef = useRef(opts.iceServers);
  iceRef.current = opts.iceServers;
  const peer = useRef<RTCPeerConnection | null>(null);
  const session = useRef<string>("");
  const client = useRef<LiveTalking | null>(null);

  const close = useCallback(() => {
    peer.current?.close();
    peer.current = null;
    session.current = "";
    client.current = null;
    setStream(null);
    setSpeaking(false);
  }, []);

  useEffect(() => {
    if (!base) {
      close();
      setState("idle");
      return;
    }
    let dead = false;
    const lt = new LiveTalking(base);
    client.current = lt;

    const connect = async () => {
      setState("checking");
      setError(null);
      setNote("");
      if (isLocalFace(base)) {
        // On this PC: start it when it isn't running, and say so while it loads.
        const up = await ensureFace({
          start: true,
          onWaking: (line) => {
            if (dead) return;
            setState("waking");
            setNote(line);
          },
        });
        if (dead) return;
        if (!up.ok) {
          setState("offline");
          setNote(up.problem);
          setFix(up.fix);
          return;
        }
        setNote("");
      } else if (!(await lt.reachable(4000))) {
        if (!dead) setState("offline");
        return;
      }
      if (dead) return;
      setState("connecting");
      try {
        // No STUN: this is either localhost or a pod address we already know.
        const relay = iceRef.current;
        const pc = new RTCPeerConnection(relay?.length ? { iceServers: relay, iceTransportPolicy: "relay" } : { iceServers: [] });
        peer.current = pc;
        pc.addTransceiver("video", { direction: "recvonly" });
        pc.addTransceiver("audio", { direction: "recvonly" });
        pc.ontrack = (e) => {
          const s = e.streams[0];
          if (s && !dead) setStream(s);
        };
        pc.onconnectionstatechange = () => {
          if (dead) return;
          if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
            // A new peer, not a dead picture: the face is asked for again.
            close();
            setState("offline");
            setError(`${label} dropped the connection. Bringing it back…`);
            setTimeout(() => !dead && setAttempt((n) => n + 1), 2000);
          }
        };

        await pc.setLocalDescription(await pc.createOffer());
        // LiveTalking wants one complete SDP, not trickled candidates.
        await new Promise<void>((done) => {
          if (pc.iceGatheringState === "complete") return done();
          const check = () => {
            if (pc.iceGatheringState === "complete") {
              pc.removeEventListener("icegatheringstatechange", check);
              done();
            }
          };
          pc.addEventListener("icegatheringstatechange", check);
          // A relay takes longer to hand out an address than this PC does.
          setTimeout(done, relay?.length ? 8000 : 3000);
        });

        const local = pc.localDescription;
        if (!local) throw new Error("the browser produced no offer");
        const answer = await lt.offer({ sdp: local.sdp, type: local.type });
        if (dead) {
          pc.close();
          return;
        }
        // A full LiveTalking answers 200 with no sdp in it.
        if (!answer.sdp) {
          close();
          setState("offline");
          setNote("Other open Jarvis tabs are using Alex. Close one, then try again.");
          setFix("retry");
          return;
        }
        session.current = String(answer.sessionid);
        await pc.setRemoteDescription({ sdp: answer.sdp, type: answer.type as RTCSdpType });
        setState("live");
      } catch {
        if (dead) return;
        close();
        setState("offline");
        setError(`${label} is running but refused the connection.`);
      }
    };

    void connect();
    return () => {
      dead = true;
      close();
    };
  }, [base, label, close, attempt]);

  // Nothing on screen should outlive the page holding it: a closed tab would
  // otherwise keep its slot on the graphics card until it timed out.
  useEffect(() => {
    const bye = () => close();
    window.addEventListener("pagehide", bye);
    return () => window.removeEventListener("pagehide", bye);
  }, [close]);

  const act = useCallback(async (move: Move | null) => {
    const lt = client.current;
    if (!move || !lt || !session.current || talking.current) return;
    if (await lt.act(session.current, move.type)) {
      actingUntil.current = Date.now() + MOVE_MS;
      lastMove.current = move.id;
    }
  }, []);

  // While he's quiet he still lives: a sip, a thought, a lean in.
  useEffect(() => {
    if (state !== "live") return;
    let t: ReturnType<typeof setTimeout>;
    const next = () => {
      t = setTimeout(() => {
        if (!talking.current && !document.hidden && Date.now() >= actingUntil.current) void act(pickIdle(lastMove.current));
        next();
      }, nextIdleMs());
    };
    next();
    return () => clearTimeout(t);
  }, [state, act]);

  // Poll while a line is in the air, so the composer can show it talking and
  // the Stop button knows there is something to stop.
  useEffect(() => {
    if (state !== "live") return;
    const t = setInterval(async () => {
      const lt = client.current;
      if (!lt || !session.current) return;
      try {
        setSpeaking(await lt.isSpeaking(session.current));
      } catch {
        /* a missed poll is not worth a banner */
      }
    }, 1000);
    return () => clearInterval(t);
  }, [state]);

  const say = useCallback(async (text: string) => {
    const lt = client.current;
    const id = session.current;
    const pieces = linePieces(text);
    if (!lt || !id || !pieces.length) return false;
    cut.current = false;
    talking.current = true;
    // He finishes an action before he says anything, so don't make the answer wait for a sip.
    if (Date.now() < actingUntil.current) {
      actingUntil.current = 0;
      await lt.interrupt(id);
    }
    setError(null);
    const sentAt = Date.now();
    let sent = 0;
    for (const p of pieces) {
      if (cut.current || !(await lt.say(id, p, VOICE))) break;
      sent += 1;
    }
    if (!sent) {
      talking.current = false;
      if (!cut.current) setError("It took the line but would not say it.");
      return false;
    }
    setSpeaking(true);
    await untilQuiet({
      speaking: () => lt.isSpeaking(id),
      live: () => !cut.current && session.current === id,
      endBy: sentAt + 1200 + speechMsForText(text),
    });
    talking.current = false;
    setSpeaking(false);
    if (!cut.current) void act(pickAfterLine(text));
    return true;
  }, [act]);

  const interrupt = useCallback(async () => {
    cut.current = true;
    const lt = client.current;
    setSpeaking(false);
    if (!lt || !session.current) return;
    await lt.interrupt(session.current);
  }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  if (!base) return { ...OFFLINE, state: "idle", say, interrupt, retry };
  return { state, stream, speaking, say, interrupt, retry, error, note, fix };
}
