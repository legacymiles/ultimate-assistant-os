"use client";

import { useSyncExternalStore } from "react";

/**
 * True on a phone-width screen. Dropdowns become bottom sheets there, and the
 * top bar drops to four controls. The server and the first paint say "wide",
 * which is the layout that degrades best if the guess is wrong for a frame.
 */
const QUERY = "(max-width: 640px)";

function subscribe(fn: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", fn);
  return () => mq.removeEventListener("change", fn);
}

export function useNarrow(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(QUERY).matches,
    () => false,
  );
}
