"use client";

import { useEffect } from "react";

/** The other person may be writing right now: look again while this page is in front. */
export function useFresh(look: () => Promise<void>, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const go = () => { if (document.visibilityState === "visible") void look(); };
    const t = window.setInterval(go, 20_000);
    window.addEventListener("focus", go);
    return () => { window.clearInterval(t); window.removeEventListener("focus", go); };
  }, [look, on]);
}
