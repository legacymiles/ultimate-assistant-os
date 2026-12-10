"use client";

// ---------------------------------------------------------------------------
// The scatter. Price across, chosen metric up, free in its own lane.
//
// Encoding, one channel per job (and never two jobs on one channel):
//
//   x        blended price, logarithmic — see plot.ts for why
//   y        the chosen metric
//   colour   what it costs you: free or paid. This is the owner's question,
//            so it gets the one channel the eye reads without being asked
//   fill     open weights are hollow, closed are solid — a SECOND channel, so
//            "free" and "open" never have to fight over the same colour, and
//            so the graph still reads with no colour vision at all
//   halo     listed on OpenRouter in the last 30 days
//   line     the best-value frontier: nothing is both cheaper and better
//
// The frontier is the SUBJECT, not an overlay. The models nothing beats are
// drawn as numbered rungs on a lit ladder and everything else recedes to a
// faint dot, because "what should I actually use?" is the question this graph
// was asked for and a field of 81 equal dots does not answer it. The faint
// dots keep their full-size hit target and their hover card, so nothing that
// was reachable before became unreachable.
//
// Colours are #10b981 and #6366f1, which is not a taste call — they were
// picked by running the pair through the dataviz validator against this app's
// own #0a0b0f field: ΔE 27.1 under deuteranopia, 14.6 under tritanopia, both
// clear of the 8 floor, both over 3:1 against the background.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildPlot } from "@/lib/llm-graph/plot";
import { FRESH_DAYS } from "@/lib/llm-graph/normalize";
import { metricOf } from "@/lib/llm-graph/metrics";
import { prefersReducedMotion } from "./Leaderboard";
import type { Dot } from "@/lib/llm-graph/plot";
import type { LlmPoint } from "@/lib/llm-graph/types";

export const FREE_INK = "#10b981";
export const PAID_INK = "#6366f1";

/** $/M, written the way the axis and the tooltip both want it. */
export function money(v: number): string {
  if (v === 0) return "Free";
  if (v < 0.1) return `$${v.toFixed(3)}`;
  if (v < 10) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(0)}`;
}

export function tokens(n: number): string {
  if (!n) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}

export function listedOn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function LlmScatter({
  points,
  metric,
  onPick,
  activeId,
  frontierIds,
}: {
  points: LlmPoint[];
  metric: string;
  onPick: (p: LlmPoint) => void;
  activeId?: string;
  /** Worked out over the whole field, not this filtered slice. */
  frontierIds?: ReadonlySet<string>;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(960);
  const [hover, setHover] = useState<Dot | null>(null);
  const [cursor, setCursor] = useState(-1);
  const [still, setStill] = useState(true);
  const m = metricOf(metric);

  // SMIL ignores prefers-reduced-motion, so the travelling light is gated
  // here instead. It starts off and is only switched on once the browser has
  // said it is wanted — which also keeps it out of the server render.
  useEffect(() => setStill(prefersReducedMotion()), []);

  // The chart is as wide as it is given. A fixed width is the quickest way to
  // ship a graph that is unreadable on a phone and cramped on a monitor.
  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, e.contentRect.width)));
    ro.observe(el);
    setWidth(Math.max(320, el.clientWidth));
    return () => ro.disconnect();
  }, []);

  // Taller on a phone, where the width that would make a square is gone.
  const narrow = width < 640;
  const height = narrow ? 440 : Math.round(Math.min(560, Math.max(380, width * 0.46)));
  // The free lane writes two lines under the axis ($0 / free) and the caption
  // sits under those. On a phone the default 52 px of gutter put all three in
  // the same 20 px and they overprinted each other.
  const pad = useMemo(
    () => ({ top: 18, right: narrow ? 14 : 22, bottom: narrow ? 72 : 56, left: narrow ? 44 : 64 }),
    [narrow],
  );
  const plot = useMemo(
    () => buildPlot(points, { metric, width, height, pad, frontierIds }),
    [points, metric, width, height, pad, frontierIds],
  );

  // Left to right, which is what the arrow keys should walk.
  const byX = useMemo(() => [...plot.dots].sort((a, b) => a.cx - b.cx), [plot.dots]);

  // The ladder: the frontier dots in price order, which is also rung order.
  const rungs = useMemo(() => byX.filter((d) => d.best), [byX]);

  // Which rungs get their name written on the chart. Every rung labelled is
  // the state the mockup was rejected in — eight of them overprinted into
  // mush at this width. So: the ends always, and a middle one only where
  // there is room for it. The rail beside the chart names all of them, so
  // nothing is lost by leaving a rung unlabelled here.
  const labelled = useMemo(() => {
    const gap = narrow ? Infinity : 210;
    const keep = new Set<string>();
    if (!rungs.length) return keep;
    keep.add(rungs[0].point.id);
    keep.add(rungs[rungs.length - 1].point.id);
    let lastX = rungs[0].cx;
    for (let i = 1; i < rungs.length - 1; i += 1) {
      const d = rungs[i];
      if (d.cx - lastX >= gap && rungs[rungs.length - 1].cx - d.cx >= gap) {
        keep.add(d.point.id);
        lastX = d.cx;
      }
    }
    return keep;
  }, [rungs, narrow]);

  const move = useCallback(
    (delta: number) => {
      if (!byX.length) return;
      const next = cursor < 0 ? 0 : (cursor + delta + byX.length) % byX.length;
      setCursor(next);
      setHover(byX[next]);
    },
    [byX, cursor],
  );

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      move(1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      move(-1);
    } else if ((e.key === "Enter" || e.key === " ") && hover) {
      e.preventDefault();
      onPick(hover.point);
    } else if (e.key === "Escape") {
      setHover(null);
      setCursor(-1);
    }
  };

  const { area } = plot;
  const free = plot.dots.filter((d) => d.point.tier === "free").length;
  const allFree = plot.freeLane !== null && plot.freeLane.breakAt === null;

  // The tooltip is placed in CSS pixels over the SVG and flipped near the
  // right edge so it is never clipped by the panel.
  const tipLeft = hover ? (hover.cx > width - 240 ? hover.cx - 236 : hover.cx + 16) : 0;
  const tipTop = hover ? Math.max(8, Math.min(height - 150, hover.cy - 70)) : 0;

  return (
    <div ref={wrap} className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        tabIndex={0}
        role="img"
        aria-label={
          plot.dots.length
            ? `${plot.dots.length} models plotted: ${m.label} against price per million tokens. ` +
              `${rungs.length} of them, drawn as numbered rungs, are beaten by nothing on both price and ` +
              `score; the rest are drawn faint behind them. ${free} are free to use. ` +
              `Use the arrow keys to step through them, Enter to open one, or switch to the table below.`
            : "No models to plot for this metric."
        }
        onKeyDown={onKey}
        onBlur={() => {
          setHover(null);
          setCursor(-1);
        }}
        className="block touch-pan-y rounded-[14px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <defs>
          {/* The light behind the glass. A glass panel over a flat fill reads
              as grey plastic, so the field gets a real light source. */}
          <radialGradient id="lg-field" cx="22%" cy="4%" r="95%">
            <stop offset="0%" stopColor="#1a1b3a" stopOpacity="0.5" />
            <stop offset="55%" stopColor="#0a0b0f" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="lg-front" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={FREE_INK} stopOpacity="0.85" />
            <stop offset="100%" stopColor={PAID_INK} stopOpacity="0.85" />
          </linearGradient>
          {/* The light that runs up the ladder. */}
          <linearGradient id="lg-beam" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={FREE_INK} stopOpacity="0" />
            <stop offset="50%" stopColor="#d1fae5" />
            <stop offset="100%" stopColor={FREE_INK} stopOpacity="0" />
          </linearGradient>
          <filter id="lg-lift" x="-70%" y="-70%" width="240%" height="240%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect x="0" y="0" width={width} height={height} rx="14" fill="url(#lg-field)" />

        {/* ----- the free lane -------------------------------------------- */}
        {plot.freeLane && (
          <g>
            <rect
              x={area.x - 10}
              y={area.y}
              // With no price axis beside it the lane IS the plot, so it runs
              // the full width. Deriving this from `breakAt` without the
              // guard gave a negative width and the tint silently vanished.
              width={(plot.freeLane.breakAt ?? area.x + area.w) - area.x + 14}
              height={area.h}
              rx="10"
              fill={FREE_INK}
              fillOpacity="0.055"
            />
            {/* The break is drawn, not hidden: free and almost-free are the
                distinction this whole lane exists to keep visible. It is
                absent when everything on the graph is free — there is then no
                price axis on the other side of it. */}
            {plot.freeLane.breakAt !== null && (
              <line
                x1={plot.freeLane.breakAt}
                y1={area.y}
                x2={plot.freeLane.breakAt}
                y2={area.y + area.h}
                stroke={FREE_INK}
                strokeOpacity="0.4"
                strokeWidth="1.5"
                strokeDasharray="3 5"
              />
            )}
            {plot.freeLane.breakAt !== null && (
              <>
                <text
                  x={plot.freeLane.x}
                  y={area.y + area.h + 22}
                  textAnchor="middle"
                  fontSize="15"
                  fontWeight="600"
                  fill={FREE_INK}
                >
                  $0
                </text>
                <text
                  x={plot.freeLane.x}
                  y={area.y + area.h + 40}
                  textAnchor="middle"
                  fontSize="15"
                  fill={FREE_INK}
                  fillOpacity="0.75"
                >
                  free
                </text>
              </>
            )}
          </g>
        )}

        {/* ----- grid and axes -------------------------------------------- */}
        {plot.yTicks.map((t) => (
          <g key={`y${t.at}`}>
            <line
              x1={area.x - 10}
              y1={t.at}
              x2={area.x + area.w}
              y2={t.at}
              stroke="#ffffff"
              strokeOpacity="0.06"
              strokeWidth="1"
            />
            <text x={area.x - 16} y={t.at + 5} textAnchor="end" fontSize="15" fill="#9aa3b5">
              {t.label}
            </text>
          </g>
        ))}
        {plot.xTicks.map((t) => (
          <text key={`x${t.at}`} x={t.at} y={area.y + area.h + 24} textAnchor="middle" fontSize="15" fill="#9aa3b5">
            {t.label}
          </text>
        ))}
        <text x={area.x + area.w / 2} y={height - 10} textAnchor="middle" fontSize="15" fill="#6b7385">
          {allFree
            ? narrow
              ? "Every model here is free"
              : "Every model here is free — $0 in and $0 out"
            : narrow
              ? "Price per million tokens"
              : "Price per million tokens — 3:1 input to output"}
        </text>

        {/* ----- the field, receded ---------------------------------------- */}
        {plot.dots
          .filter((d) => !d.best)
          .map((d) => {
            const ink = d.point.tier === "free" ? FREE_INK : PAID_INK;
            const fresh = d.point.ageDays <= FRESH_DAYS;
            const lit = hover?.point.id === d.point.id || activeId === d.point.id;
            return (
              <g
                key={d.point.id}
                onPointerEnter={() => setHover(d)}
                onPointerLeave={() => setHover((h) => (h?.point.id === d.point.id ? null : h))}
                onClick={() => onPick(d.point)}
                className="cursor-pointer"
              >
                {/* Still a 22 px target over the mark. Receding is a matter of
                    ink, never of how hard the thing is to hit. */}
                <circle cx={d.cx} cy={d.cy} r={11} fill="transparent" />
                {/* The 30-day ring stays, faintly. The Feature Rail promises
                    "anything listed in 30 days" is visible on this chart, and
                    dropping the ring from the field would have quietly broken
                    that for all but the eleven rungs. */}
                {fresh && (
                  <circle
                    cx={d.cx}
                    cy={d.cy}
                    r={7.5}
                    fill="none"
                    stroke={ink}
                    strokeOpacity={lit ? 0.5 : 0.17}
                    strokeWidth="1.5"
                  />
                )}
                <circle
                  cx={d.cx}
                  cy={d.cy}
                  r={lit ? d.r : 4}
                  fill={d.point.openWeights ? "#0a0b0f" : ink}
                  fillOpacity={lit ? 1 : 0.26}
                  stroke={ink}
                  strokeWidth={d.point.openWeights ? 2 : lit ? 2 : 0}
                  strokeOpacity={lit ? 1 : 0.3}
                />
              </g>
            );
          })}

        {/* ----- the ladder ------------------------------------------------ */}
        {plot.frontier && (
          <>
            <polyline
              points={plot.frontier}
              fill="none"
              stroke="url(#lg-front)"
              strokeWidth="3"
              strokeOpacity="0.55"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {!still && (
              <polyline
                points={plot.frontier}
                fill="none"
                stroke="url(#lg-beam)"
                strokeWidth="4"
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray="130 3000"
                filter="url(#lg-lift)"
              >
                <animate
                  attributeName="stroke-dashoffset"
                  from="200"
                  to="-3000"
                  dur="6s"
                  repeatCount="indefinite"
                />
              </polyline>
            )}
          </>
        )}

        {rungs.map((d, i) => {
          const ink = d.point.tier === "free" ? FREE_INK : PAID_INK;
          const fresh = d.point.ageDays <= FRESH_DAYS;
          const lit = hover?.point.id === d.point.id || activeId === d.point.id;
          const last = i === rungs.length - 1;
          const above = last;
          const lx = Math.max(area.x + 4, Math.min(area.x + area.w - 4, d.cx + (above ? -14 : 14)));
          return (
            <g
              key={d.point.id}
              onPointerEnter={() => setHover(d)}
              onPointerLeave={() => setHover((h) => (h?.point.id === d.point.id ? null : h))}
              onClick={() => onPick(d.point)}
              className="cursor-pointer"
            >
              {/* The drop line is what makes a rung readable against the price
                  axis without a second label. */}
              <line
                x1={d.cx}
                y1={d.cy}
                x2={d.cx}
                y2={area.y + area.h}
                stroke={FREE_INK}
                strokeOpacity="0.16"
              />
              <circle cx={d.cx} cy={d.cy} r={11} fill="transparent" />
              {fresh && (
                <circle cx={d.cx} cy={d.cy} r={15} fill="none" stroke={ink} strokeOpacity="0.3" strokeWidth="1.5" />
              )}
              <circle cx={d.cx} cy={d.cy} r={lit ? 13 : 11} fill={FREE_INK} fillOpacity={lit ? 0.2 : 0.11} />
              <circle
                cx={d.cx}
                cy={d.cy}
                r={lit ? 9.5 : 8.5}
                fill={d.point.tier === "free" ? FREE_INK : "#0a0b0f"}
                stroke={FREE_INK}
                strokeWidth="2.5"
              />
              <text
                x={d.cx}
                y={d.cy + 4.5}
                textAnchor="middle"
                fontSize="12"
                fontWeight="700"
                fill={d.point.tier === "free" ? "#05221a" : FREE_INK}
                className="pointer-events-none select-none"
              >
                {i + 1}
              </text>
              {labelled.has(d.point.id) && (
                <g className="pointer-events-none">
                  <text
                    x={lx}
                    y={d.cy + (above ? -20 : 30)}
                    textAnchor={above ? "end" : "start"}
                    fontSize="15"
                    fontWeight="600"
                    fill="#ffffff"
                  >
                    {/* On a phone there is no room for "Vendor: Model" — the
                        maker's name alone pushed the label off the right
                        edge — so the chart drops the prefix and the rail
                        below it keeps the full name. */}
                    {narrow ? (d.point.name.split(": ").pop() ?? d.point.name) : d.point.name}
                  </text>
                  <text
                    x={lx}
                    y={d.cy + (above ? -2 : 48)}
                    textAnchor={above ? "end" : "start"}
                    fontSize="15"
                    fill={FREE_INK}
                  >
                    {d.point.tier === "free" ? "free" : money(d.point.blended)} · {d.point.metrics[metric]}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {plot.dots.length === 0 && (
          <text x={width / 2} y={height / 2} textAnchor="middle" fontSize="15" fill="#6b7385">
            Nothing to plot — nothing here has a score for {m.short.toLowerCase()} yet
          </text>
        )}
      </svg>

      {/* ----- tooltip ---------------------------------------------------- */}
      {hover && (
        <div
          role="status"
          style={{ left: tipLeft, top: tipTop }}
          className="pointer-events-none absolute z-10 w-[220px] rounded-[12px] border border-white/10 bg-[#0d0f16]/95 p-3 shadow-[0_8px_30px_rgba(0,0,0,0.6)] backdrop-blur-xl"
        >
          <p className="text-[15px] font-semibold leading-tight text-ink">{hover.point.name}</p>
          <dl className="mt-2 space-y-1 text-[15px] leading-snug">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">{hover.point.tier === "free" ? "Cost" : "Blended"}</dt>
              <dd
                className="font-semibold tabular-nums"
                style={{ color: hover.point.tier === "free" ? FREE_INK : PAID_INK }}
              >
                {money(hover.point.blended)}
                {hover.point.tier === "paid" && <span className="text-ink-muted"> /M</span>}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">{m.short}</dt>
              <dd className="font-semibold tabular-nums text-ink">{hover.point.metrics[metric]}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Listed</dt>
              <dd className="tabular-nums text-ink">{listedOn(hover.point.listedAt)}</dd>
            </div>
          </dl>
          {/* Joined, not prefixed: hard-coding "· " on each flag printed a
              leading separator whenever the first one was absent. */}
          {(() => {
            const flags = [
              hover.point.openWeights && "Open weights",
              hover.point.ageDays <= FRESH_DAYS && "New",
              hover.best && "Best value",
            ].filter(Boolean) as string[];
            return flags.length ? (
              <p className="mt-2 text-[15px] text-ink-muted">{flags.join(" · ")}</p>
            ) : null;
          })()}
          <p className="mt-1.5 text-[15px] text-ink-faint">Click for everything</p>
        </div>
      )}
    </div>
  );
}
