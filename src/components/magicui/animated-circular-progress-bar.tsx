"use client";

// Magic UI's Animated Circular Progress Bar
// (https://magicui.design/r/animated-circular-progress-bar.json, MIT), ported
// from its registry source. Changes from the original:
//
//   * className joined with tailwind-merge directly - the hub has no `cn`.
//   * The number in the middle is a `label` the caller supplies, not a bare
//     percentage. A money meter that reads "41" means nothing; "$0.41" does,
//     and the ring is what carries the proportion.
//   * The percent is clamped to 0-100, because a session that passes its own
//     limit must not draw a ring longer than the circle.
//   * `useReducedMotion` drops the sweep so the ring arrives at its value.
//   * `dataComponent`, so the design check can see a real registry component.

import { useReducedMotion } from "motion/react";
import { twMerge } from "tailwind-merge";

interface AnimatedCircularProgressBarProps {
  max?: number;
  min?: number;
  value?: number;
  gaugePrimaryColor: string;
  gaugeSecondaryColor: string;
  className?: string;
  /** What to print in the middle. Falls back to the percentage. */
  label?: string;
  /** Read out for people who cannot see the ring. */
  title?: string;
  dataComponent?: string;
}

export function AnimatedCircularProgressBar({
  max = 100,
  min = 0,
  value = 0,
  gaugePrimaryColor,
  gaugeSecondaryColor,
  className,
  label,
  title,
  dataComponent,
}: AnimatedCircularProgressBarProps) {
  const still = useReducedMotion();
  const circumference = 2 * Math.PI * 45;
  const percentPx = circumference / 100;
  const span = max - min || 1;
  const currentPercent = Math.max(0, Math.min(100, Math.round(((value - min) / span) * 100)));
  const move = still ? "none" : "all var(--transition-length) ease var(--delay)";

  return (
    <div
      className={twMerge("relative size-40 text-2xl font-semibold", className)}
      data-component={dataComponent}
      role="img"
      aria-label={title ?? `${currentPercent}%`}
      style={
        {
          "--circle-size": "100px",
          "--circumference": circumference,
          "--percent-to-px": `${percentPx}px`,
          "--gap-percent": "5",
          "--offset-factor": "0",
          "--transition-length": "1s",
          "--transition-step": "200ms",
          "--delay": "0s",
          "--percent-to-deg": "3.6deg",
          transform: "translateZ(0)",
        } as React.CSSProperties
      }
    >
      <svg fill="none" className="size-full" strokeWidth="2" viewBox="0 0 100 100" aria-hidden>
        {currentPercent <= 90 && currentPercent >= 0 && (
          <circle
            cx="50"
            cy="50"
            r="45"
            strokeWidth="10"
            strokeDashoffset="0"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="opacity-100"
            style={
              {
                stroke: gaugeSecondaryColor,
                "--stroke-percent": 90 - currentPercent,
                "--offset-factor-secondary": "calc(1 - var(--offset-factor))",
                strokeDasharray: "calc(var(--stroke-percent) * var(--percent-to-px)) var(--circumference)",
                transform:
                  "rotate(calc(1turn - 90deg - (var(--gap-percent) * var(--percent-to-deg) * var(--offset-factor-secondary)))) scaleY(-1)",
                transition: move,
                transformOrigin: "calc(var(--circle-size) / 2) calc(var(--circle-size) / 2)",
              } as React.CSSProperties
            }
          />
        )}
        <circle
          cx="50"
          cy="50"
          r="45"
          strokeWidth="10"
          strokeDashoffset="0"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="opacity-100"
          style={
            {
              stroke: gaugePrimaryColor,
              "--stroke-percent": currentPercent,
              strokeDasharray: "calc(var(--stroke-percent) * var(--percent-to-px)) var(--circumference)",
              transition: still ? "none" : "var(--transition-length) ease var(--delay),stroke var(--transition-length) ease var(--delay)",
              transitionProperty: still ? "none" : "stroke-dasharray,transform",
              transform: "rotate(calc(-90deg + var(--gap-percent) * var(--offset-factor) * var(--percent-to-deg)))",
              transformOrigin: "calc(var(--circle-size) / 2) calc(var(--circle-size) / 2)",
            } as React.CSSProperties
          }
        />
      </svg>
      <span
        data-current-value={currentPercent}
        className="absolute inset-0 m-auto size-fit"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {label ?? `${currentPercent}`}
      </span>
    </div>
  );
}
