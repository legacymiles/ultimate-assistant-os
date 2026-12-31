"use client";

// Mounted once in the root layout. Renders nothing: its whole job is that by
// the time the owner opens any chat on any page, the question "is there a
// brain" has already been asked and answered. See src/lib/jarvis-chat/wake.ts.

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { wakeNow } from "@/lib/jarvis-chat/useWake";
import { isShopHost } from "@/lib/shop/site";

/** Sold to the public: no Jarvis chat, so a visitor's browser is never asked to reach a PC. */
const PUBLIC = "/apps/business-phone";

export function JarvisWake() {
  const skip = usePathname()?.startsWith(PUBLIC) ?? false;
  useEffect(() => {
    // Not on the shop: every customer's browser would go looking for a PC helper
    // on their own machine. A chat opened there still asks when it needs to.
    if (isShopHost(window.location.host)) return;
    if (skip) return;
    // After paint, so a cold bridge never delays the first screen.
    const t = setTimeout(() => void wakeNow(), 300);
    return () => clearTimeout(t);
  }, [skip]);
  return null;
}
