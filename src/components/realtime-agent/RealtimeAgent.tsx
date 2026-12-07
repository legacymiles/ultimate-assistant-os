"use client";

// Realtime Agent — every agent in one place, and one of them costs money.
//
// The whole screen is organised around that last fact:
//   · the billed agent says so on its own card, before it is ever selected
//   · selecting it opens a confirm gate that quotes a real number
//   · while the pod runs, the meter is the loudest thing on the page AND it
//     stays visible even after switching to a free agent, because a pod you
//     forgot about is exactly how this costs money
//   · Stop is red, always reachable, and never hidden behind a menu
//
// Nothing here re-implements an agent. The 3D face is new-jarvis's AvatarScene
// and both photoreal faces are LiveTalking over WebRTC through the existing
// `LiveTalking` client — the same one AI Live Studio uses, pointed at either
// 127.0.0.1:8010 or the pod's address.

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, Mic, MicOff, MonitorPlay, Radio, RefreshCw, Send, Server, Square, Boxes } from "lucide-react";
import AvatarScene, { type AvatarVoice } from "@/components/new-jarvis/avatar/AvatarScene";
import { useTalk, type TalkState } from "@/lib/live-face/useTalk";
import { connectPc, START_LINK } from "@/lib/new-jarvis/bridge";
import { askAgent } from "@/lib/realtime-agent/askAgent";
import { MAX_HISTORY, type TalkLine } from "@/lib/realtime-agent/talk";
import { useVoiceOnly } from "@/lib/realtime-agent/useVoiceOnly";
import { LIVETALKING_URL } from "@/lib/ai-live-studio/livetalking";
import { useFace } from "@/lib/realtime-agent/useFace";
import { describeLive, readLiveConfig, type LiveConfig } from "@/lib/realtime-agent/liveConfig";
import { armChime, playChime } from "@/lib/realtime-agent/chime";
import {
  AGENTS,
  DEFAULT_AGENT,
  HEALTH_LABEL,
  POD_EST_RATE,
  POD_FIRST_CONNECT_MS,
  POD_QUIET_MS,
  agentById,
  isTalkable,
  type AgentDef,
  type AgentHealth,
  type AgentId,
} from "@/lib/realtime-agent/agents";
import { costSoFar, formatElapsed, formatRate, formatUsd, projectedCost } from "@/lib/realtime-agent/cost";
import "./realtime-agent.css";

interface PodState {
  configured: boolean;
  missing: string | null;
  status: string | null;
  billing: boolean;
  pending: boolean;
  ratePerHour: number;
  endpoint: string | null;
  /** The pod's own setup progress (:8011/status), while it gets ready. */
  statusUrl: string | null;
  startedAt: number | null;
  gpu: string | null;
  /** The video relay is set up. */
  relay: boolean;
  /** The page's login for the relay, short-lived. */
  ice: RTCIceServer[] | null;
}

interface BootStatus {
  step: string;
  detail?: string;
}

const TALK_LABEL: Record<TalkState, string> = {
  off: "Talk",
  listening: "Listening — just talk",
  hearing: "Hearing you…",
  thinking: "Thinking…",
  speaking: "Speaking…",
};

const POD_IDLE: PodState = {
  configured: false,
  missing: null,
  status: null,
  billing: false,
  pending: false,
  ratePerHour: 0,
  endpoint: null,
  statusUrl: null,
  startedAt: null,
  gpu: null,
  relay: false,
  ice: null,
};

const API = "/api/realtime-agent/pod";

const ICONS: Record<AgentId, typeof Boxes> = {
  "3d": Boxes,
  "local-face": MonitorPlay,
  "pod-face": Server,
};

async function podApi(body: unknown): Promise<PodState & { error?: string }> {
  const res = await fetch("/api/realtime-agent/pod", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error((json.error as string) ?? "The pod did not answer.");
  return { ...POD_IDLE, ...(json as Partial<PodState>) };
}

export default function RealtimeAgent() {
  const [selected, setSelected] = useState<AgentId>(DEFAULT_AGENT);
  const [pod, setPod] = useState<PodState>(POD_IDLE);
  const [localUp, setLocalUp] = useState<boolean | null>(null);
  const [line, setLine] = useState("");
  const [localCfg, setLocalCfg] = useState<LiveConfig | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [boot, setBoot] = useState<BootStatus | null>(null);
  const [stoppedWhy, setStoppedWhy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [reduced, setReduced] = useState(false);
  // React Three Fiber measures its container once, when it mounts, and does
  // not recover if that measurement was taken before layout settled — the
  // canvas then draws nothing until some later reflow. Mounting it two frames
  // late means it measures a box that is already laid out.
  const [canvasReady, setCanvasReady] = useState(false);
  // ...and it does not re-measure when its container later changes size, so a
  // resize after load leaves a blank canvas until some unrelated reflow.
  // Rotating a phone is exactly that. Remounting on a real size change is the
  // only reliable fix, and it is cheap because it only fires on a real change.
  const [canvasKey, setCanvasKey] = useState(0);
  const stage3d = useRef<HTMLDivElement>(null);

  const video = useRef<HTMLVideoElement>(null);
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setCanvasReady(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, []);

  useEffect(() => {
    const el = stage3d.current;
    if (!el || !canvasReady) return;
    let last = `${el.clientWidth}x${el.clientHeight}`;
    const ro = new ResizeObserver(() => {
      const size = `${el.clientWidth}x${el.clientHeight}`;
      if (size !== last && el.clientWidth > 0 && el.clientHeight > 0) {
        last = size;
        setCanvasKey((k) => k + 1);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [canvasReady, selected]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // ---- pod status, polled ------------------------------------------------
  const readPod = useCallback(async () => {
    try {
      const res = await fetch(API, { cache: "no-store" });
      const next = { ...POD_IDLE, ...((await res.json()) as Partial<PodState>) };
      setPod(next);
      if (next.billing && startedAt.current === null) startedAt.current = next.startedAt ?? Date.now();
      if (!next.billing) {
        startedAt.current = null;
        setBoot(null);
      }
    } catch {
      // A failed poll is not worth a banner; the next one will say.
    }
  }, []);

  useEffect(() => {
    void readPod();
  }, [readPod]);

  // Poll faster while it is costing money or coming up.
  useEffect(() => {
    const period = pod.billing || pod.pending ? 5_000 : 60_000;
    const t = setInterval(() => void readPod(), period);
    return () => clearInterval(t);
  }, [pod.billing, pod.pending, readPod]);

  // The meter ticks once a second, but only while there is something to tick.
  useEffect(() => {
    if (!pod.billing) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [pod.billing]);

  // While it bills: tell the hub every 15 s that someone is still here. If that
  // stops (a closed laptop, a crashed tab), its once-a-minute check stops it.
  // A background tab's timers are slowed to a tick a minute and can freeze
  // altogether, so coming back to the tab says so at once as well.
  const setUp = boot?.step === "ready";
  useEffect(() => {
    if (!pod.billing) return;
    const ping = () => void podApi({ action: "keepalive", ready: setUp }).catch(() => {});
    ping();
    const t = setInterval(ping, 15_000);
    const back = () => {
      if (document.visibilityState === "visible") ping();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, [pod.billing, setUp]);

  // Leaving the page stops it at once: a beacon still gets out while the page closes.
  const billingRef = useRef(false);
  billingRef.current = pod.billing || pod.pending;
  useEffect(() => {
    const bye = () => {
      if (billingRef.current) navigator.sendBeacon(API, new Blob([JSON.stringify({ action: "stop" })], { type: "text/plain" }));
    };
    window.addEventListener("pagehide", bye);
    return () => {
      window.removeEventListener("pagehide", bye);
      bye(); // leaving within the app (another page) counts as leaving too
    };
  }, []);

  // While the pod sets itself up, show where it is.
  useEffect(() => {
    if (!pod.statusUrl) return;
    const url = `${pod.statusUrl}/status`;
    let dead = false;
    const look = async () => {
      try {
        const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(4000) });
        if (r.ok && !dead) setBoot((await r.json()) as BootStatus);
      } catch {
        /* the proxy isn't through yet */
      }
    };
    void look();
    const t = setInterval(look, 3_000);
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, [pod.statusUrl]);

  // ---- what is local LiveTalking actually serving? ------------------------
  // Not "is it up" — which avatar and backend. This app shows the agents that
  // already exist; it does not get to assume which face is running.
  const readLocal = useCallback(async () => {
    const cfg = await readLiveConfig(LIVETALKING_URL);
    setLocalCfg(cfg);
    setLocalUp(cfg !== null);
  }, []);

  useEffect(() => {
    void readLocal();
    const t = setInterval(() => void readLocal(), 30_000);
    return () => clearInterval(t);
  }, [readLocal]);

  const agent = agentById(selected) as AgentDef;

  const faceStateRef = useRef("idle");
  const health = useCallback(
    (a: AgentDef): AgentHealth => {
      if (a.id === "3d") return "ready";
      if (a.id === "local-face") {
        if (faceStateRef.current === "live" || localUp) return "ready";
        return localUp === null || faceStateRef.current === "waking" || faceStateRef.current === "connecting" ? "starting" : "offline";
      }
      if (!pod.configured) return "unset";
      if (pod.billing) return pod.pending || boot?.step !== "ready" ? "starting" : "billing";
      return "offline";
    },
    // boot belongs here: without it this goes stale at the moment the pod turns
    // ready, and the stage keeps offering Start while the card says it is billing.
    [localUp, pod, boot?.step],
  );

  // Which LiveTalking this agent talks to — localhost, the pod, or neither.
  // Null disconnects, which is what makes switching agents hang up cleanly.
  const faceBase =
    agent.surface !== "livetalking"
      ? null
      : agent.id === "local-face"
        ? LIVETALKING_URL
        : pod.endpoint && pod.billing && boot?.step === "ready" && pod.ice
          ? pod.endpoint
          : null;

  const face = useFace(faceBase, agent.name, { iceServers: agent.id === "pod-face" ? (pod.ice ?? undefined) : undefined });
  faceStateRef.current = face.state;
  // He has just woken up: show what he is really running at once, not at the next poll.
  useEffect(() => {
    if (face.state === "live") void readLocal();
  }, [face.state, readLocal]);

  // ---- the conversation ---------------------------------------------------
  // Same turn for all three: hear, think, answer out loud. Only the mouth differs.
  const [lines, setLines] = useState<TalkLine[]>([]);
  const linesRef = useRef<TalkLine[]>([]);
  const addLine = useCallback((l: TalkLine) => {
    linesRef.current = [...linesRef.current, l].slice(-40);
    setLines(linesRef.current);
  }, []);
  const solo = useVoiceOnly();
  const photoreal = agent.surface === "livetalking";
  const mouth = useRef({ face, solo, photoreal });
  mouth.current = { face, solo, photoreal };

  const talk = useTalk({
    think: useCallback(async (text: string) => {
      const before = linesRef.current.slice(-MAX_HISTORY);
      addLine({ role: "you", text });
      const reply = await askAgent(text, before);
      addLine({ role: "agent", text: reply });
      return reply;
    }, [addLine]),
    say: useCallback(async (text: string) => {
      const m = mouth.current;
      // His own mouth when he is here; a voice without the lips beats silence when he isn't.
      if (m.photoreal && m.face.state === "live" && (await m.face.say(text))) return;
      await m.solo.say(text);
    }, []),
    hush: useCallback(() => {
      void mouth.current.face.interrupt();
      mouth.current.solo.hush();
    }, []),
  });
  const { stop: stopTalk } = talk;
  useEffect(() => stopTalk, [selected, stopTalk]);

  // A minute with nobody talking stops the rented face (the pod also stops
  // itself on the same rule, and the hub's minute check backs both up).
  const lastTalk = useRef(0);
  useEffect(() => {
    if (talk.state !== "off" && talk.state !== "listening") lastTalk.current = Date.now();
  }, [talk.state, talk.heard]);
  const stopRef = useRef<(why?: string) => Promise<void>>(async () => {});
  // Reaching him is what starts the one-minute clock. Before that the longer
  // first-connect window applies, so the handshake is never cut short.
  const reached = useRef(false);
  useEffect(() => {
    if (agent.id === "pod-face" && face.state === "live" && !reached.current) {
      reached.current = true;
      lastTalk.current = Date.now();
    }
  }, [agent.id, face.state]);
  useEffect(() => {
    if (!pod.billing || boot?.step !== "ready") return;
    if (!lastTalk.current) lastTalk.current = Date.now();
    const t = setInterval(() => {
      const limit = reached.current ? POD_QUIET_MS : POD_FIRST_CONNECT_MS;
      if (Date.now() - lastTalk.current < limit) return;
      void stopRef.current(
        reached.current
          ? "Stopped after a minute with nobody talking. Start it again any time."
          : "Stopped: his video never connected in five minutes. Start it again to retry.",
      );
    }, 5_000);
    return () => clearInterval(t);
  }, [pod.billing, boot?.step]);

  // Six to ten minutes is too long to watch a page, so say it out loud once,
  // on the step turning ready - not on every poll that still reads ready.
  const sounded = useRef(false);
  useEffect(() => {
    if (!pod.billing) {
      sounded.current = false;
      return;
    }
    if (boot?.step === "ready" && !sounded.current) {
      sounded.current = true;
      playChime();
    }
  }, [pod.billing, boot?.step]);

  // Setup that failed is not worth paying for: stop, and keep the reason on screen.
  useEffect(() => {
    if (pod.billing && boot?.step === "failed") void stopRef.current(`Setup stopped: ${boot.detail ?? "unknown"}. The pod was stopped. Start it again to retry.`);
  }, [pod.billing, boot?.step, boot?.detail]);

  const avatarVoice: AvatarVoice = {
    state: talk.state === "off" ? "off" : talk.state === "listening" ? "waiting" : talk.state,
    analyser: solo.analyser,
    speech: solo.speech,
  };

  const linesEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = linesEnd.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [lines.length]);

  const ready = !photoreal || face.state === "live";
  const connectHelper = async () => {
    const a = document.createElement("a");
    a.href = START_LINK;
    a.click();
    await connectPc();
    face.retry();
  };

  // The stream is state, not a ref, so it has to be attached when it arrives.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.srcObject = face.stream;
  }, [face.stream]);

  // ---- picking an agent --------------------------------------------------
  function pick(id: AgentId) {
    setError(null);
    const a = agentById(id);
    if (!a) return;
    // The gate: only for the billed agent, only when it is not already on, and
    // only when it could actually start. Gating an unconfigured pod would show
    // a confirm dialog quoting $0.00 for a button that can only fail — so that
    // case selects it instead and lets the stage say what is missing.
    if (a.billed && !pod.billing && pod.configured) {
      setConfirming(true);
      return;
    }
    setSelected(id);
  }

  async function startPod() {
    setBusy(true);
    setError(null);
    // This click is the gesture the browser wants before it will let us make a
    // sound. Arm it here and the chime is allowed minutes later, when he is up.
    armChime();
    try {
      const next = await podApi({ action: "start" });
      setPod({ ...next, configured: true });
      setStoppedWhy(null);
      lastTalk.current = 0;
      startedAt.current = Date.now();
      setConfirming(false);
      setSelected("pod-face");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The pod would not start.");
    } finally {
      setBusy(false);
    }
  }

  async function stopPod(why?: string) {
    setBusy(true);
    setError(null);
    if (why) setStoppedWhy(why);
    try {
      // No need to hang up by hand: stopping clears `pod.billing`, which makes
      // `faceBase` null, and useFace closes the peer on its own.
      const next = await podApi({ action: "stop" });
      setPod({ ...next, configured: true });
      startedAt.current = null;
      setBoot(null);
      lastTalk.current = 0;
    } catch (e) {
      setError(e instanceof Error ? e.message : "The pod would not stop — stop it in RunPod.");
    } finally {
      setBusy(false);
    }
  }

  stopRef.current = stopPod;
  const since = startedAt.current ?? pod.startedAt ?? now;
  const spent = costSoFar(pod.ratePerHour, since, now);
  const quietLimit = reached.current ? POD_QUIET_MS : POD_FIRST_CONNECT_MS;
  const quietSecs = lastTalk.current ? Math.max(0, Math.ceil((quietLimit - (now - lastTalk.current)) / 1000)) : quietLimit / 1000;

  return (
    <div className="rta">
      <header className="rta-head">
        <h1>Realtime Agent</h1>
        <p>
          Every agent in one place. Switch between them and talk — the 3D face and the one on this PC are free, the
          RunPod one is rented by the hour and asks first.
        </p>
      </header>

      {stoppedWhy && !pod.billing && selected !== "pod-face" && (
        <p className="rta-error" role="status">
          {stoppedWhy}
        </p>
      )}

      {/* The standout, and only while it is true. */}
      {pod.billing && (
        <section className="rta-meter" data-standout aria-live="polite">
          <div>
            <div className="rta-meter-label">Spent this session</div>
            <div className="rta-meter-figure">{formatUsd(spent)}</div>
          </div>
          <div>
            <div className="rta-meter-label">Running</div>
            <div className="rta-meter-fact">{formatElapsed(since, now)}</div>
          </div>
          <div>
            <div className="rta-meter-label">Rate</div>
            <div className="rta-meter-fact">{formatRate(pod.ratePerHour)}</div>
          </div>
          <div>
            <div className="rta-meter-label">Stops if quiet in</div>
            <div className="rta-meter-fact">{boot?.step === "ready" ? `${quietSecs}s` : "—"}</div>
          </div>
          <span className="rta-meter-spacer" />
          <button className="rta-btn" data-kind="stop" onClick={() => void stopPod()} disabled={busy}>
            <Square size={13} aria-hidden /> Stop the pod
          </button>
        </section>
      )}

      <nav className="rta-picker" aria-label="Choose an agent">
        {AGENTS.map((a) => {
          const h = health(a);
          const Icon = ICONS[a.id];
          return (
            <button
              key={a.id}
              className="rta-card"
              data-selected={selected === a.id}
              aria-pressed={selected === a.id}
              onClick={() => pick(a.id)}
            >
              <div className="rta-card-top">
                <span className="rta-card-name">
                  <Icon size={14} aria-hidden style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  {a.name}
                </span>
                <span className="rta-state" data-health={h}>
                  <span className="rta-dot" aria-hidden />
                  {HEALTH_LABEL[h]}
                </span>
              </div>
              <span className="rta-card-tag">{a.tag}</span>
              {/* What it is really serving, read from LiveTalking itself. */}
              {a.id === "local-face" && localCfg && (
                <span className="rta-card-live" data-sample={localCfg.sample}>
                  {describeLive(localCfg)}
                  {localCfg.sample && " — LiveTalking's demo avatar, not yours"}
                </span>
              )}
              {a.billed && (
                <span className="rta-card-cost">
                  {pod.ratePerHour > 0 ? `${formatRate(pod.ratePerHour)} while running` : "billed by the hour"}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {error && (
        <p className="rta-error" role="alert">
          <CircleAlert size={13} aria-hidden style={{ verticalAlign: "-2px", marginRight: 4 }} />
          {error}
        </p>
      )}

      <section className="rta-stage" data-surface={agent.surface} aria-label={`${agent.name} stage`}>
        {agent.surface === "three" ? (
          <div className="rta-stage-3d" ref={stage3d}>
            {canvasReady && <AvatarScene key={canvasKey} voice={avatarVoice} busy={talk.state === "thinking"} variant="hero" reduced={reduced} />}
          </div>
        ) : face.stream ? (
          <video ref={video} autoPlay playsInline muted={false} />
        ) : face.state === "connecting" || face.state === "checking" || face.state === "waking" ? (
          <div className="rta-empty" role="status">
            {/* eslint-disable-next-line @next/next/no-img-element -- the same 145 KB still the other live pages use */}
            <img className="rta-waking" src="/ai-live-studio/alex.jpg" width={900} height={1612} alt="" />
            <strong>{face.state === "waking" ? "Waking Alex up" : `Connecting to ${agent.name}`}</strong>
            {face.note || "Opening the video channel."}
          </div>
        ) : (
          <div className="rta-empty">
            {health(agent) === "unset" ? (
              <>
                <strong>The RunPod agent is not set up yet</strong>
                {pod.missing ?? "Set RUNPOD_API_KEY."} Everything else is made on the first start.
              </>
            ) : health(agent) === "starting" ? (
              <>
                <strong>Starting</strong>
                {agent.id === "pod-face"
                  ? podLine(pod, boot)
                  : "Looking for LiveTalking on this PC."}
              </>
            ) : (
              <>
                <strong>{agent.id === "local-face" ? "Alex couldn\u2019t wake up" : `${agent.name} is not running`}</strong>
                {agent.id === "pod-face" ? stoppedWhy || "Press Start to rent a GPU for him." : face.note || agent.needs}
                {agent.id === "pod-face" && pod.configured && (
                  <span className="rta-empty-fix">
                    <button className="rta-btn" data-kind="primary" onClick={() => setConfirming(true)}>
                      Start the RunPod agent
                    </button>
                  </span>
                )}
                {agent.id === "local-face" && (
                  <span className="rta-empty-fix">
                    {face.fix === "connect" ? (
                      <button className="rta-btn" data-kind="primary" onClick={() => void connectHelper()}>
                        Connect to my PC
                      </button>
                    ) : (
                      <button className="rta-btn" data-kind="primary" onClick={face.retry}>
                        Wake him up
                      </button>
                    )}
                  </span>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {/* Talking to it. The microphone is the main way in; typing is the same turn. */}
      <div className="rta-talk">
        <button
          className="rta-btn rta-mic"
          data-kind="primary"
          data-on={talk.on}
          aria-pressed={talk.on}
          onClick={talk.toggle}
          disabled={!ready && !talk.on}
        >
          {talk.on ? <MicOff size={16} aria-hidden /> : <Mic size={16} aria-hidden />}
          {talk.on ? "Stop talking" : "Talk to him"}
        </button>
        <span className="rta-talk-state" data-state={talk.state} role="status">
          {talk.on || talk.state !== "off" ? TALK_LABEL[talk.state] : ready ? "Press Talk, then just speak. He answers out loud." : "He can talk as soon as he's awake."}
        </span>
        {talk.state === "speaking" && (
          <button className="rta-btn" type="button" onClick={talk.interrupt}>
            <Square size={13} aria-hidden /> Cut him off
          </button>
        )}
      </div>

      {(lines.length > 0 || talk.heard) && (
        <div className="rta-lines" aria-live="polite" aria-label="Conversation">
          {lines.map((l, i) => (
            <p key={i} className="rta-line" data-role={l.role}>
              <b>{l.role === "you" ? "You" : "Alex"}</b> {l.text}
            </p>
          ))}
          {talk.state === "hearing" && talk.heard && (
            <p className="rta-line" data-role="you" data-live="true">
              <b>You</b> {talk.heard}
            </p>
          )}
          <div ref={linesEnd} />
        </div>
      )}

      <form
        className="rta-say"
        onSubmit={(e) => {
          e.preventDefault();
          const text = line.trim();
          if (!text || !ready) return;
          setLine("");
          void talk.send(text);
        }}
      >
        <input
          value={line}
          onChange={(e) => setLine(e.target.value)}
          placeholder={ready ? "Or type to him…" : "Not connected yet"}
          disabled={!ready}
          maxLength={600}
          aria-label={`What to say to the ${agent.name}`}
        />
        <button className="rta-btn" type="submit" disabled={!ready || !line.trim()}>
          <Send size={13} aria-hidden /> Send
        </button>
      </form>

      {talk.error && (
        <p className="rta-error" role="alert">
          <CircleAlert size={13} aria-hidden style={{ verticalAlign: "-2px", marginRight: 4 }} />
          {talk.error}
        </p>
      )}

      {face.error && (
        <p className="rta-error" role="alert">
          <CircleAlert size={13} aria-hidden style={{ verticalAlign: "-2px", marginRight: 4 }} />
          {face.error}
        </p>
      )}

      <div className="rta-field">
        <button className="rta-btn" onClick={() => void readPod()} disabled={busy}>
          <RefreshCw size={13} aria-hidden /> Re-check
        </button>
        {face.state === "live" && (
          <span className="rta-state" data-health={face.speaking ? "billing" : "ready"}>
            <span className="rta-dot" aria-hidden />
            <Radio size={12} aria-hidden /> {face.speaking ? "Speaking" : "Streaming"}
          </span>
        )}
      </div>

      {confirming && (
        <div
          className="rta-scrim"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rta-confirm-title"
          onKeyDown={(e) => e.key === "Escape" && setConfirming(false)}
        >
          <div className="rta-dialog">
            <h2 id="rta-confirm-title">Start the RunPod agent? This costs money.</h2>
            <p>
              RunPod bills the GPU by the second from the moment it starts, not from the moment you talk to it. The
              first start also makes his saved drive (30 GB, about $2 a month) and takes about ten minutes to set up;
              after that, about two.
            </p>
            <div className="rta-quote">
              <div className="rta-quote-row">
                <span>Rate</span>
                <span>{pod.ratePerHour > 0 ? formatRate(pod.ratePerHour) : `about ${formatRate(POD_EST_RATE)} (RTX 4090)`}</span>
              </div>
              <div className="rta-quote-row">
                <span>Ten minutes of talking</span>
                <span>{formatUsd(projectedCost(pod.ratePerHour || POD_EST_RATE, 10))}</span>
              </div>
              <div className="rta-quote-row">
                <span>Stops by itself</span>
                <span>when you leave, or after 1 min quiet</span>
              </div>
            </div>
            <p>
              It stops the moment you leave this page, and after a minute with nobody talking to him. If the page
              can&apos;t say so (a closed laptop), the pod stops itself, and the hub checks every minute too.
            </p>
            {error && (
              <p className="rta-error" role="alert">
                {error}
              </p>
            )}
            <div className="rta-actions">
              <button className="rta-btn" onClick={() => setConfirming(false)} disabled={busy}>
                Not now
              </button>
              <button className="rta-btn" data-kind="primary" onClick={() => void startPod()} disabled={busy}>
                {busy ? "Starting…" : "Start it and bill me"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** What the stage says while the rented face gets ready. */
function podLine(pod: PodState, boot: BootStatus | null): string {
  if (pod.pending || !pod.statusUrl) return "RunPod is finding a GPU and starting it. It is already billing.";
  if (!boot) return "The GPU is up and starting its setup…";
  if (boot.step === "failed") return `Setup stopped: ${boot.detail ?? "unknown"}. Stop it, then try again.`;
  if (boot.step === "ready") return pod.ice ? "Connecting to him…" : "Opening his video link…";
  return `${boot.step === "installing" ? "Setting up" : "Starting"}: ${boot.detail ?? ""}. The first start takes about ten minutes; later ones about two.`;
}
