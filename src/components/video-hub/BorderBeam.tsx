"use client";

// Magic UI's Border Beam (magicui.design/r/border-beam), in this studio's
// colours. It runs round the command deck only while something is really being
// made (ideas being written, a clip rendering), so the light means work.

import { motion, useReducedMotion, type MotionStyle } from "motion/react";
import type { CSSProperties } from "react";

export function BorderBeam({ size = 140, duration = 7, colorFrom = "#47e8ff", colorTo = "#8b7bff", borderWidth = 1.5 }: { size?: number; duration?: number; colorFrom?: string; colorTo?: string; borderWidth?: number }) {
  if (useReducedMotion()) return null;
  return (
    <div
      data-component="magicui/border-beam"
      aria-hidden
      className="pointer-events-none absolute inset-0 rounded-[inherit] border-(length:--border-beam-width) border-transparent mask-[linear-gradient(transparent,transparent),linear-gradient(#000,#000)] mask-intersect [mask-clip:padding-box,border-box]"
      style={{ "--border-beam-width": `${borderWidth}px` } as CSSProperties}
    >
      <motion.div
        className="absolute aspect-square bg-linear-to-l from-(--color-from) via-(--color-to) to-transparent"
        style={{ width: size, offsetPath: `rect(0 auto auto 0 round ${size}px)`, "--color-from": colorFrom, "--color-to": colorTo } as MotionStyle}
        initial={{ offsetDistance: "0%" }}
        animate={{ offsetDistance: ["0%", "100%"] }}
        transition={{ repeat: Infinity, ease: "linear", duration }}
      />
    </div>
  );
}
