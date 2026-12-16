"use client";

// Aceternity's Card Spotlight (https://ui.aceternity.com/registry/card-spotlight.json,
// MIT), ported from its registry source. Changes, all for this repo rather
// than taste:
//   - the registry version mounts CanvasRevealEffect inside the spotlight: a
//     three.js + React Three Fiber dot-matrix animation. This page already
//     runs one WebGL context for the style reveal, and a second one behind a
//     wall of forty pictures would both fight it visually and cost more than
//     the whole rest of the page. The spotlight itself — the radial light that
//     follows the pointer — is kept exactly as the registry draws it.
//   - classes joined with tailwind-merge directly (the hub's `cn` takes
//     strings, the same change magic-card.tsx and marquee.tsx needed), and the
//     registry's `bg-black`/`border-neutral-800` shell is dropped so the
//     caller's own surface shows through.
//   - the light holds still under `prefers-reduced-motion`.

import { motion, useMotionTemplate, useMotionValue } from "motion/react";
import React, { useState, type MouseEvent as ReactMouseEvent } from "react";
import { twMerge } from "tailwind-merge";

export const CardSpotlight = ({
  children,
  radius = 420,
  color = "rgba(255, 196, 92, 0.10)",
  className,
  ...props
}: {
  radius?: number;
  color?: string;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) => {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const [isHovering, setIsHovering] = useState(false);

  function handleMouseMove({ currentTarget, clientX, clientY }: ReactMouseEvent<HTMLDivElement>) {
    const { left, top } = currentTarget.getBoundingClientRect();
    mouseX.set(clientX - left);
    mouseY.set(clientY - top);
  }

  return (
    <div
      className={twMerge("group/spotlight relative", className)}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      {...props}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px z-0 opacity-0 transition duration-300 group-hover/spotlight:opacity-100 motion-reduce:transition-none"
        style={{
          background: useMotionTemplate`
            radial-gradient(${radius}px circle at ${mouseX}px ${mouseY}px, ${color}, transparent 72%)
          `,
          opacity: isHovering ? 1 : 0,
        }}
      />
      {children}
    </div>
  );
};
