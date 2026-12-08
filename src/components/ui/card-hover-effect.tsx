"use client";

// Aceternity UI — Card Hover Effect.
// https://ui.aceternity.com/components/card-hover-effect
// Installed from the @aceternity registry (components.json). `HoverEffect`,
// `Card`, `CardTitle` and `CardDescription` are the registry's own, kept so a
// later `shadcn add @aceternity/card-hover-effect` is an update, not a merge.
//
// LOCAL ADDITION, below the registry code: `HoverEffectGrid`. The registry's
// HoverEffect renders its own title/description cards, which cannot show a
// favicon, tags, source chips or an Open button. The part worth having is the
// `layoutId` span that SLIDES from the card you left to the card you entered,
// so that primitive is applied to arbitrary children here. A re-add from the
// registry overwrites the file — paste this block back.

import { cn } from "@/lib/utils";
import { AnimatePresence, motion } from "motion/react";

import { useState } from "react";

export const HoverEffect = ({
  items,
  className,
}: {
  items: {
    title: string;
    description: string;
    link: string;
  }[];
  className?: string;
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  return (
    <div className={cn("grid grid-cols-1 md:grid-cols-2  lg:grid-cols-3  py-10", className)}>
      {items.map((item, idx) => (
        <a
          href={item?.link}
          key={item?.link}
          className="relative group  block p-2 h-full w-full"
          onMouseEnter={() => setHoveredIndex(idx)}
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <AnimatePresence>
            {hoveredIndex === idx && (
              <motion.span
                className="absolute inset-0 h-full w-full bg-neutral-200 dark:bg-slate-800/[0.8] block  rounded-3xl"
                layoutId="hoverBackground"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.15 } }}
                exit={{ opacity: 0, transition: { duration: 0.15, delay: 0.2 } }}
              />
            )}
          </AnimatePresence>
          <Card>
            <CardTitle>{item.title}</CardTitle>
            <CardDescription>{item.description}</CardDescription>
          </Card>
        </a>
      ))}
    </div>
  );
};

export const Card = ({ className, children }: { className?: string; children: React.ReactNode }) => {
  return (
    <div
      className={cn(
        "rounded-2xl h-full w-full p-4 overflow-hidden bg-black border border-transparent dark:border-white/[0.2] group-hover:border-slate-700 relative z-20",
        className,
      )}
    >
      <div className="relative z-50">
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
};

export const CardTitle = ({ className, children }: { className?: string; children: React.ReactNode }) => {
  return <h4 className={cn("text-zinc-100 font-bold tracking-wide mt-4", className)}>{children}</h4>;
};

export const CardDescription = ({ className, children }: { className?: string; children: React.ReactNode }) => {
  return (
    <p className={cn("mt-8 text-zinc-400 tracking-wide leading-relaxed text-sm", className)}>{children}</p>
  );
};

// ----- local addition ------------------------------------------------------

/**
 * The same hover technique, around children of your own.
 *
 * `layoutId` is doing the work: one span exists at a time, so moving between
 * two cards animates it across rather than fading one out and another in.
 * `group/hover` lets a child reveal detail with `group-hover/hover:` — which
 * is the half the registry card has no room for.
 */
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

  return (
    /* No default column count: this repo's `cn` is a plain join, not
       tailwind-merge, so a default here cannot be overridden by the caller —
       both class sets survive and the CSS order decides. The caller owns the
       columns. */
    <div className={cn("grid gap-4", className)}>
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
                  layoutId={layoutId}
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
