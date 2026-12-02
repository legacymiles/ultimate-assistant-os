"use client";

// Aceternity UI's Text Generate Effect (https://ui.aceternity.com/registry/text-generate-effect.json),
// ported from its registry source. Changes from the original:
//   - colour and size are inherited instead of the demo's text-2xl / dark:text-white,
//     so the host decides the type;
//   - it re-runs when `words` changes (a chat reply replaces the last one);
//   - `stagger` is a prop — 0.2 s per word reads as a demo, a reply wants ~0.05 s;
//   - under prefers-reduced-motion the words are simply there.

import { useEffect } from "react";
import { motion, stagger as staggerBy, useAnimate, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export const TextGenerateEffect = ({
  words,
  className,
  filter = true,
  duration = 0.5,
  stagger = 0.2,
}: {
  words: string;
  className?: string;
  filter?: boolean;
  duration?: number;
  stagger?: number;
}) => {
  const [scope, animate] = useAnimate();
  const still = useReducedMotion();
  const wordsArray = words.split(" ");

  useEffect(() => {
    if (still || !scope.current) return;
    animate(
      "span",
      { opacity: 1, filter: filter ? "blur(0px)" : "none" },
      { duration: duration || 1, delay: staggerBy(stagger) },
    );
  }, [words, still, animate, duration, filter, stagger, scope]);

  return (
    <div className={cn(className)} data-component="@aceternity/text-generate-effect">
      <motion.div ref={scope}>
        {wordsArray.map((word, idx) => (
          <motion.span
            key={`${word}-${idx}`}
            style={still ? undefined : { opacity: 0, filter: filter ? "blur(10px)" : "none" }}
          >
            {word}{" "}
          </motion.span>
        ))}
      </motion.div>
    </div>
  );
};
