// ---------------------------------------------------------------------------
// Image Studio — what the vision model is asked, for a read and for an
// argument.
//
// Pure string assembly, kept out of the route so the thing most likely to need
// tuning is the thing easiest to test. The instructions here are belt; the
// validator in vibes.ts is braces. Anything the prompt asks for and the
// validator does not enforce will eventually come back wrong.
// ---------------------------------------------------------------------------

import { MIN_VIBE_WORDS, type VibeCandidate } from "./vibes";
import type { Part } from "./prompt";

export interface ArgumentTurn {
  role: "user" | "assistant";
  text: string;
}

/** The most turns of an argument sent back. Beyond this the oldest fall off. */
export const MAX_ARGUMENT_TURNS = 12;

const SHAPE = `{
  "ladder": { "family": string, "style": string, "vibe": string },
  "confidence": { "family": number, "style": number, "vibe": number },
  "rivals": [ { "label": string, "depth": "family"|"style"|"vibe", "confidence": number, "why": string } ],
  "evidence": { "palette": ["#rrggbb"], "grain": string, "lighting": string, "era": string, "framing": string, "subject": string },
  "match": { "vibeId": string, "confidence": number, "why": string } | null,
  "proposal": { "name": string, "slug": string, "icon": string, "brief": string, "styleBlock": string, "aspect": "portrait"|"square"|"landscape", "hue": [number, number] } | null,
  "lora": { "verdict": "distinctive"|"borderline"|"generic", "why": string }
}`;

export function readSystem(candidates: VibeCandidate[]): string {
  const library = candidates.length
    ? candidates.map((c) => `- ${c.id} — ${c.name}: ${c.family} / ${c.style} / ${c.vibe}`).join("\n")
    : "The library is empty. You must propose a new vibe.";

  return [
    "You name the look of an image: not what is in it, but what kind of image it is.",
    "",
    "Answer at three depths, coarse to specific:",
    `- family — the broadest kind: "photography", "animation", "illustration", "3D render".`,
    `- style — the school inside it: "cel anime", "vintage consumer film", "satirical cover art".`,
    `- vibe — the specific look, as a DESCRIPTION of at least ${MIN_VIBE_WORDS} words. ` +
      `"Cartoon" is not an answer. "Soft gouache skies over a hand-painted pastoral valley" is. ` +
      "Name the treatment, not the subject: the same wedding shot on Polaroid and on a phone are different vibes.",
    "",
    "Every `confidence` is a number from 0 to 1. Be honest with them — a low number on the deepest " +
      "rung is useful information, and a 0.9 on every rung tells the reader nothing.",
    "",
    "Also give 2-3 rivals — reads you considered and rejected — each with the one thing that ruled it out. " +
      "A rival is a real alternative a careful person might pick, not a strawman.",
    "",
    "Evidence must be what you actually see: up to 8 dominant colours as #rrggbb, the grain or its " +
      "absence, the lighting, any era cues (wardrobe, cars, signage, screens), the framing, and how the " +
      "subject is treated. These are the observations you will be held to if the user disagrees.",
    "",
    "THE LIBRARY — the vibes that already exist:",
    library,
    "",
    "If one of those is what this image is, set `match.vibeId` to its id, copied exactly as written " +
      "above, and set `proposal` to null. Matching beats proposing: a near-duplicate of an existing " +
      "vibe makes the library worse for everyone. If none of them fits, set `match` to null and fill " +
      "`proposal` with a new vibe. Never use an id that is not in the list above.",
    "",
    "A proposal has to be authorable, because it becomes a real generator the moment it is saved:",
    "- `name` — what a person would call this look, in title case, two or three words.",
    "- `slug` — the same thing lowercased and hyphenated. If you send a display name here it will be " +
      "converted, so do not worry about the exact form.",
    "- `brief` — a system prompt, 60-120 words, written in the second person, that would make an " +
      "image model reproduce this look from any request. This is the field that does the work.",
    "- `styleBlock` — one comma-separated line of the look's visual markers, used when nothing " +
      "rewrites the prompt.",
    "- `icon` — ONE emoji that stands for the look. Not a word, not several emoji.",
    "- `aspect` — the shape this look is normally seen in: `portrait` for people and phone-era " +
      "images, `landscape` for scenery, establishing shots and posters, `square` for album and " +
      "social formats.",
    "- `hue` — TWO numbers, each an HSL hue angle from 0 to 359, that this look's palette sits " +
      "between. They become the gradient on the vibe's card, so pick them from the image: roughly " +
      "0 red, 30 orange, 60 yellow, 120 green, 200 cyan, 240 blue, 280 violet, 320 pink.",
    "",
    "`lora.verdict` judges whether this look is its own thing: `distinctive` if it is specific and " +
      "repeatable enough to be worth collecting, `generic` if it is just a competent photograph, " +
      "`borderline` in between. Say why in one sentence.",
    "",
    `Reply with ONLY this JSON object, no markdown fence and no commentary:\n${SHAPE}`,
  ].join("\n");
}

/**
 * The first turn: the image, plus whatever the user said about it.
 *
 * The steer is framed as a hint on purpose. A user who writes "90s" is often
 * right about the decade and wrong about the medium, and a model told that is
 * the answer stops looking.
 */
export function readUser(steer: string, imageDataUrl: string): Part[] {
  const hint = steer.trim()
    ? `The user offered a hint about this image: "${steer.trim()}". Treat it as a hint, not an answer — ` +
      "weigh it against what you see, and say so in a rival if you disagree with it."
    : "The user gave no hint. Read the image cold.";
  return [{ type: "text", text: hint }, { type: "image_url", image_url: { url: imageDataUrl } }];
}

/** The argument so far, newest last, trimmed to the most recent turns. */
export function argumentTurns(turns: ArgumentTurn[]): { role: "user" | "assistant"; content: string }[] {
  return turns.slice(-MAX_ARGUMENT_TURNS).map((t) => ({ role: t.role, content: t.text }));
}

/** Added when the user pushes back, so the model re-reads instead of restating. */
export function arguingSystem(): string {
  return [
    "The user disagrees with your read. They have seen it and are telling you where it is wrong.",
    "Take the correction seriously: they can see things about this image's origin that you cannot.",
    "Re-read the image against their objection — do not merely restate your evidence at them.",
    "If they are right, change the ladder. If you still believe your read, keep it and say what in the " +
      "image specifically rules out what they suggested.",
    "Return the COMPLETE JSON object again, every field filled, in the same shape as before.",
  ].join("\n");
}

/** One stricter retry, used only when the deepest rung came back as a label. */
export function stricterRetry(bad: string): string {
  return (
    `Your previous answer gave "${bad}" as the vibe. That is a label, not a read of this image. ` +
    `Replace it with at least ${MIN_VIBE_WORDS} words describing the specific treatment — the medium, ` +
    "the light, the palette, the finish — such that someone could reproduce the look without seeing " +
    "the picture. Return the complete JSON object again."
  );
}
