"use client";

// Words and small facts the registry's pieces share.

import { useEffect, useState } from "react";
import type { Engine, HubItem, System } from "@/lib/video-hub/catalog";
import { watchRenderer, type TestRun } from "@/lib/video-hub/client";

export const SYSTEM_WORD: Record<System, string> = { workflow: "Workflow", style: "Style", skill: "Skill" };

export const ENGINE_WORDS: Record<Engine, string> = {
  h3: "MiniMax H3",
  any: "Any video model",
  "pc-code": "Drawn in code on your PC",
  "pc-swap": "Viggle and H3 on your PC",
};

export const FIX_RENDERER = "Run tools/studio-bridge/install-autostart.cmd once on your PC";

/** What one local 5 second clip takes on the owner's card: 6 minutes alone, 17 measured with another app on the GPU. */
export const MIN_PER_TEST = 12;

export const minutes = (m: number): string => (m < 60 ? `${m} minutes` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);

/** Entries that open their own screen: the test bench can't render them. */
export const ownScreen = (i: HubItem): boolean => i.engine === "pc-code" || i.engine === "pc-swap";

export const testLive = (t: TestRun): boolean => t.phase !== "done" && t.phase !== "failed";

export type RendererState = "asking" | "on" | "off";

/** Is the local renderer reachable from this browser, asked every 20 seconds while the page is showing. */
export function useRenderer(): RendererState {
  const [state, setState] = useState<RendererState>("asking");
  useEffect(() => watchRenderer((s) => setState(s.ok ? "on" : "off")), []);
  return state;
}
