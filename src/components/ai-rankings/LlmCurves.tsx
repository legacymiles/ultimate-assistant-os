"use client";

// ---------------------------------------------------------------------------
// One lit curve per maker. Cost per task across, the chosen score up.
//
// This replaced a single best-value line through the whole field. The owner's
// words were "i dont like how its all on one line", and the chart they
// pointed at (DeepSWE's Pass@1 against spend) draws a curve per model with
// its variants joined, so you can see what the next tier up buys.
//
// Encoding, one channel per job:
//
//   x        what ONE TASK costs, logarithmic. Not price per million — see
//            `families.ts` for why that number misleads
//   y        the chosen metric
//   line     a maker's best-so-far as price rises. NOT their models in price
//            order: that drew spaghetti, because a maker's models are not
//            ordered by how smart they are
//   hollow   a model that cost more than one of its own cheaper siblings and
//            scored no better. Under the line, which is where the eye reads
//            "this was money that bought nothing"
//   colour   five makers, picked by how much of a shape they have to show.
//            Everyone else is one neutral — eighteen colours is a crayon box,
//            not a palette, and the validator fails it
//   emerald  $0 a task, whoever makes it, in its own lane
//   halo     listed on OpenRouter in the last 30 days
//
// Every dot keeps a 22 px hit target and opens the full model sheet, neutral
// or not. Receding is a matter of ink and never of reach.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import { buildPlot } from "@/lib/llm-graph/plot";
import { FRESH_DAYS } from "@/lib/llm-graph/normalize";
import { metricOf } from "@/lib/llm-graph/metrics";
import { DIM_INK, costPerTask, modelLabel, taskMoney, taskTicks } from "@/lib/llm-graph/families";
import { prefersReducedMotion } from "./Leaderboard";
import { FREE_INK, listedOn } from "./format";
import type { MakerCurve, TaskSize } from "@/lib/llm-graph/families";
import type { Dot } from "@/lib/llm-graph/plot";
import type { LlmPoint } from "@/lib/llm-graph/types";

/** How far apart two end-labels must sit before one is nudged down. */
const LABEL_GAP = 22;

export function LlmCurves({
  points,
  curves,
  metric,
  task,
  onPick,
  activeId,
}: {
  /** Everything in scope, scored or not — the plot drops what it cannot place. */
  points: LlmPoint[];
  /** Grouped by maker, already told which five carry an ink. */
  curves: MakerCurve[];
  metric: string;
  task: TaskSize;
  onPick: (p: LlmPoint) => void;
  activeId?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(960);
  const [hover, setHover] = useState<Dot | null>(null);
  const [cursor, setCursor] = useState(-1);
  const [still, setStill] = useState(true);
  const m = metricOf(metric);

  // SMIL ignores prefers-reduced-motion, so the travelling light is gated
  // here. It starts off and is switched on only once the browser has said it
  // is wanted, which also keeps it out of the server render.
  useEffect(() => setStill(prefersReducedMotion()), []);

  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, e.contentRect.width)));
    ro.observe(el);
    setWidth(Math.max(320, el.clientWidth));
    return () => ro.disconnect();
  }, []);

  const narrow = width < 640;
  const height = narrow ? 460 : Math.round(Math.min(580, Math.max(400, width * 0.48)));
  const pad = useMemo(
    () => ({ top: 20, right: narrow ? 14 : 30, bottom: narrow ? 76 : 58, left: narrow ? 44 : 64 }),
    [narrow],
  );

  // The scales come from the same builder the price version used; only what
  // goes across has changed, and that is passed in rather than branched on.
  const plot = useMemo(() => {
    // Only the models that will actually be drawn: an unscored model is not
    // on the ruler, so it must not decide the ruler's unit.
    const costs = points
      .filter((p) => p.metrics[metric] !== undefined)
      .map((p) => costPerTask(p, task));
    // The ruler's unit comes from the ruler, not from each tick on it.
    const tick = taskTicks(costs.length ? Math.max(...costs) : 1);
    return buildPlot(points, {
      metric,
      width,
      height,
      pad,
      xOf: (p) => costPerTask(p, task),
      xTickLabel: tick,
    });
  }, [points, metric, width, height, pad, task]);

  const at = useMemo(() => {
    const byId = new Map<string, Dot>();
    for (const d of plot.dots) byId.set(d.point.id, d);
    return byId;
  }, [plot.dots]);

  /** Cheapest first, which is what the arrow keys should walk. */
  const byX = useMemo(() => [...plot.dots].sort((a, b) => a.cx - b.cx), [plot.dots]);

  const onKey = (e: React.KeyboardEvent) => {
    if (!byX.length) return;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      const next = Math.min(byX.length - 1, cursor + 1);
      setCursor(next);
      setHover(byX[next]!);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, cursor <= 0 ? 0 : cursor - 1);
      setCursor(next);
      setHover(byX[next]!);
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
  const named = curves.filter((c) => c.named);

  /**
   * Where each maker's name goes: at the end of its line, nudged down until
   * it is clear of the ones already placed. Labelling without this put
   * "OpenAI", "Google" and "Anthropic" on top of each other at the top right,
   * which is where every maker's best model naturally lands.
   */
  const endLabels = useMemo(() => {
    const placed: { x: number; y: number }[] = [];
    const out: { curve: MakerCurve; x: number; y: number; anchor: "start" | "end" }[] = [];
    for (const c of named) {
      const last = c.rise[c.rise.length - 1];
      const dot = last && at.get(last.point.id);
      if (!dot) continue;
      const anchor: "start" | "end" = dot.cx > area.x + area.w - 110 ? "end" : "start";
      const ceil = area.y + 13;
      const hits = (v: number) =>
        placed.some((p) => Math.abs(p.y - v) < LABEL_GAP && Math.abs(p.x - dot.cx) < 190);
      // Up first, which is where the eye expects a line's name. Every maker's
      // best model lands in the same top-right corner, so without this they
      // print on top of each other.
      let y = dot.cy - 14;
      let guard = 0;
      while (guard++ < 12 && hits(y) && y - LABEL_GAP >= ceil) y -= LABEL_GAP;
      // Out of headroom: go down instead. Clamping to the ceiling and
      // stopping is what put "Anthropic" through "OpenAI" — the nudge ran and
      // the clamp undid it.
      if (hits(y)) {
        y = dot.cy - 14;
        let down = 0;
        while (down++ < 12 && hits(y)) y += LABEL_GAP;
      }
      y = Math.max(ceil, y);
      placed.push({ x: dot.cx, y });
      out.push({ curve: c, x: anchor === "end" ? dot.cx - 10 : dot.cx + 10, y, anchor });
    }
    return out;
  }, [named, at, area.x, area.w, area.y]);

  const tipLeft = hover ? (hover.cx > width - 250 ? hover.cx - 246 : hover.cx + 16) : 0;
  const tipTop = hover ? Math.max(8, Math.min(height - 170, hover.cy - 76)) : 0;
  const hoverCost = hover ? costPerTask(hover.point, task) : 0;

  const line = (c: MakerCurve) =>
    c.rise
      .map((p) => at.get(p.point.id))
      .filter((d): d is Dot => Boolean(d))
      .map((d) => `${d.cx.toFixed(1)},${d.cy.toFixed(1)}`)
      .join(" ");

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
            ? `${plot.dots.length} models plotted: ${m.label} against what one ${task.noun} costs. ` +
              `One line per maker, tracing the best score they sell at each price; ${named.length} makers are ` +
              `named in colour and the rest are grey. A hollow dot under a line cost more than a cheaper model ` +
              `by the same maker and scored no better. ${free} models are free to use. ` +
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
          {/* A glass panel over a flat fill reads as grey plastic, so the
              field gets a real light source behind it. */}
          <radialGradient id="lc-field" cx="22%" cy="4%" r="95%">
            <stop offset="0%" stopColor="#1a1b3a" stopOpacity="0.5" />
            <stop offset="55%" stopColor="#0a0b0f" stopOpacity="0" />
          </radialGradient>
          <filter id="lc-lift" x="-70%" y="-70%" width="240%" height="240%">
            <feGaussianBlur stdDeviation="5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect x="0" y="0" width={width} height={height} rx="14" fill="url(#lc-field)" />

        {/* ----- the free lane -------------------------------------------- */}
        {plot.freeLane && (
          <g>
            <rect
              x={area.x - 10}
              y={area.y}
              width={(plot.freeLane.breakAt ?? area.x + area.w) - area.x + 14}
              height={area.h}
              rx="10"
              fill={FREE_INK}
              fillOpacity="0.055"
            />
            {plot.freeLane.breakAt !== null && (
              <>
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
            ? "Every model here costs nothing to run"
            : narrow
              ? `Cost per task · ${task.hint}`
              : `What one ${task.noun} costs (USD, log scale) · ${task.hint}`}
        </text>

        {/* ----- the lines ------------------------------------------------- */}
        {curves.map((c) => {
          const pts = line(c);
          if (!pts.includes(" ")) return null; // one point draws no line
          return (
            <g key={`line-${c.vendor}`}>
              {c.named && !still && (
                <polyline
                  points={pts}
                  fill="none"
                  stroke={c.ink}
                  strokeWidth="10"
                  strokeOpacity="0.17"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  filter="url(#lc-lift)"
                />
              )}
              {c.named && still && (
                <polyline
                  points={pts}
                  fill="none"
                  stroke={c.ink}
                  strokeWidth="9"
                  strokeOpacity="0.14"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
              <polyline
                points={pts}
                fill="none"
                stroke={c.ink}
                strokeWidth={c.named ? 2.8 : 1.2}
                strokeOpacity={c.named ? 1 : 0.26}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          );
        })}

        {/* ----- the models ------------------------------------------------ */}
        {curves.map((c) =>
          c.all.map((cp) => {
            const d = at.get(cp.point.id);
            if (!d) return null;
            const onLine = c.rise.includes(cp);
            const fresh = cp.point.ageDays <= FRESH_DAYS;
            const lit = hover?.point.id === cp.point.id || activeId === cp.point.id;
            const ink = cp.free ? FREE_INK : c.ink;
            const base = cp.free ? 7 : c.named ? 5.2 : 3.2;
            return (
              <g
                key={cp.point.id}
                onPointerEnter={() => setHover(d)}
                onPointerLeave={() => setHover((h) => (h?.point.id === cp.point.id ? null : h))}
                onClick={() => onPick(cp.point)}
                className="cursor-pointer"
              >
                {/* 22 px target over every mark, whatever its ink. */}
                <circle cx={d.cx} cy={d.cy} r={11} fill="transparent" />
                {fresh && (
                  <circle
                    cx={d.cx}
                    cy={d.cy}
                    r={base + 3.5}
                    fill="none"
                    stroke={ink}
                    strokeOpacity={lit ? 0.6 : c.named || cp.free ? 0.34 : 0.16}
                    strokeWidth="1.5"
                  />
                )}
                <circle
                  cx={d.cx}
                  cy={d.cy}
                  r={lit ? base + 2 : base}
                  // Hollow is the second channel: a model that cost more than
                  // a cheaper sibling and scored no better.
                  fill={onLine || cp.free ? ink : "#0a0b0f"}
                  fillOpacity={onLine || cp.free ? (c.named ? 1 : 0.34) : 1}
                  stroke={ink}
                  strokeWidth={onLine && !lit ? 1.5 : 2}
                  strokeOpacity={lit ? 1 : c.named || cp.free ? 0.75 : 0.3}
                />
              </g>
            );
          }),
        )}

        {/* ----- the maker names, last so nothing overdraws them ----------- */}
        {endLabels.map(({ curve, x, y, anchor }) => (
          <text
            key={`name-${curve.vendor}`}
            x={x}
            y={y}
            textAnchor={anchor}
            fontSize="16"
            fontWeight="700"
            fill={curve.ink}
          >
            {curve.label}
          </text>
        ))}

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
          className="pointer-events-none absolute z-10 w-[230px] rounded-[12px] border border-white/10 bg-[#0d0f16]/95 p-3 shadow-[0_8px_30px_rgba(0,0,0,0.6)] backdrop-blur-xl"
        >
          <p className="text-[15px] font-semibold leading-tight text-ink">{modelLabel(hover.point)}</p>
          <dl className="mt-2 space-y-1 text-[15px] leading-snug">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">This task</dt>
              <dd
                className="font-semibold tabular-nums"
                style={{ color: hoverCost === 0 ? FREE_INK : "#e9edf5" }}
              >
                {taskMoney(hoverCost)}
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
          {(() => {
            const flags = [
              hover.point.openWeights && "Open weights",
              hover.point.ageDays <= FRESH_DAYS && "New",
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

export { DIM_INK };
