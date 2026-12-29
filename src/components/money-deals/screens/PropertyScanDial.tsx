"use client";

// The cash detent dial: seven stops from $1,000 to $100,000. Drag it, tap a
// side, use the arrow keys or the − / + buttons. The value is the board's own
// "cash I have", so every screen reads the same number.

import { useMemo, useRef } from "react";
import { usd } from "@/lib/money-deals/math";

export const CASH_DETENTS = [
  1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 100_000,
];

function nearestDetent(cash: number): number {
  let best = 0;
  CASH_DETENTS.forEach((d, i) => {
    if (Math.abs(d - cash) < Math.abs(CASH_DETENTS[best] - cash)) best = i;
  });
  return best;
}

export function PropertyScanDial({
  cash,
  onCash,
  reachText,
}: {
  cash: number;
  onCash: (n: number) => void;
  reachText: React.ReactNode;
}) {
  const di = nearestDetent(cash);
  const dragging = useRef(false);
  const ref = useRef<HTMLDivElement>(null);
  const last = CASH_DETENTS.length - 1;

  const notches = useMemo(() => {
    const out: {
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      major: boolean;
    }[] = [];
    for (let n = 0; n <= last; n++) {
      const a = Math.PI * (1 - n / last);
      out.push({
        x1: 75 + 66 * Math.cos(a),
        y1: 82 - 66 * Math.sin(a),
        x2: 75 + 72 * Math.cos(a),
        y2: 82 - 72 * Math.sin(a),
        major: true,
      });
    }
    for (let m = 0; m <= 24; m++) {
      const a = Math.PI * (1 - m / 24);
      out.push({
        x1: 75 + 62 * Math.cos(a),
        y1: 82 - 62 * Math.sin(a),
        x2: 75 + 64.5 * Math.cos(a),
        y2: 82 - 64.5 * Math.sin(a),
        major: false,
      });
    }
    return out;
  }, [last]);

  const set = (i: number) => {
    const k = Math.max(0, Math.min(last, i));
    if (CASH_DETENTS[k] !== cash) onCash(CASH_DETENTS[k]);
  };
  const fromPointer = (e: React.PointerEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const cx = r.left + 75;
    const cy = r.top + 82;
    const a = Math.max(
      0,
      Math.min(Math.PI, Math.atan2(cy - e.clientY, e.clientX - cx)),
    );
    set(Math.round((1 - a / Math.PI) * last));
  };

  const f = di / last;
  const ang = Math.PI * (1 - f);

  return (
    <div className="psc-dialp glass brk">
      <div
        ref={ref}
        className="psc-dial"
        tabIndex={0}
        role="slider"
        aria-label="Cash I have"
        aria-valuemin={CASH_DETENTS[0]}
        aria-valuemax={CASH_DETENTS[last]}
        aria-valuenow={CASH_DETENTS[di]}
        aria-valuetext={usd(CASH_DETENTS[di])}
        data-component="detent-dial"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            set(di + 1);
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            set(di - 1);
          } else if (e.key === "Home") {
            e.preventDefault();
            set(0);
          } else if (e.key === "End") {
            e.preventDefault();
            set(last);
          }
        }}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          fromPointer(e);
        }}
        onPointerMove={(e) => dragging.current && fromPointer(e)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <svg width="150" height="96" viewBox="0 0 150 96" aria-hidden="true">
          {notches.map((n, i) => (
            <line
              key={i}
              x1={n.x1.toFixed(1)}
              y1={n.y1.toFixed(1)}
              x2={n.x2.toFixed(1)}
              y2={n.y2.toFixed(1)}
              stroke={n.major ? "var(--ink)" : "var(--hair)"}
              strokeWidth={n.major ? 1.2 : 0.8}
            />
          ))}
          <path
            d="M15 82 A60 60 0 0 1 135 82"
            fill="none"
            stroke="var(--hair)"
            strokeWidth="2"
          />
          <path
            d="M15 82 A60 60 0 0 1 135 82"
            fill="none"
            stroke="var(--cyan)"
            strokeWidth="2"
            pathLength={100}
            strokeDasharray={`${(f * 100).toFixed(1)} 100`}
            className="psc-arc"
          />
          <line
            x1="75"
            y1="82"
            x2={(75 + 52 * Math.cos(ang)).toFixed(1)}
            y2={(82 - 52 * Math.sin(ang)).toFixed(1)}
            stroke="var(--ink)"
            strokeWidth="1.2"
          />
          <circle cx="75" cy="82" r="3" fill="var(--ink)" />
        </svg>
        <div className="psc-dialcap">
          <span className="mono">Cash I have</span>
        </div>
      </div>
      <div className="psc-dialside">
        <div className="psc-cashbig num">{usd(CASH_DETENTS[di])}</div>
        <p aria-live="polite">{reachText}</p>
        <div className="psc-steps">
          <button
            type="button"
            aria-label="Less cash"
            onClick={() => set(di - 1)}
            disabled={di === 0}
          >
            −
          </button>
          <button
            type="button"
            aria-label="More cash"
            onClick={() => set(di + 1)}
            disabled={di === last}
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}
