"use client";

import { useEffect, useState } from "react";

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false; // no matchMedia (old browser): animate as normal
  }
}

/** A number that counts up to its value — digits resolving. Shows the value at once under reduced motion. */
export function PropertyScanCount({
  to,
  ms = 800,
  delay = 0,
}: {
  to: number;
  ms?: number;
  delay?: number;
}) {
  const [n, setN] = useState(() => (reducedMotion() ? to : 0));
  useEffect(() => {
    if (reducedMotion()) {
      setN(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now() + delay;
    const step = (ts: number) => {
      const p = Math.min(1, Math.max(0, (ts - t0) / ms));
      setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms, delay]);
  return <span className="num">{n}</span>;
}
