"use client";

// The detent dial: the target return the max bid is solved for (20/30/50/100%).
// A slider for keyboards and screen readers; a click steps it round.

import { TARGETS } from "@/lib/money-deals/flipSheet";

export function DealFlipDial({ index, onChange }: { index: number; onChange: (i: number) => void }) {
  const last = TARGETS.length - 1;
  const i = Math.max(0, Math.min(last, index));
  const target = TARGETS[i];
  const f = i / last;
  const ang = Math.PI * (1 - f);
  const notches = [];
  for (let n = 0; n <= last; n++) {
    const a = Math.PI * (1 - n / last);
    notches.push(<line key={`d${n}`} x1={75 + 66 * Math.cos(a)} y1={82 - 66 * Math.sin(a)} x2={75 + 73 * Math.cos(a)} y2={82 - 73 * Math.sin(a)} className="dfl-notch" />);
  }
  for (let q = 0; q <= 24; q++) {
    const a = Math.PI * (1 - q / 24);
    notches.push(<line key={`t${q}`} x1={75 + 62 * Math.cos(a)} y1={82 - 62 * Math.sin(a)} x2={75 + 64.5 * Math.cos(a)} y2={82 - 64.5 * Math.sin(a)} className="dfl-tick" />);
  }
  return (
    <div
      className="dfl-dial"
      tabIndex={0}
      role="slider"
      aria-label="Target return for the max bid"
      aria-valuemin={TARGETS[0]}
      aria-valuemax={TARGETS[last]}
      aria-valuenow={target}
      aria-valuetext={`${target}%`}
      data-component="detent-dial"
      onClick={() => onChange(i >= last ? 0 : i + 1)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowUp") {
          e.preventDefault();
          onChange(Math.min(last, i + 1));
        } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
          e.preventDefault();
          onChange(Math.max(0, i - 1));
        } else if (e.key === "Home") {
          e.preventDefault();
          onChange(0);
        } else if (e.key === "End") {
          e.preventDefault();
          onChange(last);
        }
      }}
    >
      <svg width="150" height="96" viewBox="0 0 150 96" aria-hidden="true">
        <g>{notches}</g>
        <path d="M15 82 A60 60 0 0 1 135 82" fill="none" className="dfl-arc" strokeWidth="2" />
        <path d="M15 82 A60 60 0 0 1 135 82" fill="none" className="dfl-arc-on" strokeWidth="2" pathLength={100} strokeDasharray={`${(f * 100).toFixed(1)} 100`} />
        <line x1="75" y1="82" x2={75 + 52 * Math.cos(ang)} y2={82 - 52 * Math.sin(ang)} className="dfl-needle" strokeWidth="1.2" />
        <circle cx="75" cy="82" r="3" className="dfl-hub" />
      </svg>
      <div className="lab">TARGET {target}%</div>
    </div>
  );
}
