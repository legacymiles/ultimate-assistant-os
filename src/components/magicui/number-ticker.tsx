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

  // The safety net, because a ticker that never ticks shows a WRONG NUMBER.
  //
  // useInView is driven by an IntersectionObserver, and an observer does not
  // fire in a hidden tab, a background page, a print or an offscreen render.
  // When that happens nothing ever writes the figure, so the span keeps the
  // start value it was born with - and on a price, a balance or a landed cost
  // that is a confidently wrong number, not a missing animation. Measured on
  // the sourcing desk: every figure in the landed-cost readout read $0.
  //
  // So: if the figure has not been animated into place shortly after mounting,
  // it is written anyway. Costs nothing whenever the animation does run.
  useEffect(() => {
    if (still || isInView) return;
    const target = direction === "down" ? startValue : value;
    const timer = setTimeout(() => write(target), 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `write` is stable in effect
  }, [isInView, still, value, startValue, direction, decimalPlaces]);

  return (
    <span ref={ref} className={twMerge("inline-block tracking-wider tabular-nums", className)} {...props}>
      {startValue}
    </span>
  );
}
