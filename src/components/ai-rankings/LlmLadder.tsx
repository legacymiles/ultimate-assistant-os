"use client";

// ---------------------------------------------------------------------------
// The ladder — the same best-value frontier the chart draws, read as rows.
//
// The chart answers "where is everything?". This answers "what should I
// actually use?", which is the question the owner asked the graph for in the
// first place. Each rung buys more of the chosen metric than every cheaper
// model on the list, so walking down it is walking up in capability and price
// with nothing wasted in between.
//
// It lists the frontier of the WHOLE field, not of the filtered slice. Which
// models nothing beats is a fact about the market, not about the filters you
// happen to have on; narrowing to "Free only" must not crown four free models
// that have beaten nothing but each other. A rung the current filters hide is
// dimmed and says so rather than disappearing, so the list never silently
// changes length under you.
// ---------------------------------------------------------------------------

import { useRef } from "react";
import { AnimatedBeam } from "@/components/ui/animated-beam";
import { FREE_INK, PAID_INK, money } from "./LlmScatter";
import { metricOf } from "@/lib/llm-graph/metrics";
import type { LlmPoint } from "@/lib/llm-graph/types";

export function LlmLadder({
  rungs,
  metric,
  onPick,
  activeId,
  shownIds,
}: {
  /** The frontier, cheapest first. */
  rungs: LlmPoint[];
  metric: string;
  onPick: (p: LlmPoint) => void;
  activeId?: string;
  /** Ids currently on the chart; anything else is dimmed, never dropped. */
  shownIds: ReadonlySet<string>;
}) {
  const list = useRef<HTMLOListElement>(null);
  // The beam joins the FIRST and LAST number, not the first and last row.
  // Reffing the rows put its spine down the middle of the model names,
  // because AnimatedBeam takes the centre of whatever box it is given.
  const first = useRef<HTMLSpanElement>(null);
  const last = useRef<HTMLSpanElement>(null);
  const m = metricOf(metric);

  if (!rungs.length) return null;

  return (
    <aside
      className="rounded-[18px] border border-white/10 bg-white/[0.035] p-4"
      aria-label={`The ${rungs.length} models nothing beats on both price and ${m.short.toLowerCase()}`}
    >
      <h3 className="text-[15px] font-semibold uppercase tracking-[0.1em] text-ink-muted">The ladder</h3>
      <p className="mt-1 text-[15px] leading-snug text-ink-muted">
        Each step buys more {m.short.toLowerCase()} than every cheaper model on the list.
      </p>

      {/* The beam is the real @magicui/animated-beam, doing the job it was
          written for: joining two elements. It runs from the first rung's
          number to the last, straight down through the others, so the rail
          reads as one chain rather than ten unrelated rows. It cannot draw
          the chart's eleven-point path — it measures two DOM boxes — which is
          why the line on the chart itself is the chart's own stroke. */}
      <div className="relative mt-3" data-component="@magicui/animated-beam">
        <ol ref={list} className="relative">
          {rungs.map((p, i) => {
            const ink = p.tier === "free" ? FREE_INK : PAID_INK;
            const hidden = !shownIds.has(p.id);
            const lit = activeId === p.id;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onPick(p)}
                  aria-current={lit ? "true" : undefined}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-[12px] border px-2.5 py-1.5 text-left transition ${
                    lit
                      ? "border-brand/50 bg-brand/15"
                      : "border-transparent hover:border-white/10 hover:bg-white/[0.05]"
                  } ${hidden ? "opacity-45" : ""}`}
                >
                  <span
                    ref={i === 0 ? first : i === rungs.length - 1 ? last : undefined}
                    className="relative z-10 flex h-7 w-7 flex-none items-center justify-center rounded-full border-2 text-[15px] font-semibold tabular-nums"
                    style={{ borderColor: ink, color: ink, background: "#0a0b0f" }}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 text-[15px] leading-tight text-ink">
                    {p.name}
                    {hidden && <span className="block text-[15px] text-ink-faint">hidden by your filters</span>}
                  </span>
                  <span className="flex-none text-right text-[15px] tabular-nums" style={{ color: ink }}>
                    {p.tier === "free" ? "free" : money(p.blended)} · {p.metrics[metric]}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {rungs.length > 1 && (
          <AnimatedBeam
            containerRef={list}
            fromRef={first}
            toRef={last}
            curvature={0}
            duration={6}
            pathColor={FREE_INK}
            pathWidth={2}
            pathOpacity={0.18}
            gradientStartColor={FREE_INK}
            gradientStopColor="#a7f3d0"
            className="pointer-events-none"
          />
        )}
      </div>
    </aside>
  );
}
