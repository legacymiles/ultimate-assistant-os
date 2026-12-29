"use client";

// The cash detent dial: drag the needle round the arc, or use the arrow keys
// and the − / + buttons, which click between the notches.

import { useRef } from "react";
import { CASH_DETENTS, CASH_MAX, CASH_MIN, dialCash, dialFraction, niceCash, stepCash, usd0 } from "@/lib/money-deals/strategiesScale";

const CX = 75;
const CY = 82;

function polar(r: number, f: number): [number, number] {
  const a = Math.PI * (1 - f);
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
}

export function StrategiesDial({ cash, onCash }: { cash: number; onCash: (n: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const f = dialFraction(cash);
  const [nx, ny] = polar(52, f);

  const at = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const s = r.width / 150;
    const a = Math.atan2(r.top + CY * s - e.clientY, e.clientX - (r.left + CX * s));
    const clamped = Math.max(0, Math.min(Math.PI, a));
    onCash(niceCash(dialCash(1 - clamped / Math.PI)));
  };

  return (
    <div className="st-dialw">
      <div
        ref={ref}
        className="st-dial"
        tabIndex={0}
        role="slider"
        aria-label="Cash I have"
        aria-valuemin={CASH_MIN}
        aria-valuemax={CASH_MAX}
        aria-valuenow={Math.round(cash)}
        aria-valuetext={usd0(cash)}
        data-component="detent-dial"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            onCash(stepCash(cash, 1));
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            onCash(stepCash(cash, -1));
          } else if (e.key === "Home") {
            e.preventDefault();
            onCash(CASH_MIN);
          } else if (e.key === "End") {
            e.preventDefault();
            onCash(CASH_MAX);
          }
        }}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          at(e);
        }}
        onPointerMove={(e) => dragging.current && at(e)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <svg width="132" height="84" viewBox="0 0 150 96" aria-hidden="true">
          {Array.from({ length: 25 }, (_, m) => {
            const [x1, y1] = polar(62, m / 24);
            const [x2, y2] = polar(64.5, m / 24);
            return <line key={`m${m}`} x1={x1} y1={y1} x2={x2} y2={y2} className="st-minor" />;
          })}
          {CASH_DETENTS.map((d) => {
            const df = dialFraction(d);
            const [x1, y1] = polar(66, df);
            const [x2, y2] = polar(72, df);
            return <line key={d} x1={x1} y1={y1} x2={x2} y2={y2} className="st-notch" />;
          })}
          <path d="M15 82 A60 60 0 0 1 135 82" fill="none" className="st-arc" />
          <path d="M15 82 A60 60 0 0 1 135 82" fill="none" className="st-arcfill" pathLength={100} strokeDasharray={`${(f * 100).toFixed(1)} 100`} />
          <line x1={CX} y1={CY} x2={nx} y2={ny} className="st-needle" />
          <circle cx={CX} cy={CY} r="3" className="st-hub" />
        </svg>
      </div>
      <div>
        <span className="mono">Cash I have</span>
        <div className="st-cashbig num">{usd0(cash)}</div>
        <div className="st-steps">
          <button type="button" aria-label="Less cash" onClick={() => onCash(stepCash(cash, -1))}>
            −
          </button>
          <button type="button" aria-label="More cash" onClick={() => onCash(stepCash(cash, 1))}>
            +
          </button>
        </div>
      </div>
    </div>
  );
}
