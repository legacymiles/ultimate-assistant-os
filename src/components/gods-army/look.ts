import { createContext, useContext } from "react";

/**
 * Which copy of the game this is. `standard` is God's Army as it ships;
 * `poster` is the copy at /apps/gods-army/poster, where a fighter with a
 * whole body built from its own poster wears it, and the frame is upscaled
 * with AMD FidelityFX Super Resolution. Everything else — rules, maps, saves —
 * is the same game, so nothing in the original is touched by the copy.
 */
export type Look = "standard" | "poster";

export const LookContext = createContext<Look>("standard");

export function useLook(): Look {
  return useContext(LookContext);
}
