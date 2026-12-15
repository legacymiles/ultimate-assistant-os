"use client";

// Aceternity UI — Multi Step Loader (ui.aceternity.com/components/multi-step-loader).
// Vendored like the other Aceternity pieces in this folder. Two changes, both
// so it tells the truth: the step is CONTROLLED by `value` (real progress)
// instead of advancing on a timer, and `inline` renders it in place rather
// than as a full-screen overlay. A step can be marked failed. Colours come from
// the caller's CSS variables; reduced motion drops the slide.

import { motion, useReducedMotion } from "motion/react";
import { twMerge } from "tailwind-merge";

const CheckIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={twMerge("h-6 w-6", className)} aria-hidden>
    <path d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const CheckFilled = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={twMerge("h-6 w-6", className)} aria-hidden>
    <path
      fillRule="evenodd"
      d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zm13.36-1.814a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z"
      clipRule="evenodd"
    />
  </svg>
);

export interface LoadingState {
  text: string;
  /** A second line under the step: what it is doing right now. */
  detail?: string;
}

const LoaderCore = ({ loadingStates, value = 0, failed }: { loadingStates: LoadingState[]; value?: number; failed?: number }) => {
  const still = useReducedMotion();
  return (
    <div className="msl-core" role="list">
      {loadingStates.map((s, index) => {
        const distance = Math.abs(index - value);
        const opacity = Math.max(1 - distance * 0.2, 0.25);
        const state = failed === index ? "failed" : index < value ? "done" : index === value ? "now" : "next";
        return (
          <motion.div
            key={s.text}
            role="listitem"
            className="msl-step"
            data-state={state}
            initial={still ? false : { opacity: 0, y: -(value * 8) }}
            animate={{ opacity, y: still ? 0 : -(value * 8) }}
            transition={{ duration: 0.5 }}
            aria-current={state === "now" ? "step" : undefined}
          >
            {state === "next" ? <CheckIcon className="msl-icon" /> : <CheckFilled className="msl-icon" />}
            <span>
              {s.text}
              {s.detail && state === "now" && <small>{s.detail}</small>}
            </span>
          </motion.div>
        );
      })}
    </div>
  );
};

export const MultiStepLoader = ({
  loadingStates,
  loading,
  value,
  failed,
  inline = true,
  className,
}: {
  loadingStates: LoadingState[];
  loading?: boolean;
  /** The step being worked on now (0-based). Past it = done. */
  value: number;
  failed?: number;
  inline?: boolean;
  className?: string;
}) => {
  if (!loading) return null;
  return (
    <div className={twMerge(inline ? "msl-inline" : "msl-overlay", className)} data-component="@aceternity/multi-step-loader" aria-live="polite">
      <LoaderCore value={value} loadingStates={loadingStates} failed={failed} />
    </div>
  );
};
