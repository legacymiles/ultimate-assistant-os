"use client";

// The four figures worth seeing before anything else — drawn as ONE wall, not
// four boxes. The owner picked this ("Signal Floor") from three coded mockups
// on 2026-12-17: the figures are the page's first and loudest thing, and the
// line behind them is the real equity curve of the account with the most in
// it, so the biggest element on screen is also the truest one.
//
// Numbers roll to their new value when a test lands (@magicui/number-ticker),
// so the bench reads as alive without anyone watching a log.

import { useId } from "react";

import { NumberTicker } from "@/components/ui/number-ticker";

export interface Stat {
  key: string;
  label: string;
  value: number | null;
  /** Drawn after the number: "×", "%", "h". */
  suffix?: string;
  prefix?: string;
  decimals?: number;
  detail: string;
  tone?: "good" | "warn" | "bad";
  /** Shown instead of the number when there is nothing measured. */
  empty?: string;
}

/** Which gradient a figure is filled with. Position, then tone on top of it. */
const TINT = ["ea-tint-cyan", "ea-tint-cyan", "ea-tint-violet", "ea-tint-mag"] as const;
const TONE_TINT = {
  good: "ea-tint-lime",
  warn: "ea-tint-cyan",
  bad: "ea-tint-mag",
} as const;

/**
 * The equity curve behind the wall. Real readings only: with fewer than two it
 * draws nothing rather than inventing a shape, because a decorative line on a
 * money screen is a lie the owner would act on.
 */
function Sparkline({ points }: { points: number[] }) {
  const id = useId();
  if (points.length < 2) return null;
  const lo = Math.min(...points);
  const hi = Math.max(...points);
  const span = hi - lo || 1;
  const step = 1240 / (points.length - 1);
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)} ${(108 - ((p - lo) / span) * 96).toFixed(1)}`)
    .join(" ");
  return (
    <svg
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[120px] w-full opacity-50"
      viewBox="0 0 1240 120"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`spark-${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#8B6BFF" stopOpacity="0" />
          <stop offset="0.5" stopColor="#39E3FF" stopOpacity="0.75" />
          <stop offset="1" stopColor="#FF5CA8" stopOpacity="0.3" />
        </linearGradient>
      </defs>
      <path d={d} fill="none" stroke={`url(#spark-${id})`} strokeWidth="2.5" />
    </svg>
  );
}

export function Stats({ stats, spark = [] }: { stats: Stat[]; spark?: number[] }) {
  return (
    <div className="shrink-0 px-4 pb-4">
      <div className="ea-glass relative overflow-hidden rounded-[22px]" data-standout>
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: "linear-gradient(90deg,rgba(139,107,255,.16),transparent 38%,rgba(57,227,255,.12))" }}
        />
        <Sparkline points={spark} />
        <div className="relative grid grid-cols-2 lg:grid-cols-[1.25fr_1fr_1fr_1fr]">
          {stats.map((s, i) => (
            <div
              key={s.key}
              className="border-b border-[var(--ea-line-2)] px-4 py-4 odd:border-r sm:px-6 sm:py-6 lg:border-b-0 lg:border-r lg:last:border-r-0 [&:nth-last-child(-n+2)]:border-b-0"
            >
              <h4 className="mb-4 font-mono text-[15px] font-semibold uppercase tracking-[0.16em] text-[var(--ea-faint)]">
                {s.label}
              </h4>
              {s.value === null ? (
                <div className="ea-figure-sm">{s.empty ?? "—"}</div>
              ) : (
                <div className={`ea-figure ${s.tone ? TONE_TINT[s.tone] : TINT[i] ?? "ea-tint-cyan"}`}>
                  {s.prefix}
                  <NumberTicker value={s.value} decimalPlaces={s.decimals ?? 0} className="text-inherit" />
                  {s.suffix}
                </div>
              )}
              <p className="mt-3.5 max-w-[30ch] text-[15px] leading-[1.45] text-[var(--ea-mute)]">{s.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
