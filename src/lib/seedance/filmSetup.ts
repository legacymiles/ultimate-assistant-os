// ---------------------------------------------------------------------------
// Film setup — the two rails the Create screen already asks for, carried into
// the Director as part of the reel.
//
// The owner's words: "make sure to add the 'how it looks' and 'how its cut'
// style options to the film setup in the director tab… film setup stays the
// same from original prompt unless users change anything in it with their
// prompt."
//
// So they behave exactly like the camera deck does: the REEL holds the answer,
// every prompt on the timeline inherits it, and a prompt that sets its own wins
// for that moment only. That is one rule for every rail, which is why a block
// can be read without opening the reel: whatever it does not say, it inherited.
//
// Why these are not cinema rails: a cinema rail is a sentence handed to the
// video model. "How it looks" is one too, but "how it's cut" is not — it is an
// editing philosophy that decides shot LENGTHS, and lengths are geometry, not
// prose. Keeping them here means the cut can steer the timeline without ever
// leaking an edit instruction into a generation prompt.
//
// Pure. Everything here is tested rather than eyeballed.
// ---------------------------------------------------------------------------

import type { DirectorPreset } from "./presets/types";
import { RENDERING_STYLES, type RenderingStyleId } from "./taxonomy";
import { LOOKS, cutLine, cutsPerMinute } from "./create/styles";
import { resolveMix, specOf } from "./create/mix";
import type { Reel, VideoPrompt } from "./types";

/** The two rails, as a reel or a block holds them. Unset = inherited. */
export interface FilmSetup {
  /** What the picture IS. A rendering style id. */
  look?: RenderingStyleId;
  /** How it is cut. A director-preset id, or a `mix:a+b@pct` id. */
  cut?: string;
}

/** A block's own answers win; the reel fills in everything it left alone. */
export function mergedSetup(reel: FilmSetup, block: FilmSetup): FilmSetup {
  return {
    look: block.look ?? reel.look,
    cut: block.cut ?? reel.cut,
  };
}

/** Which of the two this block is answering for itself — the badge on the block. */
export function setupOverrides(block: FilmSetup): number {
  return (block.look ? 1 : 0) + (block.cut ? 1 : 0);
}

/** True when this block is saying something the reel did not. */
export const overridesSetup = (block: FilmSetup): boolean => setupOverrides(block) > 0;

export const isLookId = (id: string): id is RenderingStyleId =>
  RENDERING_STYLES.some((s) => s.id === id);

/** The look's own name, for a label. Null when nothing is chosen. */
export function lookName(look: string | undefined): string | null {
  if (!look) return null;
  return LOOKS.find((l) => l.id === look)?.name ?? null;
}

/** The one plain line under "How it looks" — never the generator vocabulary. */
export function lookPlain(look: string | undefined): string | null {
  if (!look) return null;
  return LOOKS.find((l) => l.id === look)?.plain ?? null;
}

/** What the video model is told about the picture. Null when nothing is chosen. */
export function lookPrompt(look: string | undefined): string | null {
  if (!look) return null;
  return RENDERING_STYLES.find((s) => s.id === look)?.prompt ?? null;
}

/**
 * The preset behind a cut id, mixes included.
 *
 * A mix is not a preset in the library — it is two of them blended at a ratio,
 * carried as its own id so an exact blend survives a reload. Resolving it here
 * means every caller treats "a style" and "a mix of two styles" the same way.
 */
export function cutPreset(cut: string | undefined, presets: DirectorPreset[]): DirectorPreset | null {
  if (!cut) return null;
  return resolveMix(specOf(cut), presets);
}

/** The cut's name — "Larger Than Life", or "Larger Than Life × Raw Kinetic". */
export function cutName(cut: string | undefined, presets: DirectorPreset[]): string | null {
  return cutPreset(cut, presets)?.name ?? null;
}

/**
 * How the cut reads, measured against the song that was actually dropped.
 *
 * The bpm is passed in rather than guessed so the sentence changes with the
 * track: "holds a shot about 4s" is a fact about THIS song, and a fixed number
 * would be a lie on the next one.
 */
export function cutPlain(cut: string | undefined, presets: DirectorPreset[], bpm: number): string | null {
  const preset = cutPreset(cut, presets);
  if (!preset) return null;
  return cutLine(preset, bpm);
}

/** Cuts a minute for this cut at this tempo — the one-glance number. */
export function cutRate(cut: string | undefined, presets: DirectorPreset[], bpm: number): number {
  const preset = cutPreset(cut, presets);
  return preset ? cutsPerMinute(preset, bpm) : 0;
}

/**
 * How long one shot wants to hold, in seconds, at this tempo.
 *
 * This is the cut rail's one piece of geometry: it is what a new block is made
 * at, so choosing a faster style actually produces faster cutting instead of
 * only describing it. Null when no cut is chosen — the caller keeps its own
 * default rather than being handed a made-up number.
 */
export function cutHoldSec(cut: string | undefined, presets: DirectorPreset[], bpm: number): number | null {
  const rate = cutRate(cut, presets, bpm);
  if (!rate) return null;
  return Math.round((60 / rate) * 10) / 10;
}

/** Reel + block, read as the two lines the stage and the sheet both show. */
export function setupSummary(
  setup: FilmSetup,
  presets: DirectorPreset[],
  bpm: number,
): { look: string; cut: string } {
  return {
    look: lookName(setup.look) ?? "Director's choice",
    cut: cutName(setup.cut, presets) ?? "Director's choice",
    // Deliberately NOT "Auto": the Create screen calls an unset style the
    // director's choice, and one app must not have two names for one state.
  };
}

/** The reel's half of a merge, as a plain FilmSetup. */
export const reelSetup = (reel: Pick<Reel, "look" | "cut">): FilmSetup => ({
  look: reel.look,
  cut: reel.cut,
});

/** A block's half of a merge, as a plain FilmSetup. */
export const blockSetup = (block: Pick<VideoPrompt, "look" | "cut">): FilmSetup => ({
  look: block.look,
  cut: block.cut,
});

/** The setup a shot actually renders with. */
export function setupFor(
  reel: Pick<Reel, "look" | "cut">,
  block: Pick<VideoPrompt, "look" | "cut">,
): FilmSetup {
  return mergedSetup(reelSetup(reel), blockSetup(block));
}

/**
 * Setting a rail back to "inherit" has to remove the key, not blank it.
 *
 * `{ look: undefined }` and `{}` read the same in TypeScript but not through
 * JSON: the first survives a round-trip as an explicit null and then looks like
 * an override of nothing, which is how a block ends up refusing to inherit.
 */
export function withRail(setup: FilmSetup, rail: keyof FilmSetup, value: string | null): FilmSetup {
  const next: FilmSetup = { ...setup };
  if (value === null) delete next[rail];
  else if (rail === "look") next.look = value as RenderingStyleId;
  else next.cut = value;
  return next;
}
