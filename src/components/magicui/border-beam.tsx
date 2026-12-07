"use client";

// Magic UI's Border Beam (https://magicui.design/r/border-beam.json, MIT), ported
// from its registry source. Changes: className joined with tailwind-merge
// directly (the hub has no `cn`), and a still light under reduced motion.

import { motion, useReducedMotion, type MotionStyle, type Transition } from "motion/react";
import { twMerge } from "tailwind-merge";

interface BorderBeamProps {
  /** The size of the border beam. */
  size?: number;
  /** Seconds for one lap. */
  duration?: number;
  delay?: number;
  colorFrom?: string;
  colorTo?: string;
  transition?: Transition;
  className?: string;
  style?: React.CSSProperties;
  reverse?: boolean;
  /** The initial offset position (0-100). */
  initialOffset?: number;
  borderWidth?: number;
  /** Marks this as a real registry component for the design check. Set it on
   *  the outer box rather than the travelling light, which is masked away. */
  dataComponent?: string;
}

export const BorderBeam = ({
  className,
  size = 50,
  delay = 0,
  duration = 6,
  colorFrom = "#ffaa40",
  colorTo = "#9c40ff",
  transition,
  style,
  reverse = false,
  initialOffset = 0,
  borderWidth = 1,
  dataComponent,
}: BorderBeamProps) => {
  const still = useReducedMotion();
  return (
    <div
      className="pointer-events-none absolute inset-0 rounded-[inherit] border-(length:--border-beam-width) border-transparent mask-[linear-gradient(transparent,transparent),linear-gradient(#000,#000)] mask-intersect [mask-clip:padding-box,border-box]"
      style={{ "--border-beam-width": `${borderWidth}px` } as React.CSSProperties}
      data-component={dataComponent}
      aria-hidden
    >
      <motion.div
        className={twMerge("absolute aspect-square", "bg-linear-to-l from-(--color-from) via-(--color-to) to-transparent", className)}
        style={
          {
            width: size,
            offsetPath: `rect(0 auto auto 0 round ${size}px)`,
            "--color-from": colorFrom,
            "--color-to": colorTo,
            ...style,
          } as MotionStyle
        }
        initial={{ offsetDistance: `${initialOffset}%` }}
        animate={
          still
            ? undefined
            : {
                offsetDistance: reverse
                  ? [`${100 - initialOffset}%`, `${-initialOffset}%`]
                  : [`${initialOffset}%`, `${100 + initialOffset}%`],
              }
        }
        transition={{ repeat: Infinity, ease: "linear", duration, delay: -delay, ...transition }}
      />
    </div>
  );
};
