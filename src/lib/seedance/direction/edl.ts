// ---------------------------------------------------------------------------
// The edit decision list — the film as an editor holds it.
//
// Generation makes COVERAGE: one 4–15 s clip per slot of the score, because that
// is what the GPU can make. The EDL is the cut made FROM that coverage, and it is
// a different timeline on purpose — a drop can cut every half-second and a bridge
// can hold for twelve, and neither is a length the generator can be asked for.
//
// Nothing in here is pixels. Every event points at a slice of a slot
// (`slot`, `inSec`) and says what happens to that slice; the bridge's edit
// renderer (tools/studio-bridge/edit.mjs) turns it into ffmpeg. Source clips are
// never altered, so the same EDL re-renders in a minute after any change, and the
// same EDL with stand-in cards instead of clips is the free animatic.
//
// Times: `atSec` / `durSec` are on the SONG's clock. `inSec` is seconds into the
// slot's own clip. Effect windows (`fromSec`/`toSec`) are relative to the start
// of the event they sit on.
// ---------------------------------------------------------------------------

import type { FilmColour } from "../vfx/colour";
import type { AspectRatio } from "@/lib/studio/storyboard";
import type { CompositionId, RenderingStyleId } from "../taxonomy";

export const EDL_VERSION = 1;
export const EDL_FPS = 24;
/** Photosensitive-safety ceiling: flashes in any one-second window. */
export const MAX_FLASHES_PER_SEC = 3;

/** One technique applied with a strength, optionally only for part of an event. */
export interface FxUse {
  id: string;
  /** 0–1. The renderer maps this onto the technique's own range. */
  intensity: number;
  /** Relative to the event start; absent = the whole event. */
  fromSec?: number;
  toSec?: number;
}

export type Speed =
  | { kind: "constant"; rate: number }
  /** Rate changes linearly from `from` to `to` across the event. */
  | { kind: "ramp"; from: number; to: number };

export interface Transition {
  /** A transition-category technique id ("dissolve", "whip-pan"…). Never "hard-cut". */
  id: string;
  durSec: number;
}

/** A second picture inside this event: a double exposure or a split screen. */
export interface Layer {
  mode: "double-exposure" | "split-screen" | "triptych";
  /** The other slot(s) and where in them to start. */
  slots: { slot: number; inSec: number }[];
  /** Double exposure only, 0–1. */
  opacity?: number;
}

/**
 * Motion is written as event FIELDS (`speed`, `reverse`, `stutter`,
 * `freezeSec`), never as fx ids — the director writes fields, and the renderer
 * treats a motion fx id only as a fallback for a missing field.
 */
export interface EdlEvent {
  id: string;
  /** Where the event starts on the song. Events tile the film exactly. */
  atSec: number;
  durSec: number;
  /** Index into the coverage (the score's placed shots). */
  slot: number;
  /** Seconds into that slot's clip. */
  inSec: number;
  speed?: Speed;
  reverse?: boolean;
  /** Repeat a slice from the event's start: a skipping-record stutter. */
  stutter?: { sliceSec: number; repeats: number };
  /** Hold the last frame for this many seconds at the end of the event. */
  freezeSec?: number;
  /** Per-event camera, motion and VFX treatments. */
  fx: FxUse[];
  layer?: Layer;
  /** How this event arrives from the one before. Absent = hard cut. */
  transitionIn?: Transition;
  /** Compositor effects on this shot, and the two-shot effect that joins it to the one before. */
  vfx?: VfxUse[];
  vfxIn?: { id: string; technique: string; intensity: number };
  composition: CompositionId;
  /** Set on a cutaway: the slot whose picture it covers, so the original can come back. */
  covers?: number;
  /** What in the music put this event here. Shown on the board; never empty. */
  reason: string;
}

/**
 * One effect the PC's compositor lays into this shot (tools/studio-bridge/vfx).
 * Unlike `fx` above, which are ffmpeg filters over the whole frame, these know
 * where the performer, the lights and the camera are. Written by vfx/plan.ts.
 */
export interface VfxUse {
  /** The effect the compositor runs. */
  id: string;
  /** The technique it belongs to (vfx/techniques.ts), for the receipt. */
  technique: string;
  intensity: number;
  /** Seconds into the event. */
  fromSec: number;
  toSec: number;
  params?: Record<string, string | number | boolean>;
  /** Index of another event whose picture this one shows (a memory, a tear). */
  with?: number;
}

/** A finishing layer over a stretch of the film (grain, leak, letterbox…). */
export interface OverlayUse extends FxUse {
  /** Song clock. */
  fromSec: number;
  toSec: number;
}

/** A grade over a stretch of the film. The first entry covers the whole film. */
export interface GradeUse {
  fromSec: number;
  toSec: number;
  /** Grade-category technique ids, applied in order, each with an intensity. */
  stack: FxUse[];
}

export interface TextLayer {
  id: string;
  style: "lyric-line" | "word-pop" | "title-card" | "kinetic-slide";
  text: string;
  /** Song clock. */
  fromSec: number;
  toSec: number;
  /** word-pop: when each word lands, song clock. */
  words?: { atSec: number; text: string }[];
  position: "lower" | "center" | "upper";
}

export interface Edl {
  version: typeof EDL_VERSION;
  title: string;
  durationSec: number;
  aspectRatio: AspectRatio;
  fps: number;
  presetId: string;
  presetVersion: number;
  renderingStyle: RenderingStyleId;
  /** What the director's choices were seeded with, so a re-run is reproducible. */
  seed: number;
  events: EdlEvent[];
  grades: GradeUse[];
  overlays: OverlayUse[];
  text: TextLayer[];
  /** One colour for the whole film (vfx/colour.ts). Absent = the cut as its style grades it. */
  colour?: FilmColour;
}

/** Coverage the EDL cuts from — what a slot is and how long its clip runs. */
export interface CoverageSlot {
  index: number;
  title: string;
  startSec: number;
  durSec: number;
  composition: CompositionId;
}

/** Where every event ends. */
export const endOf = (e: EdlEvent): number => e.atSec + e.durSec;

/**
 * Seconds of SOURCE an event consumes. A ramp eats the average of its two rates;
 * a freeze and a stutter's repeats eat nothing extra.
 */
export function sourceSec(e: EdlEvent): number {
  const moving = Math.max(0, e.durSec - (e.freezeSec ?? 0));
  const stutterHeld = e.stutter ? e.stutter.sliceSec * Math.max(0, e.stutter.repeats - 1) : 0;
  const played = Math.max(0, moving - stutterHeld);
  const rate = !e.speed ? 1 : e.speed.kind === "constant" ? e.speed.rate : (e.speed.from + e.speed.to) / 2;
  // `played` already includes the stutter's one real slice (the repeats were
  // taken out above), so nothing is added back.
  return played * rate;
}

export interface EdlProblem {
  kind: "error" | "warn";
  event: string | null;
  text: string;
}

/**
 * Structural validity — the things that would make the renderer produce a film
 * out of sync with its song. Taste lives in qc.ts; this is arithmetic.
 */
export function validateEdl(edl: Edl, coverage: CoverageSlot[]): EdlProblem[] {
  const out: EdlProblem[] = [];
  let at = 0;
  for (const e of edl.events) {
    if (Math.abs(e.atSec - at) > 0.002) {
      out.push({ kind: "error", event: e.id, text: `Starts at ${e.atSec.toFixed(3)}s but the previous event ends at ${at.toFixed(3)}s.` });
    }
    if (e.durSec < 1 / edl.fps) out.push({ kind: "error", event: e.id, text: "Shorter than one frame." });
    const slot = coverage[e.slot];
    if (!slot) {
      out.push({ kind: "error", event: e.id, text: `Points at slot ${e.slot + 1}, which does not exist.` });
    } else if (e.inSec + sourceSec(e) > slot.durSec + 0.05) {
      out.push({
        kind: "warn",
        event: e.id,
        text: `Needs ${(e.inSec + sourceSec(e)).toFixed(2)}s of a ${slot.durSec.toFixed(2)}s clip; the renderer will hold the last frame.`,
      });
    }
    if (e.transitionIn && e.transitionIn.durSec > Math.min(e.durSec, 1.5)) {
      out.push({ kind: "warn", event: e.id, text: "Transition longer than the event it opens." });
    }
    at = endOf(e);
  }
  if (Math.abs(at - edl.durationSec) > 0.05) {
    out.push({ kind: "error", event: null, text: `The cut runs ${at.toFixed(2)}s against a ${edl.durationSec.toFixed(2)}s song.` });
  }
  return out;
}
