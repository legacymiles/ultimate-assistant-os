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
import {
  AGENTS,
  DEFAULT_AGENT,
  HEALTH_LABEL,
  agentById,
  isTalkable,
  type AgentDef,
  type AgentHealth,
  type AgentId,
} from "@/lib/realtime-agent/agents";
import {
  DEFAULT_IDLE_STOP_MINUTES,
  IDLE_STOP_CHOICES,
  costSoFar,
  formatElapsed,
  formatRate,
  formatUsd,
  minutesUntilAutoStop,
  projectedCost,
} from "@/lib/realtime-agent/cost";
import "./realtime-agent.css";

interface PodState {
  configured: boolean;
  missing: string | null;
  status: string | null;
  billing: boolean;
  pending: boolean;
  ratePerHour: number;
  endpoint: string | null;
  lastActivityAt: number | null;
  idleStopMinutes: number;
  autoStopped?: boolean;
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
  lastActivityAt: null,
  idleStopMinutes: DEFAULT_IDLE_STOP_MINUTES,
};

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
  const [idleMinutes, setIdleMinutes] = useState<number>(DEFAULT_IDLE_STOP_MINUTES);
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
      const res = await fetch("/api/realtime-agent/pod", { cache: "no-store" });
      const json = (await res.json()) as Partial<PodState>;
      const next = { ...POD_IDLE, ...json };
      setPod(next);
      if (next.billing && startedAt.current === null) startedAt.current = next.lastActivityAt ?? Date.now();
      if (!next.billing) startedAt.current = null;
      if (typeof json.idleStopMinutes === "number") setIdleMinutes(json.idleStopMinutes);
    } catch {
      // A failed poll is not worth a banner; the next one in 15s will say.
    }
  }, []);

  useEffect(() => {
    void readPod();
  }, [readPod]);

  // Poll faster while it is costing money or coming up.
  useEffect(() => {
    const period = pod.billing || pod.pending ? 15_000 : 60_000;
    const t = setInterval(() => void readPod(), period);
    return () => clearInterval(t);
  }, [pod.billing, pod.pending, readPod]);

  // The meter ticks once a second, but only while there is something to tick.
  useEffect(() => {
    if (!pod.billing) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [pod.billing]);

  // Keepalive while the owner is actually here and the pod is on. If this
  // stops arriving, the server's idle check stops the pod.
  useEffect(() => {
    if (!pod.billing) return;
    const ping = () => {
      if (document.visibilityState === "visible") {
        void podApi({ action: "keepalive", idleStopMinutes: idleMinutes }).catch(() => {});
      }
    };
    ping();
    const t = setInterval(ping, 60_000);
    return () => clearInterval(t);
  }, [pod.billing, idleMinutes]);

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
      if (pod.billing) return pod.pending || !pod.endpoint ? "starting" : "billing";
      return "offline";
    },
    [localUp, pod],
  );

  // Which LiveTalking this agent talks to — localhost, the pod, or neither.
  // Null disconnects, which is what makes switching agents hang up cleanly.
  const faceBase =
    agent.surface !== "livetalking"
      ? null
      : agent.id === "local-face"
        ? LIVETALKING_URL
        : pod.endpoint && pod.billing
          ? pod.endpoint
          : null;

  const face = useFace(faceBase, agent.name);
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
    try {
      const next = await podApi({ action: "start", idleStopMinutes: idleMinutes });
      setPod({ ...next, configured: true });
      startedAt.current = Date.now();
      setConfirming(false);
      setSelected("pod-face");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The pod would not start.");
    } finally {
      setBusy(false);
    }
  }

  async function stopPod() {
    setBusy(true);
    setError(null);
    try {
      // No need to hang up by hand: stopping clears `pod.billing`, which makes
      // `faceBase` null, and useFace closes the peer on its own.
      const next = await podApi({ action: "stop" });
      setPod({ ...next, configured: true });
      startedAt.current = null;
      if (selected === "pod-face") setSelected("3d");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The pod would not stop — stop it in RunPod.");
    } finally {
      setBusy(false);
    }
  }

  const since = startedAt.current ?? pod.lastActivityAt ?? now;
  const spent = costSoFar(pod.ratePerHour, since, now);
  const quiet = pod.lastActivityAt ? minutesUntilAutoStop(pod.lastActivityAt, now, idleMinutes) : idleMinutes;

  return (
    <div className="rta">
      <header className="rta-head">
        <h1>Realtime Agent</h1>
        <p>
          Every agent in one place. Switch between them and talk — the 3D face and the one on this PC are free, the
          RunPod one is rented by the hour and asks first.
        </p>
      </header>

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
            <div className="rta-meter-label">Auto-stop in</div>
            <div className="rta-meter-fact">{quiet}m quiet</div>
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
                {pod.missing ?? "Set RUNPOD_API_KEY and RUNPOD_POD_ID in .env.local."} The image and deploy steps are
                in <code>deploy/runpod</code> in the LiveTalking checkout.
              </>
            ) : health(agent) === "starting" ? (
              <>
                <strong>Starting</strong>
                {agent.id === "pod-face"
                  ? "RunPod is bringing the pod up. It usually takes under a minute, and it is already billing."
                  : "Looking for LiveTalking on this PC."}
              </>
            ) : (
              <>
                <strong>{agent.id === "local-face" ? "Alex couldn\u2019t wake up" : `${agent.name} is not running`}</strong>
                {face.note || agent.needs}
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
              RunPod bills the GPU by the hour from the moment it starts, not from the moment you talk to it. It keeps
              billing until you stop it.
            </p>
            <div className="rta-quote">
              <div className="rta-quote-row">
                <span>Rate</span>
                <span>{formatRate(pod.ratePerHour)}</span>
              </div>
              <div className="rta-quote-row">
                <span>An hour costs</span>
                <span>{formatUsd(projectedCost(pod.ratePerHour, 60))}</span>
              </div>
              <div className="rta-quote-row">
                <span>If you forget, auto-stop caps it at</span>
                <span>{formatUsd(projectedCost(pod.ratePerHour, idleMinutes))}</span>
              </div>
            </div>
            <div className="rta-field">
              <label htmlFor="rta-idle">Stop it after</label>
              <select
                id="rta-idle"
                value={idleMinutes}
                onChange={(e) => setIdleMinutes(Number(e.target.value))}
              >
                {IDLE_STOP_CHOICES.map((m) => (
                  <option key={m} value={m}>
                    {m} minutes quiet
                  </option>
                ))}
              </select>
            </div>
            <p>
              Auto-stop is checked by the server on every status poll, so it fires even if you close this tab — but it
              needs something to ask. If you shut the laptop, stop the pod here or in RunPod.
            </p>
            {pod.ratePerHour === 0 && (
              <p className="rta-error">
                RunPod has not reported a rate for this pod yet, so the figures above read as zero. Check the pod&apos;s
                price in RunPod before starting it.
              </p>
            )}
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
