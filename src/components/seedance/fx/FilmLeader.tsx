"use client";

import "./fx.css";

// Making the video: a film leader counting the job down, saying what the
// renderer is really doing this second. The number is the stage left to do,
// never a guess dressed up as a countdown.

export type LeaderStage = "watching" | "choosing" | "cutting" | "effects" | "joining";
const STAGES: { id: LeaderStage; name: string }[] = [
  { id: "watching", name: "Watch your clips" }, { id: "choosing", name: "Choose the shots" }, { id: "cutting", name: "Cut to the audio" }, { id: "effects", name: "Put the effects in" }, { id: "joining", name: "Join and finish" },
];

export function leaderStage(stage: string | undefined): LeaderStage {
  return stage === "vfx" ? "effects" : stage === "join" || stage === "finish" ? "joining" : "cutting";
}

export function FilmLeader({ stage, say, progress, effects = true }: { stage: LeaderStage; say: string; progress: number; effects?: boolean }) {
  const list = STAGES.filter((s) => effects || s.id !== "effects");
  const now = list.findIndex((s) => s.id === stage);
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <div className="fxs-leader" data-component="@aceternity/multi-step-loader">
      <div className="fxs-ring" style={{ background: `conic-gradient(rgba(255,255,255,.3) ${pct}%, transparent 0)` }} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={say}><b key={now}>{list.length - now}</b></div>
      <h2 aria-live="polite">{say}</h2>
      <p>{effects ? "Effects are drawn frame by frame, so this can take several minutes. Keep this page open." : "Keep this page open while your PC cuts it."}</p>
      <ol>{list.map((s, i) => <li key={s.id} className={i < now ? "is-done" : i === now ? "is-on" : ""}>{i < now ? "✓ " : ""}{s.name}</li>)}</ol>
    </div>
  );
}
