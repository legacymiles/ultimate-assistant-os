// Knowing when the face has finished a line, and how to feed it one.
//
// LiveTalking accepts a line before it starts saying it, and `is_speaking` can
// read false for a moment between two sentences. Handing the microphone back
// on either of those makes it hear Alex and answer himself — so both are
// covered here, once, for all three agents.

import { splitSentences } from "@/lib/ai-live-studio/speech";
import { speakable } from "@/lib/ai-live-studio/reply";

/** LiveTalking accepts the audio before it starts saying it; this long to start, at most. */
export const START_MS = 8_000;
export const SPEAK_CEILING_MS = 90_000;
/** Quiet must hold this long to count: the gap between two sentences isn't the end. */
export const SETTLE_MS = 600;
/** The picture and sound reach the page this far behind LiveTalking: his last word is still playing. */
export const TAIL_MS = 800;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface QuietOptions {
  /** Is he talking right now? */
  speaking: () => Promise<boolean>;
  /** False once the line was cut off or the face went away. */
  live: () => boolean;
  /** When the line should be over by the clock (send time + its length). */
  endBy: number;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

/**
 * Resolves once the last word has been said (or he was cut off). The clock
 * covers a short line that is over before the first poll; `speaking` covers a
 * long line, a slow card and buffering. Whichever is later wins, up to a
 * ceiling, so the microphone is never stranded.
 */
export async function untilQuiet({ speaking, live, endBy, now = Date.now, wait = sleep }: QuietOptions): Promise<void> {
  const startBy = Math.max(endBy, now() + START_MS);
  let started = false;
  while (live() && now() < startBy) {
    if (await speaking()) {
      started = true;
      break;
    }
    if (now() >= endBy) break;
    await wait(150);
  }
  if (started) {
    const ceiling = now() + SPEAK_CEILING_MS;
    let quietSince = 0;
    while (live() && now() < ceiling) {
      if (await speaking()) quietSince = 0;
      else if (!quietSince) quietSince = now();
      else if (now() - quietSince >= SETTLE_MS) break;
      await wait(150);
    }
  }
  // Quiet before the line can be over by the clock is a pause, not the end:
  // the next sentence is still being voiced.
  while (live() && now() < endBy) {
    if (await speaking()) return untilQuiet({ speaking, live, endBy, now, wait });
    await wait(150);
  }
  if (started && live()) await wait(TAIL_MS);
}

/** The first piece has to outlast the making of the second, or there is a hole after "Hi there." */
const FIRST_PIECE = 48;

/**
 * A reply in the two pieces it is sent as. One block has to be voiced whole
 * before the first word is heard; with an opening sentence sent alone he starts
 * sooner, and the rest is made while he says it.
 */
export function linePieces(text: string): string[] {
  const all = splitSentences(speakable(text));
  let first = all.shift() ?? "";
  while (all.length && first.length < FIRST_PIECE) first += ` ${all.shift()}`;
  return [first, all.join(" ")].filter(Boolean);
}
