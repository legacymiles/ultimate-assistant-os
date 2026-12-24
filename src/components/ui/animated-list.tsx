"use client"

// Magic UI — Animated List (https://magicui.design/r/animated-list.json).
// Installed for the Errors page's live incident feed: each crash slides in as
// it lands, newest on top, so the page reads as a monitor instead of a list.
//
// One change from the registry source: `delay` may be 0, which reveals the
// whole list at once instead of staggering it. The feed is real data the owner
// is reading, not a landing-page showcase — staggering a list of ten crashes
// over ten seconds would hide the newest one behind an animation.

import React, { useEffect, useMemo, useState, type ComponentPropsWithoutRef } from "react"
import { AnimatePresence, motion, type MotionProps } from "motion/react"

import { cn } from "@/lib/utils"

export function AnimatedListItem({ children }: { children: React.ReactNode }) {
  const animations: MotionProps = {
    initial: { scale: 0, opacity: 0 },
    animate: { scale: 1, opacity: 1, originY: 0 },
    exit: { scale: 0, opacity: 0 },
    transition: { type: "spring", stiffness: 350, damping: 40 },
  }

  return (
    <motion.div {...animations} layout className="mx-auto w-full">
      {children}
    </motion.div>
  )
}

export interface AnimatedListProps extends ComponentPropsWithoutRef<"div"> {
  children: React.ReactNode
  /** Milliseconds between each item appearing. 0 shows them all at once. */
  delay?: number
}

export const AnimatedList = React.memo(({ children, className, delay = 1000, ...props }: AnimatedListProps) => {
  const childrenArray = useMemo(() => React.Children.toArray(children), [children])
  const [index, setIndex] = useState(delay > 0 ? 0 : childrenArray.length - 1)

  useEffect(() => {
    if (delay <= 0) {
      setIndex(childrenArray.length - 1)
      return
    }
    let timeout: ReturnType<typeof setTimeout> | null = null
    if (index < childrenArray.length - 1) {
      timeout = setTimeout(() => setIndex((prev) => (prev + 1) % childrenArray.length), delay)
    }
    return () => {
      if (timeout !== null) clearTimeout(timeout)
    }
  }, [index, delay, childrenArray.length])

  const itemsToShow = useMemo(() => childrenArray.slice(0, index + 1).reverse(), [index, childrenArray])

  return (
    <div className={cn("flex flex-col items-center gap-4", className)} {...props}>
      <AnimatePresence>
        {itemsToShow.map((item) => (
          <AnimatedListItem key={(item as React.ReactElement).key}>{item}</AnimatedListItem>
        ))}
      </AnimatePresence>
    </div>
  )
})

AnimatedList.displayName = "AnimatedList"
