// ---------------------------------------------------------------------------
// Asking a model what is in somebody's reference video, or what style their
// sentence means. Pure: builds the question; vfx/mine.ts makes the answer safe.
//
// The question is written so the honest answer is the easy one: the reader may
// only pick from what this studio can make, must list what it SAW with where,
// and must list the effects people would assume are there but are not.
// ---------------------------------------------------------------------------

import { craftMenu } from "./craft";
import { standardsBrief } from "./library";
import type { ClipLook } from "./look";
import { canRender, TECHNIQUES } from "./techniques";

export interface StyleFrames { frames: { at: number; image: string }[]; pace?: { cuts: number; cutsPerSec: number; shotSec: number }; durationSec?: number; look?: ClipLook | null }

/** Every technique the studio can really make, one line each. */
export const techniqueMenu = (): string => TECHNIQUES.filter(canRender).map((t) => `- ${t.id}: ${t.what}`).join("\n");

const SHAPE = `{"name":"2 to 5 vivid words that say what the edit does","tagline":"under 9 words","description":"one or two sentences: exactly what is on screen","techniques":["ids from the list, most typical first, 3 to 8"],"seen":["what is visible and where, one short line each"],"notSeen":["effects someone would assume but are not there"],"genres":["up to 4"],"moods":["up to 4"],"palette":["#rrggbb, up to 5"],"strength":"subtle|medium|heavy|extreme","bestFootage":"what to film or upload for it","editing":"how it is cut"}`;

const RULES =
  "You name and describe VFX editing styles for music videos. Reply with JSON only, in this shape: " + SHAPE +
  " Rules: describe only effects and editing, never who a person is. Technique ids must come from the list. Never use empty phrases like 'immersive', 'dynamic visuals' or 'elevates'; say what a viewer sees. Never name a real artist, brand or film in the name.";

export function readingMessages(input: StyleFrames | null, words: string): { role: "system" | "user"; content: unknown }[] {
  const facts = input
    ? [
      `These ${input.frames.length} frames are from ONE edited video${input.durationSec ? ` of ${input.durationSec.toFixed(0)} seconds` : ""}, in order, at ${input.frames.map((f) => `${f.at}s`).join(", ")}.`,
      input.pace ? `Measured: ${input.pace.cuts} cuts, up to ${input.pace.cutsPerSec} a second, middle shot ${input.pace.shotSec} s.` : "",
      "Say only what these frames show. If an effect is not visible, it goes in notSeen, not in techniques.",
    ]
    : ["There is no video. Build the style from the person's words; leave seen and notSeen empty."];
  const text = `${facts.filter(Boolean).join("\n")}\n${words ? `The person says: ${words}\n` : ""}\nTechniques this studio can make:\n${input ? techniqueMenu() : `${craftMenu()}\n\n${standardsBrief()}\nPick at least four transitions with different characters, two of them slow.`}`;
  return [
    { role: "system", content: RULES },
    { role: "user", content: input ? [{ type: "text", text }, ...input.frames.map((f) => ({ type: "image_url", image_url: { url: f.image } }))] : text },
  ];
}
