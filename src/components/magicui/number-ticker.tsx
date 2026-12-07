"use client";

// Magic UI's Number Ticker (https://magicui.design/r/number-ticker.json, MIT),
// ported from its registry source. Changes, the same three border-beam.tsx
// needed: className joined with tailwind-merge directly (the hub has no `cn`),
// no hard-coded black/white text so it inherits the hub's ink, and a reduced
// motion setting that snaps to the figure instead of springing to it.
//
// It re-runs whenever `value` changes, not only on first sight, which is what
// makes it usable for a number that keeps moving - the free minutes draining
// while you talk, in Realtime Agent.

import { useEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { useInView, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { twMerge } from "tailwind-merge";

interface NumberTickerProps extends ComponentPropsWithoutRef<"span"> {
  value: number;
  startValue?: number;
  direction?: "up" | "down";
  delay?: number;
  decimalPlaces?: number;
}

export function NumberTicker({
  value,
  startValue = 0,
  direction = "up",
  delay = 0,
  className,
  decimalPlaces = 0,
  ...props
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const still = useReducedMotion();
  const motionValue = useMotionValue(direction === "down" ? value : startValue);
  const springValue = useSpring(motionValue, { damping: 60, stiffness: 100 });
  const isInView = useInView(ref, { once: true, margin: "0px" });

  useEffect(() => {
    if (!isInView) return;
    const target = direction === "down" ? startValue : value;
    if (still || delay <= 0) {
      motionValue.set(target);
      return;
    }
    const timer = setTimeout(() => motionValue.set(target), delay * 1000);
    return () => clearTimeout(timer);
  }, [motionValue, isInView, delay, value, direction, startValue, still]);

  // The span's text is written directly rather than through state: this fires
  // on every spring frame, and a re-render per frame would be wasteful.
  const write = (n: number) => {
    if (!ref.current) return;
    ref.current.textContent = Intl.NumberFormat("en-US", {
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces,
    }).format(Number(n.toFixed(decimalPlaces)));
  };

  useEffect(() => {
    if (still) {
      write(direction === "down" ? startValue : value);
      return;
    }
    return springValue.on("change", write);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `write` is stable in effect
  }, [springValue, decimalPlaces, still, value, startValue, direction]);

  return (
    <span ref={ref} className={twMerge("inline-block tracking-wider tabular-nums", className)} {...props}>
      {startValue}
    </span>
  );
}
