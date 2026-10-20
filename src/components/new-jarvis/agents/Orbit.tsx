"use client";

// The orbit: one agent at a glance. Arc = scorecard progress, comet = a step
// is running right now, spark = a heartbeat just brought new lines, shimmer =
// the bar was just raised. See agents.css for why motion means something here.

import { useEffect, useRef, useState } from "react";
import { phaseOf, scorePct, type Agent, type Phase } from "@/lib/new-jarvis/agents";

export type Tone = "working" | "need" | "bad" | "met" | "idle";

export function toneOf(phase: Phase): Tone {
  if (phase === "working" || phase === "next" || phase === "running") return "working";
  if (phase === "waiting") return "need";
  if (phase === "interrupted") return "bad";
  if (phase === "done") return "met";
  return "idle";
}

export function Orbit({ agent, now, size = 44, glyph }: { agent: Agent; now: string; size?: number; glyph?: string }) {
  const phase = phaseOf(agent, now);
  const tone = toneOf(phase);
  const pct = scorePct(agent);
  const r = 19;
  const c = 2 * Math.PI * r;
  const moving = phase === "working";

  // A spark per heartbeat that brought something, a shimmer per level-up.
  const lines = agent.live?.lines.length ?? 0;
  const [spark, setSpark] = useState(0);
  const [raise, setRaise] = useState(0);
  const seenLines = useRef(lines);
  const seenLevel = useRef(agent.level);
  useEffect(() => {
    if (moving && lines !== seenLines.current) setSpark((n) => n + 1);
    seenLines.current = lines;
  }, [lines, moving]);
  useEffect(() => {
    if (agent.level > seenLevel.current) setRaise((n) => n + 1);
    seenLevel.current = agent.level;
  }, [agent.level]);

  return (
    <svg
      className="ag-orbit"
      data-tone={tone}
      data-moving={moving}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label={`${agent.name}: ${pct}% of the scorecard${moving ? ", working now" : ""}`}
    >
      <circle className="ag-orbit__track" cx="24" cy="24" r={r} fill="none" strokeWidth="2" />
      <circle
        className="ag-orbit__arc"
        cx="24"
        cy="24"
        r={r}
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.max(0.02, pct / 100))}
        transform="rotate(-90 24 24)"
      />
      <circle className="ag-orbit__core" cx="24" cy="24" r="12.5" strokeWidth="1" />
      <text className="ag-orbit__glyph" x="24" y="24" textAnchor="middle" dominantBaseline="central" fontSize={agent.level ? 9 : 11} fontWeight={700}>
        {agent.level ? `L${agent.level}` : glyph ?? `${pct}`}
      </text>
      <g className="ag-orbit__comet">
        <circle cx="24" cy={24 - r} r="2.4" />
      </g>
      {spark > 0 && (
        <g key={`s${spark}`} className="ag-spark">
          <circle cx="24" cy="24" r="13.5" strokeWidth="1" />
        </g>
      )}
      {raise > 0 && (
        <g key={`r${raise}`} className="ag-raise">
          <circle cx="24" cy="24" r={r} strokeWidth="2" strokeDasharray="6 5" />
        </g>
      )}
    </svg>
  );
}

export function ago(iso: string | undefined, now: string): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((new Date(now).getTime() - new Date(iso).getTime()) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

/** "1:42" or "1:02:09" since a moment. */
export function clock(from: string, now: string): string {
  const s = Math.max(0, Math.floor((new Date(now).getTime() - new Date(from).getTime()) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** "in 2 min" until a moment. */
export function until(iso: string | undefined, now: string): string {
  if (!iso) return "";
  const s = Math.max(0, Math.round((new Date(iso).getTime() - new Date(now).getTime()) / 1000));
  if (s < 60) return `in ${s}s`;
  return `in ${Math.round(s / 60)} min`;
}
