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

export type FaceState = "idle" | "checking" | "offline" | "connecting" | "live";

export interface Face {
  state: FaceState;
  /** Attach to a <video>. Null until the first track arrives. */
  stream: MediaStream | null;
  /** True while the avatar is mid-sentence. */
  speaking: boolean;
  /** Say a line. LiveTalking does the voice and the lip sync. */
  say: (text: string) => Promise<boolean>;
  /** Cut the current line short — barge-in. */
  interrupt: () => Promise<void>;
  error: string | null;
}

const OFFLINE: Pick<Face, "state" | "stream" | "speaking" | "error"> = {
  state: "offline",
  stream: null,
  speaking: false,
  error: null,
};

/**
 * @param base  LiveTalking's address, or null to stay disconnected.
 * @param label What to call it when something goes wrong, in the owner's words.
 */
export function useFace(base: string | null, label: string): Face {
  const [state, setState] = useState<FaceState>("idle");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      if (!(await lt.reachable())) {
        if (!dead) setState("offline");
        return;
      }
      if (dead) return;
      setState("connecting");
      try {
        // No STUN: this is either localhost or a pod address we already know.
        const pc = new RTCPeerConnection({ iceServers: [] });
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
            setState("offline");
            setError(`${label} dropped the connection.`);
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
          setTimeout(done, 3000);
        });

        const local = pc.localDescription;
        if (!local) throw new Error("the browser produced no offer");
        const answer = await lt.offer({ sdp: local.sdp, type: local.type });
        if (dead) {
          pc.close();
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
  }, [base, label, close]);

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
    const line = text.trim();
    if (!lt || !session.current || !line) return false;
    const ok = await lt.say(session.current, line);
    if (ok) setSpeaking(true);
    else setError("It took the line but would not say it.");
    return ok;
  }, []);

  const interrupt = useCallback(async () => {
    const lt = client.current;
    if (!lt || !session.current) return;
    await lt.interrupt(session.current);
    setSpeaking(false);
  }, []);

  if (!base) return { ...OFFLINE, state: "idle", say, interrupt };
  return { state, stream, speaking, say, interrupt, error };
}
