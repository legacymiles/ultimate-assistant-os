"use client";

// The mission clock: 35 days as a ring seen from above. The window's first day
// sits at twelve o'clock, clockwise is later, one lane per kind of sale. Each
// date is a bracketed target on its lane; the chosen one turns amber and the
// centre counts down to it.

import { useEffect, useRef, useState } from "react";
import type { SaleDate } from "@/lib/money-deals/board";
import { addDays, CALENDAR_LANES, daysBetween, fmtDay, laneOf, ORBIT_DAYS, orbitAngle, orbitIndex, weekdayOf, type CalendarLane } from "@/lib/money-deals/calendar";

const R: Record<CalendarLane, number> = { sheriff: 330, tax: 272, land: 214, other: 156 };
const pt = (r: number, a: number): [number, number] => [400 + r * Math.cos(a), 400 + r * Math.sin(a)];

function wedge(i: number): string {
  const a0 = orbitAngle(-0.5);
  const a1 = orbitAngle(i);
  const r = 350;
  const [x0, y0] = pt(r, a0);
  const [x1, y1] = pt(r, a1);
  return `M400 400 L${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
}

function useCountUp(to: number): number {
  const [n, setN] = useState(to);
  const from = useRef(to);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setN(to);
      from.current = to;
      return;
    }
    const start = from.current;
    let raf = 0;
    let t0: number | null = null;
    const f = (t: number) => {
      if (t0 == null) t0 = t;
      const p = Math.min(1, (t - t0) / 650);
      setN(Math.round(start + (to - start) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(f);
      else from.current = to;
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return n;
}

export function CalendarOrbit({
  start,
  today,
  dates,
  lanesOn,
  selected,
  onPick,
  empty,
}: {
  start: string;
  today: string;
  dates: SaleDate[];
  lanesOn: Record<CalendarLane, boolean>;
  selected: SaleDate | null;
  onPick: (d: SaleDate) => void;
  empty: React.ReactNode;
}) {
  const [tip, setTip] = useState<{ d: SaleDate; x: number; y: number } | null>(null);
  const year = Number(today.slice(0, 4));

  // Dates on this window, stacked inward when two share a day and a lane.
  const placed: { d: SaleDate; i: number; r: number }[] = [];
  const stack = new Map<string, number>();
  for (const d of dates) {
    const i = orbitIndex(start, d.date);
    if (i == null) continue;
    const lane = laneOf(d.kind);
    const k = `${i}|${lane}`;
    const n = stack.get(k) ?? 0;
    stack.set(k, n + 1);
    placed.push({ d, i, r: R[lane] - n * 20 });
  }

  const selIdx = selected ? orbitIndex(start, selected.date) : null;
  const selPos = selected && selIdx != null ? placed.find((p) => p.d.id === selected.id) : undefined;
  const left = selected ? Math.max(0, daysBetween(today, selected.date)) : 0;
  const shown = useCountUp(left);

  const ticks = Array.from({ length: ORBIT_DAYS }, (_, i) => {
    const day = addDays(start, i);
    const a = orbitAngle(i);
    const mon = weekdayOf(day) === 1;
    const first = day.endsWith("-01");
    const [x0, y0] = pt(350, a);
    const [x1, y1] = pt(first ? 376 : mon ? 368 : 358, a);
    const [tx, ty] = pt(394, a);
    const label = first ? fmtDay(day, year).split(" ").slice(2, 3)[0]?.toUpperCase() + " 1" : String(Number(day.slice(8)));
    return { i, day, mon, first, x0, y0, x1, y1, tx, ty, label };
  });

  return (
    <div className="cal-stagewrap">
      <div className="cal-stage" data-standout="orbit">
        <svg viewBox="0 0 800 800" aria-hidden="true">
          {selIdx != null && <path className="cal-wedge" d={wedge(selIdx)} />}
          {CALENDAR_LANES.map((l) => (
            <g key={l.id}>
              <circle className={`cal-lane${lanesOn[l.id] ? "" : " off"}`} cx="400" cy="400" r={R[l.id]} />
              <text className="cal-lname" x="392" y={400 - R[l.id] - 6} textAnchor="end">
                {l.short.toUpperCase()}
              </text>
            </g>
          ))}
          <circle cx="400" cy="400" r="350" className="cal-rim" />
          <circle cx="400" cy="400" r="104" className="cal-hubc" />
          {ticks.map((t) => (
            <g key={t.i}>
              <line className={`cal-dtick${t.first ? " mo" : t.mon ? " mon" : ""}`} x1={t.x0} y1={t.y0} x2={t.x1} y2={t.y1} />
              <text className={`cal-dnum${t.first ? " mo" : ""}${t.mon || t.first || t.i === 0 ? "" : " minor"}`} x={t.tx} y={t.ty + 4} textAnchor="middle">
                {t.label}
              </text>
            </g>
          ))}
          {selPos && <line className="cal-selline" x1="400" y1="400" x2={pt(selPos.r, orbitAngle(selPos.i))[0]} y2={pt(selPos.r, orbitAngle(selPos.i))[1]} />}
          <line className="cal-hand" x1="400" y1="400" x2="400" y2="18" />
          <circle cx="400" cy="18" r="4" className="cal-handdot" />
          <text className="cal-lname cal-today" x="410" y="14">
            {start === today ? `TODAY · ${fmtDay(today, year).toUpperCase()}` : fmtDay(start, year).toUpperCase()}
          </text>
        </svg>
        <div className="cal-sweep" aria-hidden="true" key={start} />
        {placed.map(({ d, i, r }) => {
          const lane = laneOf(d.kind);
          if (!lanesOn[lane]) return null;
          const [x, y] = pt(r, orbitAngle(i));
          const on = selected?.id === d.id;
          return (
            <button
              key={d.id}
              type="button"
              className={`cal-ev${d.origin === "owner" ? " own" : ""}`}
              style={{ left: `${x / 8}%`, top: `${y / 8}%`, animationDelay: `${250 + (2400 * i) / ORBIT_DAYS}ms` }}
              aria-pressed={on}
              aria-label={`${CALENDAR_LANES.find((l) => l.id === lane)?.badge}, ${d.title}, ${fmtDay(d.date, year)}`}
              onClick={() => onPick(d)}
              onMouseEnter={() => setTip({ d, x: x / 8, y: y / 8 })}
              onMouseLeave={() => setTip(null)}
              onFocus={() => setTip({ d, x: x / 8, y: y / 8 })}
              onBlur={() => setTip(null)}
            >
              <span className="b">
                <i />
                <i />
                <i />
                <i />
              </span>
              <span className="d" />
            </button>
          );
        })}
        <div className="cal-core" aria-live="polite">
          {selected ? (
            <>
              <span className="mono">{CALENDAR_LANES.find((l) => l.id === laneOf(selected.kind))?.badge} in</span>
              <div className="n num">
                {shown}
                <small>{left === 1 ? "day" : "days"}</small>
              </div>
              <div className="t">{selected.title}</div>
              <div className="w">{fmtDay(selected.date, year)}</div>
            </>
          ) : (
            empty
          )}
        </div>
        {tip && (
          <div className="cal-tip" style={{ left: `${tip.x}%`, top: `${tip.y}%` }}>
            <span className="mono">{fmtDay(tip.d.date, year)}</span>
            {tip.d.title.length > 60 ? `${tip.d.title.slice(0, 58)}…` : tip.d.title}
          </div>
        )}
      </div>
      <div className="cal-compass" aria-hidden="true">
        <span>Clockwise = later</span>
        <span>Long tick = Monday</span>
      </div>
    </div>
  );
}
