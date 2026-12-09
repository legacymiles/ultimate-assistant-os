"use client";

// Realtime Agent — every agent in one place, and none of them can bill you.
//
// That last fact is new. Until Dec 6 2026 the third agent was a RunPod GPU
// rented by the hour, and this whole screen was built around warning about it:
// a confirm gate quoting a rate, a running meter, a red Stop. The owner had it
// removed — "i dont want my credits running out because i dont use them" — and
// it is replaced by Anam, an API. The difference that matters is not speed but
// shape: a pod charged for every minute it was switched on, and for its drive
// even when it was off; Anam's free plan has no overage at all, so running out
// means it stops, never that it reaches for a card.
//
// What survives from the old design is the discipline, not the warnings: the
// session still ends when you leave the page, when you switch agent, and after
// a minute with nobody talking. It is no longer about a bill — it is that Anam
// counts a session's seconds whether or not anyone speaks, so an abandoned one
// is the only way to waste the month's free minutes.
//
// Nothing here re-implements an agent. The 3D face is new-jarvis's AvatarScene,
// the local face is LiveTalking over WebRTC through the existing client, and
// the API face is Anam's SDK. All three are given their words by the same hub
// brain (askAgent): Anam does not think, it only speaks and has a face.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Boxes,
  Check,
  CircleAlert,
  Cloud,
  Gauge,
  ImagePlus,
  Keyboard,
  Loader2,
  Mic,
  MonitorUp,
  MicOff,
  MonitorPlay,
  Radio,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  UserRound,
  Users,
} from "lucide-react";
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
import { blockerText, planLine } from "@/lib/realtime-agent/anam";
import { checkDrop, dropLanded, dropOffer, wearer } from "@/lib/realtime-agent/drop";
import { AnamKeyBox } from "./AnamKeyBox";
import { AnamFacePicker } from "./AnamFacePicker";
import { GeminiControls, GeminiMeter, GeminiSetup, GeminiStart, type SessionRecord } from "./GeminiPanel";
import { RATES, capLine, costOf, geminiBlockerText, money } from "@/lib/realtime-agent/gemini";
import { GEMINI_VIDEO_ID, useGeminiLive } from "@/lib/realtime-agent/useGeminiLive";
import { COMBO_VIDEO_ID, useCombo } from "@/lib/realtime-agent/useCombo";
import { comboBlockerText, comboCapLine, comboFaceLine, comboPlanLine } from "@/lib/realtime-agent/combo";
import { MagicCard } from "@/components/magicui/magic-card";
import { ShineBorder } from "@/components/magicui/shine-border";
import { BorderBeam } from "@/components/magicui/border-beam";
import { NumberTicker } from "@/components/magicui/number-ticker";
import { VIDEO_ID, useAnam } from "@/lib/realtime-agent/useAnam";
import {
  AGENTS,
  DEFAULT_AGENT,
  HEALTH_LABEL,
  QUIET_MS,
  agentById,
  needsConfirm,
  type AgentDef,
  type AgentHealth,
  type AgentId,
} from "@/lib/realtime-agent/agents";
import "./realtime-agent.css";

const TALK_LABEL: Record<TalkState, string> = {
  off: "Talk",
  listening: "Listening — just talk",
  hearing: "Hearing you…",
  thinking: "Thinking…",
  speaking: "Speaking…",
};

const ICONS: Record<AgentId, typeof Boxes> = {
  "3d": Boxes,
  "local-face": MonitorPlay,
  "api-face": Cloud,
  "gemini-live": Sparkles,
  "own-face": UserRound,
};

/**
 * The Feature Rail: this page saying out loud what it can do.
 *
 * It exists because a feature reachable only by noticing it is not shipped.
 * Every item is an icon AND a word AND a line - no hover, no unlabelled glyph,
 * nothing folded away behind a menu.
 */
const RAIL = [
  { icon: Users, label: "Pick an agent", line: "Five faces on one page. Switch whenever you like." },
  { icon: Mic, label: "Talk out loud", line: "Press Talk and just speak. He answers in his own voice." },
  { icon: ImagePlus, label: "Give him a face", line: "Drop a photo anywhere on this page and he wears it." },
  { icon: Keyboard, label: "Or type to him", line: "The box at the bottom is the same conversation." },
  { icon: MonitorUp, label: "Show him your screen", line: "The two thinking agents can watch your camera or your desktop." },
  { icon: Gauge, label: "Costs, in the open", line: "Three agents are free. The billed two meter themselves on screen." },
] as const;

export default function RealtimeAgent() {
  const [selected, setSelected] = useState<AgentId>(DEFAULT_AGENT);
  const [localUp, setLocalUp] = useState<boolean | null>(null);
  const [line, setLine] = useState("");
  const [localCfg, setLocalCfg] = useState<LiveConfig | null>(null);
  const [stoppedWhy, setStoppedWhy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reduced, setReduced] = useState(false);
  const [now, setNow] = useState(() => Date.now());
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
  const isApi = agent.surface === "anam";
  const anam = useAnam(isApi);
  const isGem = agent.surface === "gemini";
  const isCombo = agent.surface === "combo";
  const [pending, setPending] = useState<AgentId | null>(null);
  const [spendLimit, setSpendLimit] = useState<number | null>(null);
  const [runs, setRuns] = useState<SessionRecord[]>([]);
  const gem = useGeminiLive(isGem, spendLimit);
  // The fifth agent: Google thinks and sees, Anam wears the owner's face.
  // Same spending limit as Gemini, because it is the same Vertex bill.
  const combo = useCombo(isCombo, spendLimit);

  // Only the local face is LiveTalking now. Null disconnects, which is what
  // makes switching agents hang up cleanly.
  const faceStateRef = useRef("idle");
  const faceBase = agent.id === "local-face" ? LIVETALKING_URL : null;
  const face = useFace(faceBase, agent.name);
  faceStateRef.current = face.state;

  // He has just woken up: show what he is really running at once, not at the next poll.
  useEffect(() => {
    if (face.state === "live") void readLocal();
  }, [face.state, readLocal]);

  const health = useCallback(
    (a: AgentDef): AgentHealth => {
      if (a.id === "3d") return "ready";
      if (a.id === "local-face") {
        if (faceStateRef.current === "live" || localUp) return "ready";
        return localUp === null || faceStateRef.current === "waking" || faceStateRef.current === "connecting" ? "starting" : "offline";
      }
      if (a.id === "gemini-live") {
        if (gem.state === "unset") return "unset";
        // The only agent that can truthfully say "billing", which is the whole
        // reason that state exists.
        if (gem.state === "live") return "billing";
        if (gem.state === "connecting" || gem.state === "checking") return "starting";
        return "offline";
      }
      if (a.id === "own-face") {
        if (combo.state === "unset") return "unset";
        // Billing, because Google's half of it is: the thinking and the seeing
        // are Vertex AI by the minute even though the face is free.
        if (combo.state === "live") return "billing";
        if (combo.state === "connecting" || combo.state === "checking") return "starting";
        return "offline";
      }
      if (anam.state === "unset") return "unset";
      if (anam.state === "live") return "ready";
      if (anam.state === "connecting" || anam.state === "checking") return "starting";
      return "offline";
    },
    [localUp, anam.state, gem.state, combo.state],
  );

  // ---- the conversation ---------------------------------------------------
  // Same turn for all three: hear, think, answer out loud. Only the mouth differs.
  const [lines, setLines] = useState<TalkLine[]>([]);
  const linesRef = useRef<TalkLine[]>([]);
  const addLine = useCallback((l: TalkLine) => {
    linesRef.current = [...linesRef.current, l].slice(-40);
    setLines(linesRef.current);
  }, []);
  const solo = useVoiceOnly();
  const mouth = useRef({ face, solo, anam, isApi });
  mouth.current = { face, solo, anam, isApi };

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
      if (m.isApi) {
        if (m.anam.state === "live" && (await m.anam.say(text))) return;
      } else if (m.face.state === "live" && (await m.face.say(text))) {
        return;
      }
      await m.solo.say(text);
    }, []),
    hush: useCallback(() => {
      const m = mouth.current;
      if (m.isApi) void m.anam.interrupt();
      else void m.face.interrupt();
      m.solo.hush();
    }, []),
  });
  const { stop: stopTalk } = talk;
  useEffect(() => stopTalk, [selected, stopTalk]);

  // ---- a minute with nobody talking ends the session ----------------------
  // Kept from the rented face, for a different reason: Anam counts a session's
  // seconds whether or not anyone speaks, so an abandoned one is the only way
  // to waste the free minutes. There is no first-connect window to allow for
  // any more — a session is open in seconds, not in ten minutes.
  const lastTalk = useRef(0);
  useEffect(() => {
    if (talk.state !== "off" && talk.state !== "listening") lastTalk.current = Date.now();
  }, [talk.state, talk.heard]);
  const stopApi = useCallback(
    (why?: string) => {
      if (why) setStoppedWhy(why);
      anam.stop();
      lastTalk.current = 0;
    },
    [anam],
  );
  useEffect(() => {
    if (anam.state !== "live") return;
    if (!lastTalk.current) lastTalk.current = Date.now();
    const t = setInterval(() => {
      if (Date.now() - lastTalk.current < QUIET_MS) return;
      stopApi("Ended after a minute with nobody talking, so it doesn't eat the free minutes. Start him again any time.");
      // Once a second, not every five: the page now shows this countdown, and a
      // counter that sits on "0s" for four seconds is a counter telling lies.
    }, 1_000);
    return () => clearInterval(t);
  }, [anam.state, stopApi]);

  // A sound when he is ready (the owner's ask, kept). A session opens in
  // seconds now rather than minutes, so it is a short confirmation rather than
  // a summons — once, when he goes live, not on every render that still is.
  const sounded = useRef(false);
  useEffect(() => {
    if (anam.state !== "live") {
      sounded.current = false;
      return;
    }
    if (!sounded.current) {
      sounded.current = true;
      playChime();
    }
  }, [anam.state]);

  const avatarVoice: AvatarVoice = {
    state: talk.state === "off" ? "off" : talk.state === "listening" ? "waiting" : talk.state,
    analyser: solo.analyser,
    speech: solo.speech,
  };

  const linesEnd = useRef<HTMLDivElement>(null);
  // The transcript follows the talking — but only while you are already at the
  // bottom of it. Scrolling up to re-read something and being yanked back down
  // mid-sentence is how a log stops being readable, so a reader who has moved
  // away is left where they are until they come back.
  useEffect(() => {
    const box = linesEnd.current?.parentElement;
    if (!box) return;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 90;
    if (!near) return;
    if (reduced) box.scrollTop = box.scrollHeight;
    else linesEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lines.length, gem.lines.length, combo.lines.length, talk.heard, gem.speaking, combo.speaking, reduced]);

  // The countdown ticks once a second, and only while there is something to
  // count down: an idle page should not re-render every second forever.
  useEffect(() => {
    if (anam.state !== "live") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [anam.state]);

  const live = isCombo
    ? combo.state === "live"
    : isGem
      ? gem.state === "live"
      : isApi
        ? anam.state === "live"
        : face.state === "live";
  // Seconds until the quiet rule ends the session. Before anyone has spoken the
  // clock runs from when he came on screen, which is what `openedAt` is for.
  const quietFrom = lastTalk.current || anam.openedAt || now;
  const quietSecs = Math.max(0, Math.ceil((QUIET_MS - (now - quietFrom)) / 1000));
  // The two agents that hear the microphone themselves: their own session IS
  // the conversation, so the hub's Talk button and type box do not apply. The
  // talk row and the transcript are the same for both, so they share one
  // narrow view of them rather than each getting a copy.
  const selfHeard: {
    state: string;
    speaking: boolean;
    lines: { role: "you" | "agent"; text: string }[];
    stop: (why?: string) => void;
  } | null = isCombo ? combo : isGem ? gem : null;
  const ready = agent.surface === "three" || (!selfHeard && live);
  // Does the stage itself already carry the screen's one primary action?
  // (Its "connecting" panels deliberately carry no button at all.)
  const stageAsks = selfHeard
    ? selfHeard.state !== "live"
    : isApi
      ? anam.state !== "live" && anam.state !== "connecting"
      : agent.surface !== "three" &&
        !face.stream &&
        !["connecting", "checking", "waking"].includes(face.state);
  const micIsPrimary = !selfHeard && !stageAsks;

  const connectHelper = async () => {
    const a = document.createElement("a");
    a.href = START_LINK;
    a.click();
    await connectPc();
    face.retry();
  };

  // The stream is state, not a ref, so it has to be attached when it arrives.
  // (Anam's SDK attaches itself to its own element, by id.)
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.srcObject = face.stream;
  }, [face.stream]);

  function pick(id: AgentId) {
    setError(null);
    if (!agentById(id)) return;
    // The gate is back, for one agent. Three of these are free and switching to
    // them is just a click; Gemini Live is billed by Google per minute, and the
    // owner has been charged by a thing he did not mean to start before. So the
    // billed one is asked for, not slid into.
    if (needsConfirm(id) && id !== selected) {
      setPending(id);
      return;
    }
    setPending(null);
    setSelected(id);
  }

  const startApi = () => {
    setError(null);
    setStoppedWhy(null);
    lastTalk.current = 0;
    // This click is the gesture the browser wants before it will let us make a
    // sound, so arm the chime here.
    armChime();
    anam.retry();
  };

  // The limit is the owner's, so it outlives the tab.
  useEffect(() => {
    const saved = Number(localStorage.getItem("rta:gemini-limit") ?? "");
    if (Number.isFinite(saved) && saved > 0) setSpendLimit(saved);
  }, []);
  useEffect(() => {
    if (spendLimit === null) localStorage.removeItem("rta:gemini-limit");
    else localStorage.setItem("rta:gemini-limit", String(spendLimit));
  }, [spendLimit]);

  useEffect(() => {
    if (!isGem && !isCombo) return;
    void fetch("/api/realtime-agent/gemini/usage")
      .then((r) => r.json())
      .then((b: { runs?: SessionRecord[] }) => setRuns(b.runs ?? []))
      .catch(() => undefined);
  }, [isGem, isCombo]);

  // A finished session is filed as soon as it ends, so "what did that cost"
  // survives the tab closing.
  const gemWasLive = useRef(false);
  useEffect(() => {
    if (gem.state === "live") {
      gemWasLive.current = true;
      return;
    }
    if (!gemWasLive.current) return;
    gemWasLive.current = false;
    const seconds = Math.round(gem.elapsed);
    const cost = costOf(gem.usage);
    if (seconds <= 0) return;
    const body = JSON.stringify({ seconds, cost, custom: gem.custom });
    void fetch("/api/realtime-agent/gemini/usage", { method: "POST", body, keepalive: true })
      .then((r) => r.json())
      .then((b: { runs?: SessionRecord[] }) => setRuns(b.runs ?? []))
      .catch(() => navigator.sendBeacon?.("/api/realtime-agent/gemini/usage", new Blob([body], { type: "text/plain" })));
  }, [gem.state, gem.elapsed, gem.usage, gem.custom]);

  // The combo agent spends on the same Vertex project, so its sessions go in
  // the same ledger — otherwise "what did today cost" would be short by
  // however long the owner spent wearing their own face. `custom` is true by
  // definition here: wearing their own face is the whole point of it.
  const comboWasLive = useRef(false);
  useEffect(() => {
    if (combo.state === "live") {
      comboWasLive.current = true;
      return;
    }
    if (!comboWasLive.current) return;
    comboWasLive.current = false;
    const seconds = Math.round(combo.elapsed);
    const cost = costOf(combo.usage);
    if (seconds <= 0) return;
    const body = JSON.stringify({ seconds, cost, custom: true });
    void fetch("/api/realtime-agent/gemini/usage", { method: "POST", body, keepalive: true })
      .then((r) => r.json())
      .then((b: { runs?: SessionRecord[] }) => setRuns(b.runs ?? []))
      .catch(() => navigator.sendBeacon?.("/api/realtime-agent/gemini/usage", new Blob([body], { type: "text/plain" })));
  }, [combo.state, combo.elapsed, combo.usage]);

  // ---- a photo dropped anywhere on the page ------------------------------
  // The file is kept, not consumed: if it lands on an agent that cannot wear a
  // photograph the page says so and offers to carry it to one that can, rather
  // than swallowing it or making you find the file again.
  const [dropped, setDropped] = useState<File | null>(null);
  const [dropNote, setDropNote] = useState<string | null>(null);
  const [overPage, setOverPage] = useState(false);
  const dragDepth = useRef(0);

  // Can this agent take it right now, or is it still showing a paste box?
  const canWearNow =
    agent.surface === "anam"
      ? anam.blocker !== "no-key"
      : agent.surface === "gemini"
        ? gem.blocker !== "no-project" && gem.blocker !== "no-credentials" && gem.state !== "unset"
        : agent.surface === "combo"
          // Its face is built through Anam, so an Anam key is what it needs to
          // take a photo — Google's half has nothing to do with wearing one.
          ? combo.blocker !== "no-anam"
          : false;

  const takeFile = useCallback(
    (file: File | null) => {
      const wrong = checkDrop(file ? { type: file.type, name: file.name } : null);
      if (wrong || !file) {
        setDropped(null);
        setDropNote(wrong);
        return;
      }
      setDropped(file);
      setDropNote(dropLanded(agent.surface, file.name, canWearNow));
    },
    [agent.surface, canWearNow],
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      dragDepth.current = 0;
      setOverPage(false);
      takeFile(e.dataTransfer?.files?.[0] ?? null);
    },
    [takeFile],
  );

  const offer = dropped ? dropOffer(agent.surface) : null;

  const recheck = () => {
    setError(null);
    void readLocal();
  };

  return (
    <div
      className="rta"
      data-over={String(overPage)}
      onDragEnter={(e) => {
        if (!e.dataTransfer?.types?.includes("Files")) return;
        dragDepth.current += 1;
        setOverPage(true);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) e.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setOverPage(false);
      }}
      onDrop={onDrop}
    >
      {/* Shown only while a file is actually over the page, because a standing
          "drop here" box on a page about talking would be noise. */}
      {overPage && (
        <div className="rta-drop" role="status">
          <ImagePlus size={28} aria-hidden />
          <strong>Drop the photo and he&rsquo;ll wear it</strong>
          <span>
            {wearer(agent.surface)
              ? "It goes straight to the agent you have open."
              : "This agent can’t wear one — I’ll offer to move it to the one that can."}
          </span>
        </div>
      )}
      {/* Glass needs something behind it. One slow light and a grain, nothing
          decorative on top of them. */}
      <div className="rta-sky" aria-hidden />

      <header className="rta-head">
        <h1>Realtime Agent</h1>
        <p>
          Five faces, one page. Pick one and speak — they answer out loud. Three of them are free. The two that
          think for themselves run on Google and charge by the minute, so their meter runs on screen — and the last
          one wears <em>your</em> face while Google does the seeing.
        </p>
      </header>

      {/* The page introducing itself. Every feature on this screen is named
          here in words, because the owner should never hunt for one. */}
      <nav className="rta-rail" data-rail="realtime-agent" aria-label="What this page does">
        {RAIL.map((r) => (
          <div className="rta-rail-item" key={r.label}>
            <r.icon size={20} aria-hidden />
            <span className="rta-rail-label">{r.label}</span>
            <span className="rta-rail-line">{r.line}</span>
          </div>
        ))}
      </nav>

      {stoppedWhy && !live && isApi && (
        <p className="rta-error" role="status">
          {stoppedWhy}
        </p>
      )}

      {/* The month's free minutes. Shown whenever the API agent is picked, not
          only while a session is open: the useful moment is BEFORE you press
          Talk. It is a quiet fact, not the alarm the old money meter was. */}
      {isApi && anam.minutes && (
        <section className="rta-free" data-out={anam.minutes.out} aria-live="polite">
          <div className="rta-free-cell">
            <div className="rta-free-label">Free minutes left</div>
            <div className="rta-free-figure">
              <NumberTicker value={anam.minutes.left} data-component="@magicui/number-ticker" />
              <span className="rta-free-unit">of 30</span>
            </div>
          </div>
          <div className="rta-free-cell">
            <div className="rta-free-label">This month</div>
            <div className="rta-free-fact">{anam.minutes.line}</div>
          </div>
          {live && (
            <div className="rta-free-cell">
              <div className="rta-free-label">Ends if quiet in</div>
              <div className="rta-free-fact rta-free-count">{quietSecs}s</div>
            </div>
          )}
          <span className="rta-free-spacer" />
          {live && (
            <button className="rta-btn" data-kind="stop" onClick={() => stopApi()}>
              <Square size={17} aria-hidden /> End the session
            </button>
          )}
        </section>
      )}

      {pending && (
        <section className="rta-gate" role="alertdialog" aria-label="This agent costs money">
          <h2 className="rta-gate-title">{agentById(pending)?.name} costs money to run</h2>
          <p className="rta-gate-line">
            Google charges about {money(RATES.audioInPerMin + RATES.audioOutPerMin)} a minute while you are talking
            with him — roughly {money((RATES.audioInPerMin + RATES.audioOutPerMin) * 60)} an hour — and a little more
            when he is watching your camera or your screen.{" "}
            {pending === "own-face"
              ? "That is Google's half, the thinking and the seeing. Your face comes from Anam and is free. "
              : ""}
            Nothing starts until you press Start on the next screen, and the meter is on the page the whole time.
          </p>
          <div className="rta-gate-acts">
            <button
              className="rta-btn"
              data-kind="primary"
              data-primary
              onClick={() => {
                const id = pending;
                setPending(null);
                setSelected(id);
              }}
            >
              <Sparkles size={17} aria-hidden /> Open {agentById(pending)?.name}
            </button>
            <button className="rta-btn" onClick={() => setPending(null)}>
              Stay on the free ones
            </button>
          </div>
        </section>
      )}

      {(isGem || isCombo) && (
        <GeminiMeter live={isCombo ? combo : gem} past={runs} limit={spendLimit} onLimit={setSpendLimit} />
      )}

      <nav className="rta-picker" aria-label="Choose an agent">
        {AGENTS.map((a) => {
          const h = health(a);
          const Icon = ICONS[a.id];
          const on = selected === a.id;
          return (
            <MagicCard
              key={a.id}
              className="rta-card"
              gradientSize={240}
              gradientColor="rgba(120,160,255,0.09)"
              gradientFrom="#6ea8ff"
              gradientTo="#7af2e0"
              surface="var(--rta-glass)"
              restingBorder={on ? "var(--rta-accent-edge)" : "var(--rta-edge)"}
              data-on={String(on)}
              data-component="@magicui/magic-card"
            >
              {/* Which one you picked, said by the card's own edge rather than
                  by a tint you have to compare against its neighbours. */}
              {on && (
                <ShineBorder
                  borderWidth={2}
                  duration={9}
                  shineColor={["#6ea8ff", "#7af2e0", "#6ea8ff"]}
                  className="rta-card-shine"
                  dataComponent="@magicui/shine-border"
                />
              )}
              <button className="rta-card-hit" aria-pressed={on} onClick={() => pick(a.id)}>
                <span className="rta-card-top">
                  <span className="rta-card-name">
                    <Icon size={20} aria-hidden />
                    {a.name}
                  </span>
                  <span className="rta-state" data-health={h}>
                    <span className="rta-dot" aria-hidden />
                    {HEALTH_LABEL[h]}
                  </span>
                </span>
                <span className="rta-card-tag">{a.tag}</span>
                {/* What it is really serving, read from LiveTalking itself. */}
                {a.id === "local-face" && localCfg && (
                  <span className="rta-card-live" data-sample={localCfg.sample}>
                    {describeLive(localCfg)}
                    {localCfg.sample && " — LiveTalking's demo avatar, not yours"}
                  </span>
                )}
                {/* What it costs, on every card, in the same place. A cost
                    line only on the agents that charge teaches nothing: the
                    silence on the others reads as "unknown", not as "free". */}
                <span className="rta-card-price" data-kind={a.costKind}>
                  {a.costKind === "billed" ? <Gauge size={15} aria-hidden /> : <Check size={15} aria-hidden />}
                  {a.cost}
                </span>

              </button>
            </MagicCard>
          );
        })}
      </nav>

      {error && (
        <p className="rta-error" role="alert">
          <CircleAlert size={17} aria-hidden /> {error}
        </p>
      )}

      {dropNote && (
        <p className="rta-drop-note" role="status" data-bad={String(!dropped)}>
          {dropped ? <ImagePlus size={17} aria-hidden /> : <CircleAlert size={17} aria-hidden />}
          <span>{dropNote}</span>
          {offer && (
            <button
              className="rta-btn"
              onClick={() => {
                const to = offer.to;
                setDropNote(dropLanded(agentById(to)!.surface, dropped?.name ?? "the photo", anam.blocker !== "no-key"));
                pick(to);
              }}
            >
              {offer.label}
            </button>
          )}
          <button
            className="rta-btn rta-drop-drop"
            onClick={() => {
              setDropped(null);
              setDropNote(null);
            }}
          >
            Forget it
          </button>
        </p>
      )}

      {!pending && (
      <>
      <section className="rta-stage" data-standout data-surface={agent.surface} aria-label={`${agent.name} stage`}>
        {agent.surface === "three" ? (
          <div className="rta-stage-3d" ref={stage3d}>
            {canvasReady && <AvatarScene key={canvasKey} voice={avatarVoice} busy={talk.state === "thinking"} variant="hero" reduced={reduced} />}
          </div>
        ) : isGem ? (
          // Google sends fragmented MP4 down the socket, which MediaSource
          // feeds to this element by id - so like Anam's, it has to exist
          // before the session opens, not after.
          <>
            <video id={GEMINI_VIDEO_ID} autoPlay playsInline data-live={gem.state === "live"} />
            {gem.state === "live" && (
              <BorderBeam
                size={120}
                duration={7}
                borderWidth={2}
                colorFrom="#6ea8ff"
                colorTo="#7af2e0"
                dataComponent="@magicui/border-beam"
              />
            )}
            {gem.state === "live" && <GeminiControls live={gem} />}
            {gem.state !== "live" && (
              <div className="rta-empty" role="status">
                {gem.state === "connecting" ? (
                  <>
                    <strong>Opening the session</strong>
                    <span className="rta-empty-line">{gem.note || "Asking Google for a socket."}</span>
                  </>
                ) : gem.state === "unset" || gem.blocker === "no-project" || gem.blocker === "no-credentials" ? (
                  <>
                    <strong>Gemini Live is not set up yet</strong>
                    <span className="rta-empty-line">{geminiBlockerText(gem.blocker)}</span>
                    <GeminiSetup blocker={gem.blocker} onSaved={() => gem.recheck()} />
                  </>
                ) : gem.blocker === "no-allowlist" || gem.blocker === "no-custom-avatar" ? (
                  // Google refused. This is the one thing the brief was most
                  // insistent about: say so, never swap in another face.
                  <>
                    <strong>Google turned this session down</strong>
                    <span className="rta-empty-line">{geminiBlockerText(gem.blocker)}</span>
                    <GeminiStart live={gem} dropped={dropped} onTook={() => setDropped(null)} />
                  </>
                ) : (
                  <>
                    <strong>Not running</strong>
                    <span className="rta-empty-line">{gem.error || capLine(false)}</span>
                    <GeminiStart live={gem} dropped={dropped} onTook={() => setDropped(null)} />
                  </>
                )}
              </div>
            )}
          </>
        ) : isCombo ? (
          // Anam's SDK attaches to this element by id, so like the other two
          // video agents it has to exist before the session opens, not after.
          <>
            <video id={COMBO_VIDEO_ID} autoPlay playsInline data-live={combo.state === "live"} />
            {combo.state === "live" && (
              <BorderBeam
                size={120}
                duration={7}
                borderWidth={2}
                colorFrom="#6ea8ff"
                colorTo="#7af2e0"
                dataComponent="@magicui/border-beam"
              />
            )}
            {combo.state === "live" && (
              // The same camera and screen buttons as Gemini's — it is the
              // same Google session underneath. Only the cap differs: Anam's
              // free plan ends a conversation sooner than Google would.
              <GeminiControls live={combo} capText={comboCapLine(combo.minutes?.leftSeconds)} />
            )}
            {combo.state !== "live" && (
              <div className="rta-empty" role="status">
                {combo.state === "connecting" ? (
                  <>
                    <strong>Opening both halves</strong>
                    <span className="rta-empty-line">
                      {combo.note || "Your face first, then Google’s line."}
                    </span>
                  </>
                ) : combo.blocker === "no-google" || combo.blocker === "no-project" ? (
                  // Google's half is missing: the same paste box the Gemini
                  // agent uses, because it is the same credential.
                  <>
                    <strong>Google&rsquo;s half isn&rsquo;t set up yet</strong>
                    <span className="rta-empty-line">{comboBlockerText(combo.blocker)}</span>
                    <GeminiSetup blocker={combo.blocker} onSaved={() => combo.recheck()} />
                  </>
                ) : combo.blocker === "no-anam" ? (
                  <>
                    <strong>The face half isn&rsquo;t set up yet</strong>
                    <span className="rta-empty-line">{comboBlockerText(combo.blocker)}</span>
                    <AnamKeyBox onSaved={() => combo.recheck()} />
                  </>
                ) : combo.blocker === "no-avatar" || combo.blocker === "no-voice" ? (
                  // The one that matters most: this is where the owner's own
                  // photo becomes the face Google's voice comes out of. The
                  // same picker as the API agent, writing the same stored
                  // face, so a photo set on either agent is worn by both.
                  <>
                    <strong>
                      {combo.blocker === "no-avatar" ? "Give him your face" : "Anam needs a voice on file"}
                    </strong>
                    <span className="rta-empty-line">{comboBlockerText(combo.blocker)}</span>
                    <AnamFacePicker
                      onChosen={() => combo.recheck()}
                      dropped={dropped}
                      onTook={() => setDropped(null)}
                    />
                  </>
                ) : combo.blocker === "no-minutes" ? (
                  <>
                    <strong>This month&rsquo;s free face minutes are gone</strong>
                    <span className="rta-empty-line">{comboBlockerText(combo.blocker)}</span>
                  </>
                ) : (
                  <>
                    <strong>
                      {combo.avatar
                        ? combo.own
                          ? `Ready — he’ll wear your face`
                          : `Ready — but that’s a stock face`
                        : "Ready"}
                    </strong>
                    <span className="rta-empty-line">{combo.error || comboFaceLine(combo.avatar, combo.own)}</span>
                    {/* The whole point of this agent is whose face answers, so
                        the photo box sits on the ready screen rather than
                        behind a cog — the same picker, and the same stored
                        face, the API agent uses, so a photo added on either is
                        worn by both. */}
                    <AnamFacePicker
                      onChosen={() => combo.recheck()}
                      dropped={dropped}
                      onTook={() => setDropped(null)}
                    />
                    <button
                      className="rta-btn"
                      data-kind="primary"
                      data-primary
                      disabled={combo.state === "checking"}
                      onClick={() => combo.start()}
                    >
                      {combo.state === "checking" ? (
                        <Loader2 size={17} className="rta-spin" aria-hidden />
                      ) : (
                        <UserRound size={17} aria-hidden />
                      )}
                      {combo.state === "checking" ? "Checking both halves" : "Start him"}
                    </button>
                    <span className="rta-empty-line">
                      Your face, lip-synced to Google&rsquo;s voice. He hears you and can watch your camera or your
                      screen once he&rsquo;s running. {comboPlanLine()}
                    </span>
                  </>
                )}
              </div>
            )}
          </>
        ) : isApi ? (
          // The element has to exist BEFORE the session starts: Anam's SDK
          // attaches to it by id, so it cannot be rendered only once he is live.
          <>
            <video id={VIDEO_ID} autoPlay playsInline data-live={anam.state === "live"} />
            {/* Only while a session is open, because that is exactly what it
                means: he is live, and the month's minutes are running. */}
            {anam.state === "live" && (
              <BorderBeam
                size={120}
                duration={7}
                borderWidth={2}
                colorFrom="#6ea8ff"
                colorTo="#7af2e0"
                dataComponent="@magicui/border-beam"
              />
            )}
            {anam.state !== "live" && (
              <div className="rta-empty" role="status">
                {anam.state === "connecting" ? (
                  <>
                    <strong>Starting him</strong>
                    <span className="rta-empty-line">{anam.note || "Opening the session."}</span>
                  </>
                ) : anam.state === "unset" ? (
                  <>
                    <strong>The API agent is not set up yet</strong>
                    <span className="rta-empty-line">{blockerText(anam.blocker)}</span>
                    {/* The box rather than a link away: a key pasted here works
                        on the next press, with no environment variable and no
                        redeploy. `recheck` is what turns the box into a face. */}
                    {anam.blocker === "no-key" ? (
                      <AnamKeyBox onSaved={() => anam.recheck()} />
                    ) : (
                      <span className="rta-empty-fix">
                        <a className="rta-btn" data-kind="primary" data-primary href="/apps/jarvis#connections/realtime-agent">
                          Set up the key
                        </a>
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <strong>Not running</strong>
                    <span className="rta-empty-line">{anam.error || stoppedWhy || planLine()}</span>
                    {/* Which face he wears is part of starting him, so it is
                        asked here rather than hidden behind a settings cog. */}
                    <AnamFacePicker
                      onChosen={() => anam.recheck()}
                      dropped={dropped}
                      onTook={() => setDropped(null)}
                    />
                    <span className="rta-empty-fix">
                      <button className="rta-btn" data-kind="primary" data-primary onClick={startApi}>
                        <Radio size={17} aria-hidden /> Start the API agent
                      </button>
                    </span>
                  </>
                )}
              </div>
            )}
          </>
        ) : face.stream ? (
          <video ref={video} autoPlay playsInline muted={false} />
        ) : face.state === "connecting" || face.state === "checking" || face.state === "waking" ? (
          <div className="rta-empty" role="status">
            {/* eslint-disable-next-line @next/next/no-img-element -- the same 145 KB still the other live pages use */}
            <img className="rta-waking" src="/ai-live-studio/alex.jpg" width={900} height={1612} alt="" />
            <strong>{face.state === "waking" ? "Waking Alex up" : `Connecting to ${agent.name}`}</strong>
            <span className="rta-empty-line">{face.note || "Opening the video channel."}</span>
          </div>
        ) : (
          <div className="rta-empty">
            <strong>Alex couldn&rsquo;t wake up</strong>
            <span className="rta-empty-line">{face.note || agent.needs}</span>
            <span className="rta-empty-fix">
              {face.fix === "connect" ? (
                <button className="rta-btn" data-kind="primary" data-primary onClick={() => void connectHelper()}>
                  Connect to my PC
                </button>
              ) : (
                <button className="rta-btn" data-kind="primary" data-primary onClick={face.retry}>
                  Wake him up
                </button>
              )}
            </span>
          </div>
        )}
      </section>

      {/* Gemini hears and answers on its own socket, so the hub's Talk button
          and type box would be a second, silent way in that does nothing. It
          gets its own row instead: what it can see, and how to end it. */}
      {selfHeard ? (
        <div className="rta-talk" data-surface="gemini">
          <span className="rta-talk-state" data-state={selfHeard.speaking ? "speaking" : "off"} role="status">
            {selfHeard.state === "live"
              ? selfHeard.speaking
                ? "He is answering. Just talk over him if you want to cut in."
                : "He is listening. Say anything — there is no button to hold."
              : "Press Start above and he hears you straight away. No Talk button on this one."}
          </span>
          {selfHeard.state === "live" && (
            <button className="rta-btn" data-kind="stop" data-primary onClick={() => selfHeard.stop("You ended it.")}>
              <Square size={17} aria-hidden /> End the session
            </button>
          )}
        </div>
      ) : (
      <div className="rta-talk">
        <button
          className="rta-btn rta-mic"
          // One filled accent element per screen, so when the stage is asking
          // for something the microphone steps back to glass rather than
          // competing with it.
          data-kind={micIsPrimary ? "primary" : undefined}
          {...(micIsPrimary ? { "data-primary": "" } : {})}
          data-on={talk.on}
          aria-pressed={talk.on}
          onClick={talk.toggle}
          disabled={!ready && !talk.on}
        >
          {talk.on ? <MicOff size={20} aria-hidden /> : <Mic size={20} aria-hidden />}
          {talk.on ? "Stop talking" : "Talk to him"}
        </button>
        <span className="rta-talk-state" data-state={talk.state} role="status">
          {talk.on || talk.state !== "off" ? TALK_LABEL[talk.state] : ready ? "Press Talk, then just speak. He answers out loud." : "He can talk as soon as he\u2019s awake."}
        </span>
        {talk.state === "speaking" && (
          <button className="rta-btn" type="button" onClick={talk.interrupt}>
            <Square size={17} aria-hidden /> Cut him off
          </button>
        )}
      </div>
      )}

      {selfHeard && selfHeard.lines.length > 0 && (
        <div className="rta-lines" aria-live="polite" aria-label="Conversation">
          {selfHeard.lines.map((l, i) => (
            <p
              key={i}
              className="rta-line"
              data-role={l.role}
              data-live={String(l.role !== "you" && i === selfHeard.lines.length - 1 && selfHeard.speaking)}
            >
              <b>{l.role === "you" ? "You" : isCombo ? "Your face" : "Gemini"}</b> {l.text}
            </p>
          ))}
          <div ref={linesEnd} />
        </div>
      )}

      {!selfHeard && (lines.length > 0 || talk.heard) && (
        <div className="rta-lines" aria-live="polite" aria-label="Conversation">
          {lines.map((l, i) => (
            <p
              key={i}
              className="rta-line"
              data-role={l.role}
              // The one he is saying out loud right now, lit while he says it.
              data-live={String(
                l.role !== "you" && i === lines.length - 1 && talk.state === "speaking",
              )}
            >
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

      {!selfHeard && (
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
          placeholder={ready ? "Or type to him\u2026" : "Not connected yet"}
          disabled={!ready}
          maxLength={600}
          aria-label={`What to say to the ${agent.name}`}
        />
        <button className="rta-btn" type="submit" disabled={!ready || !line.trim()}>
          <Send size={17} aria-hidden /> Send
        </button>
      </form>
      )}

      {talk.error && (
        <p className="rta-error" role="alert">
          <CircleAlert size={17} aria-hidden /> {talk.error}
        </p>
      )}

      {(isCombo ? combo.error : isGem ? gem.error : isApi ? anam.error : face.error) && (
        <p className="rta-error" role="alert">
          <CircleAlert size={17} aria-hidden />{" "}
          {isCombo ? combo.error : isGem ? gem.error : isApi ? anam.error : face.error}
        </p>
      )}

      <div className="rta-foot">
        <button className="rta-btn" onClick={recheck}>
          <RefreshCw size={17} aria-hidden /> Re-check
        </button>
        {live && (
          <span
            className="rta-state"
            data-health={(selfHeard ? selfHeard.speaking : isApi ? anam.speaking : face.speaking) ? "billing" : "ready"}
          >
            <span className="rta-dot" aria-hidden />
            <Radio size={16} aria-hidden />{" "}
            {(selfHeard ? selfHeard.speaking : isApi ? anam.speaking : face.speaking) ? "Speaking" : "Streaming"}
          </span>
        )}
        {isApi && live && anam.avatar && <span className="rta-card-live">Anam face: {anam.avatar}</span>}
        {isCombo && combo.avatar && <span className="rta-card-live">Your face: {combo.avatar}</span>}
        {isGem && live && (
          <span className="rta-card-live">
            {gem.custom ? "Wearing your photo" : "Google\u2019s built-in face"} · {gem.region}
          </span>
        )}
      </div>
      </>
      )}
    </div>
  );
}
