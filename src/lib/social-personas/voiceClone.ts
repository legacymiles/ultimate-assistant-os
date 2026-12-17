// ---------------------------------------------------------------------------
// Making this channel's voice — on the owner's PC, free, from their own notes.
//
// The hub cannot clone a voice and does not pretend to. Cloning runs on the
// owner's machine with their own GPU (the same route every other heavy job here
// takes: a request in In Queue, worked by Claude Code, completed when the file
// exists). This module is the part that can be reasoned about and tested: is
// there enough to clone from, was permission given, and what exactly should the
// PC be told to do.
//
// PERMISSION IS NOT A FORMALITY. A voice is a person. A note only counts as
// clone material when it was marked `clone-source`, which is the owner saying
// "this voice may be copied" — a `reference` note is for listening to, and a
// clone built from one would be a copy nobody agreed to. That is why
// `cloneReadiness` counts only clone-source notes and says so by name.
// ---------------------------------------------------------------------------

import type { Persona, PersonaAsset } from "./types";

/**
 * How much audio a usable clone needs, in seconds.
 *
 * Local models (AuK, the voice half of Music Creator) do a passable job from
 * about half a minute and a good one from a couple of minutes. Below the floor
 * the result sounds like the person with a cold, which is worse than no voice
 * at all because it gets used by mistake.
 */
export const CLONE_FLOOR_SECONDS = 30;
export const CLONE_GOOD_SECONDS = 120;

export type CloneState = "none" | "not-allowed" | "too-little" | "ready" | "asked" | "made";

export interface CloneReadiness {
  state: CloneState;
  /** Seconds of clone-source audio on file. */
  seconds: number;
  sources: PersonaAsset[];
  /** What the owner should do next, in their own words. */
  reading: string;
}

const secondsOf = (a: PersonaAsset): number => {
  const d = a.meta?.seconds ?? a.meta?.duration;
  return typeof d === "number" && Number.isFinite(d) && d > 0 ? d : 0;
};

/** Is this channel's voice makeable yet, and if not, what is missing. */
export function cloneReadiness(assets: PersonaAsset[], asked = false): CloneReadiness {
  const made = assets.find((a) => a.use === "clone");
  const sources = assets.filter((a) => a.use === "clone-source" && a.storageKey);
  const notes = assets.filter((a) => (a.kind === "voice" || a.kind === "audio") && a.storageKey);
  const seconds = Math.round(sources.reduce((n, a) => n + secondsOf(a), 0));

  if (made) {
    return { state: "made", seconds, sources, reading: `${made.name || "This channel's voice"} is ready — posts can be read in it.` };
  }
  if (asked) {
    return { state: "asked", seconds, sources, reading: "Your PC has the job. The voice shows up here when it has been made." };
  }
  if (!notes.length) {
    return { state: "none", seconds, sources, reading: "Record or upload a voice note first — a minute of talking is plenty." };
  }
  if (!sources.length) {
    return {
      state: "not-allowed",
      seconds,
      sources,
      reading: `There ${notes.length === 1 ? "is a voice note" : `are ${notes.length} voice notes`} on file, but none is marked as allowed to clone from. Mark one "may be cloned" and it can be made.`,
    };
  }
  // A note with no measured length still counts as material; only an explicit
  // measurement under the floor is treated as too little, because refusing on a
  // missing number would block a note that is actually two minutes long.
  const measured = sources.filter((a) => secondsOf(a) > 0);
  if (measured.length === sources.length && seconds < CLONE_FLOOR_SECONDS) {
    return {
      state: "too-little",
      seconds,
      sources,
      reading: `There ${seconds === 1 ? "is 1 second" : `are ${seconds} seconds`} of clonable audio. ${CLONE_FLOOR_SECONDS} is the least that sounds like the person — add another note.`,
    };
  }
  const good = seconds === 0 || seconds >= CLONE_GOOD_SECONDS;
  return {
    state: "ready",
    seconds,
    sources,
    reading: good
      ? `Ready to make, from ${sources.length} note${sources.length === 1 ? "" : "s"}.`
      : `Ready to make, from ${seconds} seconds. Past ${CLONE_GOOD_SECONDS} it sounds noticeably closer.`,
  };
}

/**
 * What the PC is told to do.
 *
 * Written as a request a person could follow, with the storage keys spelled
 * out, because the thing reading it is Claude Code on the owner's machine and a
 * brief it has to guess at is a brief that comes back wrong.
 */
export function cloneBrief(persona: Persona, readiness: CloneReadiness): string {
  const lines = [
    `Make a voice for the channel "${persona.name}" in Content Creator Studio.`,
    "",
    `Clone from ${readiness.sources.length} voice note${readiness.sources.length === 1 ? "" : "s"} the owner marked as allowed to clone (bucket persona-voice):`,
    ...readiness.sources.map((a) => `  - ${a.storageKey}${a.name ? `  (${a.name})` : ""}${secondsOf(a) ? `  ~${Math.round(secondsOf(a))}s` : ""}`),
    "",
    "Do it LOCALLY and free — the AuK voice cloning in Music Creator, or Phonon.",
    "Never ElevenLabs or any paid voice service; the owner has not asked for one.",
    "",
    "When it is made:",
    "  1. Put the model (or its reference audio bundle) where Music Creator keeps voices.",
    `  2. Save it against this channel as an asset with use "clone", kind "voice",`,
    `     name "${persona.name}'s voice", and meta.builtFrom listing the keys above.`,
    "  3. Say in one line how it sounds, and what would make it better.",
    "",
    "If the notes are too short or too noisy to clone well, SAY SO and stop —",
    "a voice that sounds nearly right is worse than none, because it gets used.",
  ];
  return lines.join("\n");
}

/** The folder this request belongs in. */
export const CLONE_FOLDER = "app:personas-studio";
