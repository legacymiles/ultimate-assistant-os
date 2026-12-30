"use client";

// Mounted once in the root layout. Renders nothing: its whole job is that by
// the time the owner opens any chat on any page, the question "is there a
// brain" has already been asked and answered. See src/lib/jarvis-chat/wake.ts.

import { useEffect } from "react";
import { wakeNow } from "@/lib/jarvis-chat/useWake";

export function JarvisWake() {
  useEffect(() => {
    // A client looking at their own room has no Jarvis to wake.
    if (location.pathname.startsWith("/apps/images-videos/guest")) return;
    // After paint, so a cold bridge never delays the first screen.
    const t = setTimeout(() => void wakeNow(), 300);
    return () => clearTimeout(t);
  }, []);
  return null;
}
