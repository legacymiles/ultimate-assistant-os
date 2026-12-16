import { createContext, useContext } from "react";

/**
 * How the fighters are drawn. `poster` is the game: a fighter with a whole
 * body built from its own poster wears it, and the frame is upscaled with AMD
 * FidelityFX Super Resolution (the owner picked it over the old look on
 * 2026-12-16). `standard` is the old armoured soldier with a head on top; it
 * stays only as the fallback — for a fighter with no poster body yet, and for
 * visitors where Hunyuan3D models may not be shown.
 */
export type Look = "standard" | "poster";

export const LookContext = createContext<Look>("poster");

export function useLook(): Look {
  return useContext(LookContext);
}
