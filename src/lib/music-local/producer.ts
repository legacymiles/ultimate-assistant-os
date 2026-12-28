"use client";

// ---------------------------------------------------------------------------
// The producer in the booth: "change it" through Jarvis's ONE brain.
//
// This is the music lane of the shared chat harness (purpose "music" in
// src/lib/jarvis-chat/purposes.ts). It asks through askJarvisText — the one
// door, with the owner's plan, the local model and the cloud on one ladder —
// and never runs a loop of its own. When every brain is down it falls back to
// the keyword reader, says so, and the take still gets made.
// ---------------------------------------------------------------------------

import { askJarvisText } from "@/lib/jarvis-brain";
import { purposeById } from "@/lib/jarvis-chat/purposes";
import { reportCaught } from "@/lib/site-errors/client";
import { CHANGE_SYSTEM, changePrompt, offlineChange, parseChange, type Change, type Recipe } from "./change";

export const MUSIC_PURPOSE = purposeById("music");

export interface ProducerAnswer extends Change {
  /** Which brain answered, or "offline" for the keyword reader. */
  brain: string;
  /** One line when the ladder stepped down or the keyword reader took over. */
  note: string;
}

export async function askProducer(recipe: Recipe, ask: string, opts: { planReachable?: boolean; signal?: AbortSignal } = {}): Promise<ProducerAnswer> {
  try {
    const answer = await askJarvisText({
      prompt: changePrompt(recipe, ask),
      system: `${CHANGE_SYSTEM}\n\nYou are working in the ${MUSIC_PURPOSE.title} lane: ${MUSIC_PURPOSE.specialty}.`,
      planReachable: opts.planReachable ?? false,
      signal: opts.signal,
      timeoutMs: 45_000,
    });
    const parsed = parseChange(answer.text);
    if (parsed) return { ...parsed, brain: answer.brain, note: answer.note };
    reportCaught(`unreadable producer answer: ${answer.text.slice(0, 160)}`, "music-local/producer");
    return { ...offlineChange(ask), brain: "offline", note: "Jarvis answered in a shape I couldn't read, so I took your words as they are." };
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    reportCaught(e, "music-local/producer");
    return { ...offlineChange(ask), brain: "offline", note: "No brain answered just now, so I read your words directly." };
  }
}
