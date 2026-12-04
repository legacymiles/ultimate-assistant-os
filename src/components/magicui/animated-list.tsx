"use client";

// Magic UI's Animated List (https://magicui.design/r/animated-list.json, MIT),
// ported from its registry source. Changes, all for this repo rather than
// taste:
//   - className joined with the hub's own `cn` (src/lib/utils), the same
//     change border-beam.tsx and magic-card.tsx needed.
//   - `delay` defaults to 0 and a delay of 0 reveals every child at once. The
//     registry drip-feeds children on a timer because it is showing off a
//     static list on a landing page; here the list is a LIVE one — each row
//     appears when the work that produced it actually finished — so a timer
//     would put the feed out of step with the thing it is reporting.
//   - the spring is skipped under `prefers-reduced-motion`: rows still appear
//     and still leave, they just do not fly.

import React, { useEffect, useMemo, useState, type ComponentPropsWithoutRef } from "react";
import { AnimatePresence, motion, useReducedMotion, type MotionProps } from "motion/react";
import { cn } from "@/lib/utils";

export function AnimatedListItem({ children }: { children: React.ReactNode }) {
  const still = useReducedMotion();
  const animations: MotionProps = still
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.12 } }
    : {
        initial: { scale: 0.92, opacity: 0 },
        animate: { scale: 1, opacity: 1, originY: 0 },
        exit: { scale: 0.92, opacity: 0 },
        transition: { type: "spring", stiffness: 350, damping: 40 },
      };

  return (
    <motion.div {...animations} layout={still ? false : true} className="mx-auto w-full">
      {children}
    </motion.div>
  );
}

export interface AnimatedListProps extends ComponentPropsWithoutRef<"div"> {
  children: React.ReactNode;
  /** Milliseconds between children. 0 (the default) shows them as they arrive. */
  delay?: number;
}

export const AnimatedList = React.memo(({ children, className, delay = 0, ...props }: AnimatedListProps) => {
  const [index, setIndex] = useState(0);
  const childrenArray = useMemo(() => React.Children.toArray(children), [children]);

  useEffect(() => {
    if (!delay) return;
    let timeout: ReturnType<typeof setTimeout> | null = null;
    if (index < childrenArray.length - 1) {
      timeout = setTimeout(() => setIndex((prev) => (prev + 1) % childrenArray.length), delay);
    }
    return () => {
      if (timeout !== null) clearTimeout(timeout);
    };
  }, [index, delay, childrenArray.length]);

  const itemsToShow = useMemo(
    () => (delay ? childrenArray.slice(0, index + 1) : childrenArray).slice().reverse(),
    [delay, index, childrenArray],
  );

  return (
    <div className={cn("flex flex-col items-center gap-4", className)} {...props}>
      <AnimatePresence>
        {itemsToShow.map((item) => (
          <AnimatedListItem key={(item as React.ReactElement).key}>{item}</AnimatedListItem>
        ))}
      </AnimatePresence>
    </div>
  );
});

AnimatedList.displayName = "AnimatedList";
