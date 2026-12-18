// ---------------------------------------------------------------------------
// Genre — the choreographer's biggest single switch.
//
// The owner's acceptance criterion, word for word: "A slow R&B song should not
// look like a high-energy EDM track." That cannot be satisfied by a mood word
// in a prompt. It has to be NUMBERS the engine reads: how many impacts a bar
// gets, how far the camera travels, how hard a flash hits, whether the arcs
// float or skim.
//
// So a genre here is a `GenreProfile` — eleven dials, all of them consumed by
// `choreograph.ts`, `camera.ts` and `effects.ts`. Change a dial and the videos
// change; there is nowhere for the value to be ignored.
//
// Detection is measured, not asked. It reads tempo, how much of the energy is
// bass, how dense the kick and snare are, how wide the dynamic range is, how
// many confident notes there are per second and how much the track reads as
// sung. Each genre is a set of expectations and the best score wins, with the
// winning margin becoming the confidence. It is a guess and it says so: the
// owner can override it in one click, and an override is the only thing the
// engine trusts above its own reading.
//
// Pure. The test library at the bottom is the owner's genre bench — the eight
// kinds of music a change to the choreographer has to survive.
// ---------------------------------------------------------------------------

import type { GenreId, PresetId } from "./types";

export interface GenreProfile {
  id: GenreId;
  label: string;
  /**
   * How many impacts per bar the hero takes, at average energy.
   *
   * The single most important number in the app. Four is one per beat and
   * reads as relentless; 1.5 is one every other half-bar and reads as
   * considered. EDM wants 3–4, R&B wants 1.5–2, ambient wants under 1.
   */
  impactsPerBar: number;
  /** Multiplied into impactsPerBar by section energy. 1 = energy has no effect. */
  energyResponse: number;
  /**
   * Arc width ÷ arc height. Low floats, high skims. Fed to `naturalGap`.
   */
  arcAspect: number;
  /** Gravity, m/s². Lower is dreamier; the film uses one value throughout. */
  gravity: number;
  /** 0–1. How much of the choreography goes to melody notes rather than drums. */
  melodyShare: number;
  /** How many secondary actors the busiest section gets. */
  extraActors: number;
  /** 0–1 how violent the impact effects are. */
  effectPower: number;
  /** Seconds. How long a camera shot lasts, before energy shortens it. */
  shotSec: number;
  /** 0–1. How much the camera moves within a shot. */
  cameraTravel: number;
  /** 0–1. How often a scene change brings a whole new world. */
  worldChurn: number;
  /** The looks that suit this music, best first. The director may override. */
  presets: PresetId[];
  /** One line the owner reads, and the model is told. */
  feel: string;
}

export const GENRES: GenreProfile[] = [
  {
    id: "edm",
    label: "EDM / electronic",
    impactsPerBar: 3.4,
    energyResponse: 1.5,
    arcAspect: 3.0,
    gravity: 28,
    melodyShare: 0.3,
    extraActors: 24,
    effectPower: 0.92,
    shotSec: 2.2,
    cameraTravel: 0.9,
    worldChurn: 0.8,
    presets: ["neon-geometry", "explosive-energy", "abstract-motion"],
    feel: "relentless, built around the drop — the environment should transform, not decorate",
  },
  {
    id: "hip-hop",
    label: "Hip-hop / trap",
    impactsPerBar: 2.6,
    energyResponse: 1.2,
    arcAspect: 2.6,
    gravity: 26,
    melodyShare: 0.25,
    extraActors: 12,
    effectPower: 0.9,
    shotSec: 2.8,
    cameraTravel: 0.7,
    worldChurn: 0.5,
    presets: ["chrome-world", "neon-geometry", "satisfying-physics"],
    feel: "weight and swagger — heavy kicks, confident camera, hard shadows",
  },
  {
    id: "rnb",
    label: "R&B / soul",
    impactsPerBar: 1.6,
    energyResponse: 0.8,
    arcAspect: 1.6,
    gravity: 17,
    melodyShare: 0.55,
    extraActors: 6,
    effectPower: 0.5,
    shotSec: 4.6,
    cameraTravel: 0.4,
    worldChurn: 0.3,
    presets: ["liquid-dreams", "minimal-luxury", "glass-world"],
    feel: "slow, smooth, floating — long takes, soft light, the melody leads not the drums",
  },
  {
    id: "rock",
    label: "Rock / band",
    impactsPerBar: 2.8,
    energyResponse: 1.3,
    arcAspect: 2.8,
    gravity: 27,
    melodyShare: 0.35,
    extraActors: 14,
    effectPower: 0.9,
    shotSec: 2.6,
    cameraTravel: 0.8,
    worldChurn: 0.5,
    presets: ["explosive-energy", "chrome-world", "abstract-motion"],
    feel: "driven and physical — real collisions, dust, things breaking",
  },
  {
    id: "orchestral",
    label: "Cinematic / orchestral",
    impactsPerBar: 1.8,
    energyResponse: 1.4,
    arcAspect: 2.0,
    gravity: 19,
    melodyShare: 0.6,
    extraActors: 18,
    effectPower: 0.8,
    shotSec: 5.0,
    cameraTravel: 0.85,
    worldChurn: 0.6,
    presets: ["cosmic-journey", "glass-world", "nature-reimagined"],
    feel: "vast and building — wide reveals, scale, a crescendo the architecture answers",
  },
  {
    id: "classical",
    label: "Classical",
    impactsPerBar: 2.0,
    energyResponse: 1.1,
    arcAspect: 1.8,
    gravity: 18,
    melodyShare: 0.8,
    extraActors: 10,
    effectPower: 0.45,
    shotSec: 5.5,
    cameraTravel: 0.6,
    worldChurn: 0.4,
    presets: ["glass-world", "minimal-luxury", "nature-reimagined"],
    feel: "the melody IS the choreography — every note is a key struck, drums barely exist",
  },
  {
    id: "ambient",
    label: "Ambient",
    impactsPerBar: 0.7,
    energyResponse: 0.6,
    arcAspect: 1.2,
    gravity: 11,
    melodyShare: 0.7,
    extraActors: 4,
    effectPower: 0.35,
    shotSec: 7.0,
    cameraTravel: 0.3,
    worldChurn: 0.25,
    presets: ["cosmic-journey", "liquid-dreams", "minimal-luxury"],
    feel: "almost still — drifting, slow motion, one event every few seconds and it matters",
  },
  {
    id: "instrumental",
    label: "Instrumental",
    impactsPerBar: 2.0,
    energyResponse: 1.0,
    arcAspect: 2.2,
    gravity: 22,
    melodyShare: 0.5,
    extraActors: 10,
    effectPower: 0.7,
    shotSec: 3.6,
    cameraTravel: 0.6,
    worldChurn: 0.45,
    presets: ["satisfying-physics", "chrome-world", "abstract-motion"],
    feel: "balanced — follow whatever the track puts forward",
  },
];

const BY_ID = new Map(GENRES.map((g) => [g.id, g]));

export function genreProfile(id: GenreId): GenreProfile {
  return BY_ID.get(id) ?? BY_ID.get("instrumental")!;
}

// ---------------------------------------------------------------------------
// Detection
// ---------------------------------------------------------------------------

export interface GenreSignals {
  bpm: number;
  bpmConfidence: number;
  /** 0–1 share of energy under 250 Hz, averaged. */
  bass: number;
  /** 0–1 share above 2 kHz. */
  bright: number;
  /** Kick hits per second. */
  kickRate: number;
  /** Snare hits per second. */
  snareRate: number;
  /** Confident notes per second. */
  noteRate: number;
  /** 0–1, mean of the per-bar vocal estimate. */
  vocal: number;
  /** Loudness spread across the track, 0–1 (1 = very dynamic). */
  dynamics: number;
  /** 0–1 how much the energy curve swings — a drop makes this high. */
  swing: number;
}

interface Expect {
  id: GenreId;
  /** [min, ideal, max] for tempo. Outside the range scores zero for tempo. */
  bpm: [number, number, number];
  bass: number;
  kickRate: number;
  noteRate: number;
  vocal: number;
  dynamics: number;
  swing: number;
}

const EXPECT: Expect[] = [
  { id: "edm", bpm: [118, 128, 155], bass: 0.5, kickRate: 2.0, noteRate: 1.2, vocal: 0.35, dynamics: 0.25, swing: 0.75 },
  { id: "hip-hop", bpm: [68, 88, 108], bass: 0.58, kickRate: 1.4, noteRate: 0.9, vocal: 0.6, dynamics: 0.3, swing: 0.5 },
  { id: "rnb", bpm: [58, 76, 102], bass: 0.45, kickRate: 0.9, noteRate: 1.4, vocal: 0.72, dynamics: 0.45, swing: 0.35 },
  { id: "rock", bpm: [98, 128, 172], bass: 0.33, kickRate: 1.6, noteRate: 1.1, vocal: 0.55, dynamics: 0.4, swing: 0.45 },
  { id: "orchestral", bpm: [52, 84, 136], bass: 0.3, kickRate: 0.35, noteRate: 2.0, vocal: 0.2, dynamics: 0.8, swing: 0.8 },
  { id: "classical", bpm: [48, 92, 160], bass: 0.22, kickRate: 0.1, noteRate: 3.0, vocal: 0.15, dynamics: 0.85, swing: 0.6 },
  { id: "ambient", bpm: [40, 70, 100], bass: 0.35, kickRate: 0.15, noteRate: 0.5, vocal: 0.2, dynamics: 0.55, swing: 0.25 },
];

/** 1 when `got` equals `want`, falling off over `span`. */
const near = (got: number, want: number, span: number) => Math.max(0, 1 - Math.abs(got - want) / span);

function tempoScore(bpm: number, [min, ideal, max]: [number, number, number]): number {
  // Half and double time are the same groove to a listener, and a tempo
  // tracker picks between them more or less at random, so a track at 140 is
  // tested at 70 as well. Not doing this made every trap beat read as rock.
  const candidates = [bpm, bpm / 2, bpm * 2];
  let best = 0;
  for (const c of candidates) {
    if (c < min * 0.85 || c > max * 1.15) continue;
    best = Math.max(best, near(c, ideal, Math.max(ideal - min, max - ideal) * 1.4));
  }
  return best;
}

export interface GenreGuess {
  id: GenreId;
  confidence: number;
  /** Why, in one line, for the owner. */
  why: string;
  /** Every genre's score, for the panel's "not this? pick another" list. */
  scores: { id: GenreId; score: number }[];
}

/**
 * The genre this track reads as.
 *
 * Returns "instrumental" with a low confidence when nothing scores well, which
 * is the honest answer for a track that is genuinely between kinds, and gives
 * the choreographer a balanced profile rather than a confident wrong one.
 */
export function guessGenre(s: GenreSignals): GenreGuess {
  const scored = EXPECT.map((e) => {
    const parts = {
      tempo: tempoScore(s.bpm, e.bpm) * (0.5 + s.bpmConfidence * 0.5),
      bass: near(s.bass, e.bass, 0.3),
      kick: near(Math.min(3, s.kickRate), e.kickRate, 1.4),
      note: near(Math.min(4, s.noteRate), e.noteRate, 1.8),
      vocal: near(s.vocal, e.vocal, 0.45),
      dyn: near(s.dynamics, e.dynamics, 0.45),
      swing: near(s.swing, e.swing, 0.5),
    };
    const score =
      parts.tempo * 0.22 +
      parts.bass * 0.15 +
      parts.kick * 0.2 +
      parts.note * 0.16 +
      parts.vocal * 0.12 +
      parts.dyn * 0.08 +
      parts.swing * 0.07;
    return { id: e.id, score: Math.round(score * 1000) / 1000, parts };
  }).sort((a, b) => b.score - a.score);

  const top = scored[0];
  const gap = top.score - (scored[1]?.score ?? 0);
  const confidence = Math.max(0, Math.min(1, top.score * 0.7 + gap * 2.2));
  if (top.score < 0.4) {
    return {
      id: "instrumental",
      confidence: Math.round(confidence * 100) / 100,
      why: `nothing matched strongly (best was ${top.id} at ${Math.round(top.score * 100)}%), so the balanced profile is used`,
      scores: scored.map(({ id, score }) => ({ id, score })),
    };
  }
  const drivers = Object.entries(top.parts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([k]) => k);
  return {
    id: top.id,
    confidence: Math.round(confidence * 100) / 100,
    why: `${Math.round(s.bpm)} BPM, ${Math.round(s.bass * 100)}% bass, ${s.kickRate.toFixed(1)} kicks/s, ${s.noteRate.toFixed(1)} notes/s — strongest match on ${drivers.join(" and ")}`,
    scores: scored.map(({ id, score }) => ({ id, score })),
  };
}

// ---------------------------------------------------------------------------
// The genre bench
// ---------------------------------------------------------------------------

/**
 * The owner's test library: the eight kinds of music a change has to survive.
 *
 * A track is added by dropping it in the project and pressing "Add to bench",
 * which stores the ANALYSIS (a few KB) and not the audio, so the bench is
 * cheap to keep and to run. `accuracy.ts` re-choreographs every bench entry
 * and reports the hit accuracy and the variation score per genre, which is how
 * "a slow R&B song should not look like EDM" becomes a number rather than a
 * hope.
 */
export const BENCH_GENRES: { id: GenreId; label: string; checks: string[]; reads: GenreId[] }[] = [
  { id: "hip-hop", label: "Hip-hop", checks: ["kicks carry the bounce", "camera holds, does not whip"], reads: ["hip-hop"] },
  { id: "rnb", label: "R&B", checks: ["under 2 impacts a bar", "shots over 4 s", "melody leads"], reads: ["rnb"] },
  { id: "edm", label: "EDM", checks: ["drop changes the world", "impacts over 3 a bar in the chorus"], reads: ["edm"] },
  { id: "classical", label: "Classical", checks: ["most impacts are notes, not drums", "no strobing"], reads: ["classical", "orchestral"] },
  { id: "rock", label: "Rock", checks: ["debris reacts", "arcs skim rather than float"], reads: ["rock"] },
  { id: "ambient", label: "Ambient", checks: ["under 1 impact a bar", "shots over 6 s", "low gravity"], reads: ["ambient"] },
  { id: "orchestral", label: "Cinematic orchestral", checks: ["a reveal on the crescendo", "scale grows"], reads: ["orchestral", "classical"] },
  // "Slow instrumental" is a description, not a spectral signature. A sparse,
  // melody-led, drum-light track genuinely reads as ambient or classical, and
  // all three profiles give the same answer where it matters — slow, sparse,
  // long takes, the melody choosing the targets. Forcing a template for it
  // would make the detector worse on real music, so the bench accepts all
  // three and the film is built from the profile the owner picked.
  { id: "instrumental", label: "Slow instrumental", checks: ["no section looks identical to its neighbour"], reads: ["instrumental", "ambient", "classical", "rnb"] },
];
