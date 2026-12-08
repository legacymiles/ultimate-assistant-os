"use client";

// Aceternity UI's Card Hover Effect (https://ui.aceternity.com/components/card-hover-effect),
// ported from its registry source rather than installed — the same reason
// spotlight.tsx gives: this worktree shares one node_modules with the owner's
// checkout, so `npx shadcn add` would write into a tree another session is using.
//
// Only the primitive worth having was ported. The registry's `HoverEffect`
// renders its own title/description cards, which cannot show a favicon, source
// chips or an Open button — so the part kept is the `layoutId` span that SLIDES
// from the card you left to the card you entered, applied here to arbitrary
// children. `group/hover` lets a child reveal detail with `group-hover/hover:`,
// which is the half the registry card has no room for.

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { twMerge } from "tailwind-merge";

export function HoverEffectGrid<T>({
  items,
  keyOf,
  render,
  className,
  layoutId = "websiteHoverBackground",
}: {
  items: T[];
  keyOf: (item: T) => string;
  render: (item: T, hovered: boolean) => React.ReactNode;
  className?: string;
  layoutId?: string;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  // The wash still appears under the pointer; what stops is the slide between
  // cards, which is the part that moves on its own.
  const still = useReducedMotion();

  return (
    /* No default column count: the caller owns the columns, because the number
       of them is a decision about the content, not about this primitive. */
    <div className={twMerge("grid gap-4", className)}>
      {items.map((item) => {
        const key = keyOf(item);
        const isHovered = hovered === key;
        return (
          <div
            key={key}
            className="group/hover relative block h-full w-full"
            onMouseEnter={() => setHovered(key)}
            onMouseLeave={() => setHovered(null)}
          >
            <AnimatePresence>
              {isHovered && (
                <motion.span
                  layoutId={still ? undefined : layoutId}
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-2 block rounded-3xl bg-elevated/70"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, transition: { duration: 0.15 } }}
                  exit={{ opacity: 0, transition: { duration: 0.15, delay: 0.2 } }}
                />
              )}
            </AnimatePresence>
            <div className="relative z-10 h-full">{render(item, isHovered)}</div>
          </div>
        );
      })}
    </div>
  );
}
