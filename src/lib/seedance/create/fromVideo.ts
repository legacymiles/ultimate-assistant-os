// ---------------------------------------------------------------------------
// Reading a style off a video the user uploaded.
//
// The owner's ask: drop in a video, have it work out what KIND of video it is
// and copy the style — both halves, because this app keeps them apart
// (taxonomy.ts): what the picture is made of (the look) and how it is cut (the
// director). A reader that returned one of them would only do half the job.
//
// Two rules shape everything here:
//
//  1. MEASURED, NOT GUESSED, AND FREE. The numbers come from the user's own
//     file in their own browser (`probe.client.ts`), the same promise the song
//     side already makes. No upload, no key, no cost. A listening model can add
//     a name for what it sees later; it is never what makes this work.
//
//  2. ONLY THE STYLE IS COPIED. Cuts, pace, grade and palette — never a frame
//     of the footage, never a shot, never a subject. This is the same line the
//     preset library draws around its references, and it is why this is a
//     feature rather than a copyright problem.
//
// The cut half does something better than nearest-neighbour: it finds the two
// directors whose rates BRACKET the measured one and solves the blend so the
// mix lands on the video's real cut rate. That is why this file and mix.ts are
// built together — a mix is the natural answer to "match this video", because
// no single preset sits exactly on an arbitrary number.
//
// Pure. No DOM, no fetch, no clock. The browser measuring lives next door.
// ---------------------------------------------------------------------------

import type { DirectorPreset } from "../presets/types";
import type { RenderingStyleId } from "../taxonomy";
import { RENDERING_STYLES } from "../taxonomy";
import { cutsPerMinute } from "./styles";
import type { MixSpec } from "./mix";

/** One sampled frame, reduced to the few numbers a style actually shows up in. */
export interface FrameStats {
  /** Seconds into the video. */
  t: number;
  /** Mean 0–1 brightness. */
  brightness: number;
  /** Mean 0–1 saturation. */
  saturation: number;
  /** Spread of brightness, 0–1. Low = flat/hazy, high = punchy. */
  contrast: number;
  /** Share of pixels sitting on a hard edge, 0–1. Ink and pixels are high. */
  edges: number;
  /** Distinct quantised colours, 0–1 of the sample. Flat cartoons are low. */
  colourCount: number;
  /** Warm minus cool, −1..1. */
  warmth: number;
}

/** What the browser measured. Everything downstream is derived from this. */
export interface VideoProbe {
  durationSec: number;
  /** Seconds at which the picture changed hard enough to be a cut. */
  cuts: number[];
  frames: FrameStats[];
  /** Share of the frame height that is black bar, 0–0.5. */
  letterbox: number;
  /** Mean frame-to-frame movement, 0–1. */
  motion: number;
}

export interface LookMatch {
  look: RenderingStyleId;
  /** 0–1. Honest: a photoreal clip and a cinematic one genuinely look alike. */
  confidence: number;
  /** Plain English, naming the measurement that decided it. */
  why: string;
}

export interface CutMatch {
  /** Ready to hand straight to `resolveMix`. */
  spec: MixSpec;
  cutsPerMinute: number;
  why: string;
}

export interface StyleFromVideo {
  lookMatch: LookMatch;
  cutMatch: CutMatch;
  /** The measured grade, kept on top of whichever look was closest. */
  grade: { brightness: number; saturation: number; contrast: number; warmth: number; letterbox: number };
  /** What to show the user before they accept any of it. */
  summary: string;
}

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const r2 = (n: number): number => Math.round(n * 100) / 100;
const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * How many cuts a minute the video actually runs at.
 *
 * Measured from the cut list, not from a tempo guess: a reference video's tempo
 * is not knowable from picture alone, and cuts-a-minute is the one pacing number
 * that does not need it.
 */
export function measuredCutsPerMinute(probe: VideoProbe): number {
  if (probe.durationSec <= 0) return 0;
  // Cuts bound shots; a video with n cuts in d seconds runs at n/d per second.
  return Math.round((probe.cuts.length / probe.durationSec) * 60);
}

/** The fingerprint each look is scored against. */
interface LookProfile {
  id: RenderingStyleId;
  saturation: number;
  contrast: number;
  edges: number;
  colourCount: number;
  /** How much this look's identity rests on edges/flatness vs tone. */
  weightGraphic: number;
}

// Measured-axis fingerprints. Deliberately coarse: these separate drawn from
// filmed from rendered, which is what a user means by "this kind of video".
// They do not pretend to tell anime from cartoon on colour alone — the
// confidence they return says so.
const PROFILES: LookProfile[] = [
  { id: "photoreal", saturation: 0.42, contrast: 0.5, edges: 0.18, colourCount: 0.82, weightGraphic: 0.3 },
  { id: "cinematic-realism", saturation: 0.34, contrast: 0.62, edges: 0.15, colourCount: 0.72, weightGraphic: 0.3 },
  { id: "3d-animation", saturation: 0.62, contrast: 0.45, edges: 0.14, colourCount: 0.7, weightGraphic: 0.45 },
  { id: "stylized-3d", saturation: 0.74, contrast: 0.52, edges: 0.26, colourCount: 0.5, weightGraphic: 0.6 },
  { id: "anime", saturation: 0.66, contrast: 0.5, edges: 0.44, colourCount: 0.34, weightGraphic: 0.75 },
  { id: "cartoon", saturation: 0.78, contrast: 0.46, edges: 0.52, colourCount: 0.22, weightGraphic: 0.8 },
  { id: "stick-figure", saturation: 0.06, contrast: 0.86, edges: 0.6, colourCount: 0.05, weightGraphic: 0.95 },
  { id: "claymation", saturation: 0.54, contrast: 0.44, edges: 0.2, colourCount: 0.62, weightGraphic: 0.4 },
  { id: "comic-book", saturation: 0.7, contrast: 0.72, edges: 0.62, colourCount: 0.2, weightGraphic: 0.85 },
  { id: "hand-drawn", saturation: 0.38, contrast: 0.4, edges: 0.48, colourCount: 0.36, weightGraphic: 0.7 },
  { id: "stop-motion", saturation: 0.5, contrast: 0.48, edges: 0.24, colourCount: 0.66, weightGraphic: 0.4 },
  { id: "pixel-art", saturation: 0.6, contrast: 0.6, edges: 0.78, colourCount: 0.12, weightGraphic: 0.95 },
  { id: "surreal-illustration", saturation: 0.58, contrast: 0.36, edges: 0.16, colourCount: 0.56, weightGraphic: 0.5 },
];

/** Average the sampled frames into one fingerprint for the whole video. */
export function averageFrames(frames: FrameStats[]): Omit<FrameStats, "t"> {
  return {
    brightness: r2(mean(frames.map((f) => f.brightness))),
    saturation: r2(mean(frames.map((f) => f.saturation))),
    contrast: r2(mean(frames.map((f) => f.contrast))),
    edges: r2(mean(frames.map((f) => f.edges))),
    colourCount: r2(mean(frames.map((f) => f.colourCount))),
    warmth: r2(mean(frames.map((f) => f.warmth))),
  };
}

/**
 * Which look the picture is made of.
 *
 * Confidence is the gap to the runner-up, not the raw distance: "how sure are
 * you it is this one rather than the next" is the question a user is actually
 * asking, and it is the honest one when two looks genuinely overlap.
 */
export function matchLook(probe: VideoProbe): LookMatch {
  const avg = averageFrames(probe.frames);
  if (!probe.frames.length) {
    return { look: "photoreal", confidence: 0, why: "No frames could be read, so this is a default rather than a reading." };
  }
  const scored = PROFILES.map((p) => {
    const graphic = Math.abs(avg.edges - p.edges) + Math.abs(avg.colourCount - p.colourCount);
    const tonal = Math.abs(avg.saturation - p.saturation) + Math.abs(avg.contrast - p.contrast);
    return { id: p.id, dist: graphic * p.weightGraphic + tonal * (1 - p.weightGraphic) };
  }).sort((x, y) => x.dist - y.dist);

  const [best, next] = scored;
  // A clear win separates by a lot; an overlap separates by almost nothing.
  const confidence = clamp01((next.dist - best.dist) / 0.25);
  const name = RENDERING_STYLES.find((s) => s.id === best.id)?.name ?? best.id;
  const runnerUp = RENDERING_STYLES.find((s) => s.id === next.id)?.name ?? next.id;
  const why =
    confidence >= 0.5
      ? `Reads as ${name}: ${Math.round(avg.edges * 100)}% of the picture sits on a hard edge and it holds ${Math.round(avg.colourCount * 100)}% of a full colour range.`
      : `Closest to ${name}, but ${runnerUp} is nearly as close — on colour and edges alone those two overlap. Worth checking.`;
  return { look: best.id, confidence: r2(confidence), why };
}

/**
 * Which director, or which two, cut like this.
 *
 * A single preset almost never sits on an arbitrary measured rate, so when the
 * video falls between two directors this returns BOTH and the blend that lands
 * the mix on the video's real pace. That is the honest answer, and it is the
 * same two-style object the picker already understands.
 */
export function matchCut(probe: VideoProbe, presets: DirectorPreset[], bpm = 120): CutMatch {
  const target = measuredCutsPerMinute(probe);
  if (!presets.length) {
    return { spec: { a: "", b: null, blend: 0 }, cutsPerMinute: target, why: "No editing styles available to match against." };
  }
  const rated = presets
    .map((p) => ({ p, rate: cutsPerMinute(p, bpm) }))
    .sort((x, y) => x.rate - y.rate);

  const slowest = rated[0];
  const fastest = rated[rated.length - 1];

  // Outside the library's range there is nothing to blend toward — the nearest
  // single style IS the answer, and saying so is better than a fake mix.
  if (target <= slowest.rate) {
    return {
      spec: { a: slowest.p.id, b: null, blend: 0 },
      cutsPerMinute: target,
      why: `About ${target} cuts a minute — slower than any single style here, so this is ${slowest.p.name}, the calmest one.`,
    };
  }
  if (target >= fastest.rate) {
    return {
      spec: { a: fastest.p.id, b: null, blend: 0 },
      cutsPerMinute: target,
      why: `About ${target} cuts a minute — faster than any single style here, so this is ${fastest.p.name}, the hardest-cutting one.`,
    };
  }

  // Find the pair that brackets the measured rate, then solve the blend.
  let lo = rated[0];
  let hi = rated[rated.length - 1];
  for (let i = 0; i < rated.length - 1; i++) {
    if (rated[i].rate <= target && rated[i + 1].rate >= target) {
      lo = rated[i];
      hi = rated[i + 1];
      break;
    }
  }
  if (lo.p.id === hi.p.id || hi.rate === lo.rate) {
    return {
      spec: { a: lo.p.id, b: null, blend: 0 },
      cutsPerMinute: target,
      why: `About ${target} cuts a minute, which is exactly ${lo.p.name}.`,
    };
  }
  const blend = clamp01((target - lo.rate) / (hi.rate - lo.rate));
  const pct = Math.round(blend * 100);
  return {
    spec: { a: lo.p.id, b: hi.p.id, blend: r2(blend) },
    cutsPerMinute: target,
    why: `About ${target} cuts a minute — between ${lo.p.name} (${lo.rate}) and ${hi.p.name} (${hi.rate}), so this is ${100 - pct}% ${lo.p.name} and ${pct}% ${hi.p.name}.`,
  };
}

/** How long the shots run, for the sentence the user reads. */
export function medianShotSeconds(probe: VideoProbe): number {
  if (probe.cuts.length < 2) return r2(probe.durationSec);
  const lens: number[] = [];
  for (let i = 1; i < probe.cuts.length; i++) lens.push(probe.cuts[i] - probe.cuts[i - 1]);
  lens.sort((a, b) => a - b);
  return r2(lens[Math.floor(lens.length / 2)]);
}

/** Read both halves of the style off one probe. */
export function readStyle(probe: VideoProbe, presets: DirectorPreset[], bpm = 120): StyleFromVideo {
  const lookMatch = matchLook(probe);
  const cutMatch = matchCut(probe, presets, bpm);
  const avg = averageFrames(probe.frames);
  const shot = medianShotSeconds(probe);
  const grade = {
    brightness: avg.brightness,
    saturation: avg.saturation,
    contrast: avg.contrast,
    warmth: avg.warmth,
    letterbox: r2(clamp01(probe.letterbox)),
  };
  const tone =
    grade.warmth > 0.12 ? "warm" : grade.warmth < -0.12 ? "cool" : "neutral";
  const summary = [
    `${probe.cuts.length} cuts in ${Math.round(probe.durationSec)}s — about ${cutMatch.cutsPerMinute} a minute, holding each shot around ${shot}s.`,
    `The grade is ${tone}, ${grade.saturation < 0.3 ? "desaturated" : grade.saturation > 0.6 ? "heavily saturated" : "normally saturated"}${grade.letterbox > 0.04 ? ", letterboxed" : ""}.`,
    lookMatch.why,
    cutMatch.why,
    "Only the style is copied — none of this video's footage is used.",
  ].join(" ");
  return { lookMatch, cutMatch, grade, summary };
}
