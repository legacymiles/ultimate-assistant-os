"use client";

// Magic UI's Animated Shiny Text (https://magicui.design/r/animated-shiny-text.json,
// MIT), ported from its registry source. Changes, all for this repo rather
// than taste:
//   - the shine is plain CSS in animated-shiny-text.css instead of the
//     registry's Tailwind utilities. The registry's class list needs an
//     `animate-shiny-text` keyframe registered in the Tailwind theme, and the
//     hub's theme lives in one globals.css that several sessions edit at once;
//     a co-located stylesheet is the same effect without that collision.
//   - the glare is light-on-dark, because every surface it is used on here is.
//   - under `prefers-reduced-motion` the text just sits there in its own
//     colour, like the border beam going still.
//   - className joined with the hub's own `cn` (src/lib/utils).

import { type ComponentPropsWithoutRef, type CSSProperties, type FC } from "react";
import { cn } from "@/lib/utils";
import "./animated-shiny-text.css";

export interface AnimatedShinyTextProps extends ComponentPropsWithoutRef<"span"> {
  /** How wide the travelling glare is, in pixels. */
  shimmerWidth?: number;
}

export const AnimatedShinyText: FC<AnimatedShinyTextProps> = ({ children, className, shimmerWidth = 90, ...props }) => (
  <span
    style={{ "--shiny-width": `${shimmerWidth}px` } as CSSProperties}
    className={cn("magicui-shiny-text", className)}
    data-component="magicui/animated-shiny-text"
    {...props}
  >
    {children}
  </span>
);
