"use client";

// Magic UI's Shine Border (https://magicui.design/r/shine-border.json, MIT),
// ported from its registry source. Changes from the original:
//
//   * className joined with tailwind-merge directly - the hub has no `cn`.
//   * The registry version needs a Tailwind theme keyframe (`animate-shine`)
//     registered in a config this repo does not have, so the keyframe is
//     declared here as a plain style tag and the animation applied inline.
//   * `useReducedMotion` holds the gradient still instead of hiding it: the
//     edge still reads as "this is the one you picked", it just stops moving.
//   * `dataComponent`, so the design check can see a real registry component.

import { useReducedMotion } from "motion/react";
import { twMerge } from "tailwind-merge";

interface ShineBorderProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Width of the border in pixels. */
  borderWidth?: number;
  /** Seconds for one pass. */
  duration?: number;
  /** One colour, or several to run through. */
  shineColor?: string | string[];
  dataComponent?: string;
}

const KEYFRAMES = `@keyframes magicui-shine {
  0% { background-position: 0% 0%; }
  50% { background-position: 100% 100%; }
  100% { background-position: 0% 0%; }
}`;

export function ShineBorder({
  borderWidth = 1,
  duration = 14,
  shineColor = "#000000",
  className,
  style,
  dataComponent,
  ...props
}: ShineBorderProps) {
  const still = useReducedMotion();
  const colors = Array.isArray(shineColor) ? shineColor.join(",") : shineColor;

  return (
    <>
      <style>{KEYFRAMES}</style>
      <div
        aria-hidden
        data-component={dataComponent}
        style={
          {
            "--border-width": `${borderWidth}px`,
            backgroundImage: `radial-gradient(transparent,transparent, ${colors},transparent,transparent)`,
            backgroundSize: "300% 300%",
            backgroundPosition: still ? "50% 50%" : undefined,
            animation: still ? undefined : `magicui-shine ${duration}s infinite linear`,
            mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
            WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
            padding: "var(--border-width)",
            ...style,
          } as React.CSSProperties
        }
        className={twMerge(
          "pointer-events-none absolute inset-0 size-full rounded-[inherit] will-change-[background-position]",
          className,
        )}
        {...props}
      />
    </>
  );
}
