"use client";

// Digits resolving: when a figure changes, its digits flicker and settle left
// to right (the Tower look's reveal). Screen readers get the final value only.
// Off under prefers-reduced-motion.

import { useEffect, useRef, useState, type CSSProperties } from "react";

const SR: CSSProperties = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" };

export function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function Digits({ value, className, animateFirst = false }: { value: string; className?: string; animateFirst?: boolean }) {
  const [shown, setShown] = useState(value);
  const first = useRef(!animateFirst);
  useEffect(() => {
    if (first.current || reducedMotion()) {
      first.current = false;
      setShown(value);
      return;
    }
    let n = 0;
    const steps = 12;
    const id = window.setInterval(() => {
      n++;
      const settle = Math.floor((value.length * n) / steps);
      setShown(value.split("").map((c, j) => (j < settle || !/\d/.test(c) ? c : String(Math.floor(Math.random() * 10)))).join(""));
      if (n >= steps) {
        window.clearInterval(id);
        setShown(value);
      }
    }, 32);
    return () => window.clearInterval(id);
  }, [value]);
  return (
    <b className={className}>
      <span style={SR}>{value}</span>
      <span aria-hidden="true">{shown}</span>
    </b>
  );
}
