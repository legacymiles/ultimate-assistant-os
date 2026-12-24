"use client"

import { useEffect, useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react"
import { useInView, useMotionValue, useReducedMotion, useSpring } from "motion/react"

import { cn } from "@/lib/utils"

// useReducedMotion() cannot know the answer on the server, so the markup must
// not depend on it: the server and the first client render both write
// startValue, and the figure is put in before the browser paints. Branching in
// the returned JSX instead is what caused a hydration mismatch (React #418) on
// every ticker on the page for anyone with reduced motion on.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect

interface NumberTickerProps extends ComponentPropsWithoutRef<"span"> {
  value: number
  startValue?: number
  direction?: "up" | "down"
  delay?: number
  decimalPlaces?: number
}

export function NumberTicker({
  value,
  startValue = 0,
  direction = "up",
  delay = 0,
  className,
  decimalPlaces = 0,
  ...props
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null)
  // Someone who asked for no motion still has to see the right number: with
  // reduced motion the figure is written straight out, never counted up to.
  const still = useReducedMotion()
  const motionValue = useMotionValue(direction === "down" ? value : startValue)
  const springValue = useSpring(motionValue, {
    damping: 60,
    stiffness: 100,
  })
  const isInView = useInView(ref, { once: true, margin: "0px" })

  useBeforePaint(() => {
    let timer: ReturnType<typeof setTimeout> | null = null

    if (still) {
      // Not through the spring: write the figure itself, so it is right in
      // the first frame and stays right.
      if (ref.current) {
        ref.current.textContent = Intl.NumberFormat("en-US", {
          minimumFractionDigits: decimalPlaces,
          maximumFractionDigits: decimalPlaces,
        }).format(Number(value.toFixed(decimalPlaces)))
      }
    } else if (isInView) {
      timer = setTimeout(() => {
        motionValue.set(direction === "down" ? startValue : value)
      }, delay * 1000)
    }

    return () => {
      if (timer !== null) {
        clearTimeout(timer)
      }
    }
  }, [motionValue, isInView, delay, value, direction, startValue, still, decimalPlaces])

  useEffect(
    () =>
      springValue.on("change", (latest) => {
        if (still) return
        if (ref.current) {
          ref.current.textContent = Intl.NumberFormat("en-US", {
            minimumFractionDigits: decimalPlaces,
            maximumFractionDigits: decimalPlaces,
          }).format(Number(latest.toFixed(decimalPlaces)))
        }
      }),
    [springValue, decimalPlaces, still]
  )

  return (
    <span
      ref={ref}
      className={cn(
        "inline-block tracking-wider text-black tabular-nums dark:text-white",
        className
      )}
      {...props}
    >
      {startValue}
    </span>
  )
}
