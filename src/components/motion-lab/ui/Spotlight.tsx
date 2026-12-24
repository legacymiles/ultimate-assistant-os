"use client";

// ---------------------------------------------------------------------------
// Spotlight — a soft light that follows the pointer across a glass card.
//
// Written in the pattern of Aceternity's "Spotlight" / Card Spotlight: a
// radial light whose centre is two CSS variables the pointer moves, so the
// browser repaints one gradient and React never re-renders. The light eases
// after the pointer (a spring in CSS, not a jump), sits at rest in the upper
// middle when the pointer is elsewhere, and stays still under reduced motion.
// Hand-written here, not installed from the registry: the registry version
// is a Tailwind SVG beam that does not follow the pointer.
// ---------------------------------------------------------------------------

import { useRef, type CSSProperties, type ReactNode } from "react";

export function Spotlight({
  children,
  className,
  color = "rgba(110, 231, 255, 0.28)",
  size = 420,
  style,
  ...rest
}: {
  children: ReactNode;
  className?: string;
  /** The light's colour; the world's palette tints it. */
  color?: string;
  /** Radius of the light, px. */
  size?: number;
  style?: CSSProperties;
} & Record<`data-${string}`, string | undefined>) {
  const box = useRef<HTMLDivElement>(null);
  const move = (x: number, y: number) => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--ml-spot-x", `${((x - r.left) / r.width) * 100}%`);
    el.style.setProperty("--ml-spot-y", `${((y - r.top) / r.height) * 100}%`);
  };
  return (
    <div
      ref={box}
      className={`ml-spot${className ? ` ${className}` : ""}`}
      data-component="spotlight"
      style={{ "--ml-spot-c": color, "--ml-spot-r": `${size}px`, ...style } as CSSProperties}
      onPointerMove={(e) => move(e.clientX, e.clientY)}
      onPointerLeave={() => {
        box.current?.style.removeProperty("--ml-spot-x");
        box.current?.style.removeProperty("--ml-spot-y");
      }}
      {...rest}
    >
      <span className="ml-spot__light" aria-hidden />
      {children}
    </div>
  );
}
