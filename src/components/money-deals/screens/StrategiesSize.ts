"use client";

// Deal Scout lives inside Money Agent Studio's column, so a screen is often
// far narrower than the window (about 1,100 px on a 1,440 px laptop). Media
// queries see the window; this sees the screen itself. Container queries would
// do it in CSS, but a size container becomes the containing block for fixed
// drawers, which would pin a phone's drawer to the bottom of the page instead
// of the screen — so the width is measured and written as data-size.
// Shared by Strategies, Calendar and Watching.

import { useEffect, useRef, useState } from "react";

export type SizeClass = "wide" | "mid" | "narrow";

export function sizeOf(width: number, narrowBelow = 1000, midBelow = 1300): SizeClass {
  if (width < narrowBelow) return "narrow";
  if (width < midBelow) return "mid";
  return "wide";
}

export function useSizeClass<T extends HTMLElement>(narrowBelow = 1000, midBelow = 1300) {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<SizeClass>("wide");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => setSize(sizeOf(el.getBoundingClientRect().width, narrowBelow, midBelow));
    apply();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", apply);
      return () => window.removeEventListener("resize", apply);
    }
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [narrowBelow, midBelow]);
  return { ref, size };
}
