// ---------------------------------------------------------------------------
// The world film — pitch is a place, time is a moment.
//
// This is the reference's technique (Polyfjord's "Melody Visualization
// Experiment"), generalised to any world: a note's PITCH decides where it
// lands — a line of the staff, a cloud's height, a key on the keyboard, a
// puddle across the street — and its TIME decides when. Every cast member is a
// voice of the song (melody, bass, kick, snare, hats), and every flight between
// two landings is solved backwards in closed form by `solver.arcTo`, so a body
// is exactly on its target at exactly its note. Nothing is simulated, so
// nothing can drift.
//
// The world travels along +x at a steady speed (the song scrolls past like a
// score), so a world can turn into another one mid-song just by changing what
// is built further along x — the reference's paper becoming a Tetris well.
//
// Pure. No THREE, no DOM. The renderer reads only this.
// ---------------------------------------------------------------------------

import { arcAt, arcTo, flightAt, G, rng, v3 } from "../solver";
import type { Arc, MotionEvent, MusicAnalysis, Vec3 } from "../types";
import type { Concept, WorldKind } from "./grammar";
import { fingerprint, PALETTES } from "./grammar";
import { applySplits, planMoments, type Moment } from "./moments";
import { materialFor, type ContactMaterial } from "./sound/material";

export type { ContactMaterial } from "./sound/material";

export type VoiceId = "melody" | "bass" | "kick" | "snare" | "hats";
export const VOICES: VoiceId[] = ["melody", "bass", "kick", "snare", "hats"];

export interface Landing {
  id: string;
  /** Index into `VOICES`; also the flight it belongs to (chord fans use the melody's). */
  voice: number;
  atSec: number;
  midi: number;
  /** 0–1. */
  strength: number;
  pos: Vec3;
  world: WorldKind;
  /** A chord tone landed by a short-lived fan body (the reference's parallel trails). */
  chordTone?: boolean;
  /** Draw a sharp next to it on the score. */
  sharp?: boolean;
  /** What the contact sounds like — read by the sound lane (glass tink, metal bar, water plip…). */
  material: ContactMaterial;
  /** Landed by a body that split off at a `split` moment (one of the many). */
  split?: boolean;
}

/**
 * A stretch of a flight that is NOT a free parabola: the body rolls along a
 * glass tube, corkscrews down a spiral ramp, or swirls round a coin funnel.
 * `pts` are the contact points (the bottom of the body), sampled along the
 * rail; `cum[i]` is the parameter of `pts[i]` in 0–1 (arc length for tubes and
 * spirals, time for the funnel). At time τ ∈ [0,1] through the segment the body
 * is at parameter `roll(τ)` — gravity speeding it up — so it always arrives at
 * the rail's end at `t1`, exactly.
 */
export interface RailSeg {
  /** glide: rolls straight over the bars (a xylophone run) · tube: a glass tube · spiral: a corkscrew ramp · funnel: a coin funnel. */
  kind: "glide" | "tube" | "spiral" | "funnel";
  t0: number;
  t1: number;
  pts: number[];
  cum: number[];
  /** How the body speeds up along the rail: 0 = steady, 1 = all acceleration. */
  accel: number;
  /** A funnel's shape, for the world to draw the very surface the body swirls on. */
  funnel?: { cx: number; cy: number; cz: number; rTop: number; rBottom: number; depth: number };
}

export type PathSeg = { kind: "arc"; arc: Arc } | RailSeg;

/** A rail with who rides it — the marble machine draws a glass tube along every one. */
export interface Rail extends RailSeg {
  id: string;
  voice: number;
}

export interface CastFlight {
  id: string;
  voice: number;
  color: string;
  arcs: Arc[];
  /** When it first appears and when it has gone. */
  enterSec: number;
  exitSec: number;
  /** A fan body: lives for one arc only, thinner, fades on landing. */
  fan?: boolean;
  /**
   * The path the body REALLY travels when it is not only hopping: free arcs
   * and rails, contiguous in time. Absent = the arcs are the path. Either way
   * the body is on every landing at its note — `bodyAt` is what the renderer
   * draws and what `landingAccuracy` measures.
   */
  path?: PathSeg[];
  /** A body that split off at a `split` moment; several flights share one `group` when it lands more than once. */
  split?: boolean;
  group?: string;
}

export interface WorldAct {
  world: WorldKind;
  startSec: number;
  endSec: number;
  x0: number;
  x1: number;
}

export interface FilmSection {
  startSec: number;
  endSec: number;
  label: string;
  arousal: number;
}

export interface WorldFilm {
  version: 1;
  concept: Concept;
  durationSec: number;
  /** World units per second along +x. */
  speed: number;
  acts: WorldAct[];
  landings: Landing[];
  flights: CastFlight[];
  sections: FilmSection[];
  /** Beat times, for gentle world pulses that never stand in for a landing. */
  beats: number[];
  /** The camera's focus along x, sampled every `focusStep` s and smoothed — no jitter. */
  focus: number[];
  focusStep: number;
  /** The surprises: split, slow-motion orbit, chain cascade, gravity flip, macro, shatter… (`moments.ts`). */
  moments: Moment[];
  /** Every rail a body rides (tubes, spirals, funnels) — the marble machine builds glass around them. */
  rails: Rail[];
}

// ---------------------------------------------------------------------------
// Placement — where each pitch lives in each world
// ---------------------------------------------------------------------------

const DIATONIC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const SHARP = [false, true, false, true, false, false, true, false, true, false, true, false];

/** Diatonic staff step: C4 = 28. One step = one line-or-space. */
export function staffStep(midi: number): number {
  const m = Math.round(midi);
  return Math.floor(m / 12) * 7 + DIATONIC[((m % 12) + 12) % 12];
}
export const isSharp = (midi: number) => SHARP[((Math.round(midi) % 12) + 12) % 12];

/** Half the gap between two staff lines, in world units. */
export const STAFF_HALF = 0.085;
/** The treble staff's middle line (B4) and the bass staff's (D3), as z. */
export const TREBLE_Z = -0.55;
export const BASS_Z = 0.75;

/** White-key index, so black keys sit between white ones. */
export function whiteIndex(midi: number): number {
  const m = Math.round(midi);
  return Math.floor(m / 12) * 7 + DIATONIC[((m % 12) + 12) % 12];
}
export const KEY_W = 0.46;

/** How high the cast flies between landings, per world. Keeps long gaps graceful. */
const MAX_APEX: Record<WorldKind, number> = { score: 0.75, clouds: 1.8, puddles: 1.25, keyboard: 2.2, blocks: 1.1, "marble-machine": 0.85 };

/** The marble machine: one lane (its own run of tubes and bars) per voice, this far apart in z. */
export const MACHINE_LANE = 2.7;
/** A bar's top for a pitch: higher notes sit a little higher, like a stepped xylophone. */
export function machineBarY(midi: number): number {
  // (A bar's length is graded the same way: see `machineBarLength`.)
  return Math.max(0.28, Math.min(1.5, 0.62 + (midi - 62) * 0.03));
}

export function placeOn(world: WorldKind, o: { midi: number; voice: number; count: number; x: number; trebleVoice: boolean }): Vec3 {
  const lane = o.voice - (o.count - 1) / 2;
  switch (world) {
    case "score": {
      const mid = o.trebleVoice ? staffStep(71) : staffStep(50);
      const z0 = o.trebleVoice ? TREBLE_Z : BASS_Z;
      const step = Math.max(-9, Math.min(9, staffStep(o.midi) - mid));
      return v3(o.x, 0.045, z0 - step * STAFF_HALF);
    }
    case "clouds":
      return v3(o.x, Math.max(0.6, Math.min(9, 1.4 + (o.midi - 48) * 0.17)), lane * 2.4);
    case "puddles": {
      const pc = ((Math.round(o.midi) % 12) + 12) % 12;
      return v3(o.x, 0.02, (pc - 5.5) * 0.32 + lane * 1.3);
    }
    case "keyboard":
      // White keys' tops at 0.34, black keys raised to 0.46 and set between their two whites.
      return v3(o.x, isSharp(o.midi) ? 0.46 : 0.34, -(whiteIndex(o.midi) - whiteIndex(60)) * KEY_W + (isSharp(o.midi) ? -KEY_W / 2 : 0));
    case "blocks": {
      const col = ((Math.round(o.midi) % 10) + 10) % 10;
      const tier = Math.floor((((Math.round(o.midi) / 12) % 3) + 3) % 3);
      return v3(o.x, 0.6 + tier * 0.6, (col - 4.5) * 0.62);
    }
    case "marble-machine":
      // Each lane is one straight row of bars on two rails, like a real
      // glockenspiel: pitch sets the bar's height (and, in the renderer, its
      // length), never its place across the lane — order is what mesmerizes.
      return v3(o.x, machineBarY(o.midi), lane * MACHINE_LANE);
  }
}

/** A tuned bar's length across its lane: long and low for the bass, short and high for the treble. */
export function machineBarLength(midi: number): number {
  return Math.max(0.26, Math.min(0.66, 0.66 - (midi - 45) * 0.0105));
}

/** The bar a marble-machine note rings: metal and wood alternate up the scale, like a real mallet set. */
export function machineBarMaterial(midi: number): ContactMaterial {
  return whiteIndex(midi) % 2 ? "wood" : "metal";
}

/** The sound of a landing: what lands × where (the machine's bars alternate metal and wood). */
export function contactMaterial(cast: Concept["cast"], world: WorldKind, midi: number): ContactMaterial {
  if (world === "marble-machine" && (cast === "marble" || cast === "comet")) return machineBarMaterial(midi);
  return materialFor(cast, world);
}

// ---------------------------------------------------------------------------
// Voices — which part of the music each cast member answers to
// ---------------------------------------------------------------------------

interface VoiceNote {
  atSec: number;
  midi: number;
  strength: number;
}

const MIN_GAP: Record<VoiceId, number> = { melody: 0.13, bass: 0.2, kick: 0.22, snare: 0.22, hats: 0.24 };

/** The chord root (pitch class) sounding at t, or the key's tonic. */
function rootAt(a: MusicAnalysis, t: number): number {
  for (const c of a.chords) if (t >= c.atSec && t < c.endSec) return c.root;
  const tonic = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"].indexOf((a.key || "C").split(" ")[0].replace("b", "#"));
  return tonic < 0 ? 0 : tonic;
}

/** Keep the stronger of two events closer than `gap`. */
function thin(xs: VoiceNote[], gap: number): VoiceNote[] {
  const sorted = [...xs].sort((p, q) => p.atSec - q.atSec);
  const out: VoiceNote[] = [];
  for (const n of sorted) {
    const last = out[out.length - 1];
    if (last && n.atSec - last.atSec < gap) {
      if (n.strength > last.strength) out[out.length - 1] = n;
      continue;
    }
    out.push(n);
  }
  return out;
}

function eventsOf(a: MusicAnalysis, kind: MotionEvent["kind"]): MotionEvent[] {
  return a.events.filter((e) => e.kind === kind);
}

/** Every voice's notes, measured from the song. Falls back gracefully when pitch is missing. */
export function voicesOf(a: MusicAnalysis): Record<VoiceId, VoiceNote[]> {
  const chordTone = (t: number, octave: number, degree: number) => {
    const root = rootAt(a, t);
    const minor = a.chords.find((c) => t >= c.atSec && t < c.endSec)?.minor ?? false;
    const iv = [0, minor ? 3 : 4, 7][degree % 3];
    return octave * 12 + root + iv;
  };

  let melody: VoiceNote[] = a.notes
    .filter((n) => n.confidence >= 0.3)
    .map((n) => ({ atSec: n.atSec, midi: n.midi, strength: n.strength }));
  if (melody.length < Math.max(8, a.durationSec * 0.25)) {
    // No usable pitch (a drum loop, or pitch skipped for speed): the accents
    // carry the melody, walking up and down the chord so it still MOVES.
    const src = [...eventsOf(a, "note"), ...eventsOf(a, "accent"), ...eventsOf(a, "snare"), ...eventsOf(a, "hat")].sort((p, q) => p.atSec - q.atSec);
    let deg = 0;
    melody = src.map((e) => {
      deg = (deg + (e.strength > 0.6 ? 2 : 1)) % 6;
      return { atSec: e.atSec, midi: e.midi ?? chordTone(e.atSec, 5 + Math.floor(deg / 3), deg), strength: e.strength };
    });
  }

  const lane = (kind: MotionEvent["kind"], octave: number, degree: (i: number) => number): VoiceNote[] =>
    eventsOf(a, kind).map((e, i) => ({ atSec: e.atSec, midi: e.midi ?? chordTone(e.atSec, octave, degree(i)), strength: e.strength }));

  return {
    melody: thin(melody, MIN_GAP.melody),
    bass: thin(lane("bass", 3, () => 0), MIN_GAP.bass),
    kick: thin(lane("kick", 3, (i) => (i % 2 ? 2 : 0)), MIN_GAP.kick),
    snare: thin(lane("snare", 4, (i) => 1 + (i % 2)), MIN_GAP.snare),
    hats: thin(lane("hat", 5, (i) => i % 3), MIN_GAP.hats),
  };
}

// ---------------------------------------------------------------------------
// Building the film
// ---------------------------------------------------------------------------

/** Steady travel speed: faster songs scroll faster, but never a blur. */
export function speedFor(a: Pick<MusicAnalysis, "bpm">, world: WorldKind): number {
  const base: Record<WorldKind, number> = { score: 1.55, clouds: 2.6, puddles: 2.2, keyboard: 2.4, blocks: 1.9, "marble-machine": 1.7 };
  return base[world] * Math.max(0.75, Math.min(1.5, (a.bpm || 100) / 110));
}

/** The biggest change in the song: where a `turn` concept becomes its second world. */
export function turnSection(sections: FilmSection[], durationSec: number): FilmSection | null {
  let best: FilmSection | null = null;
  let bestJump = -1;
  for (let i = 1; i < sections.length; i += 1) {
    const s = sections[i];
    if (s.startSec < durationSec * 0.22 || s.startSec > durationSec * 0.72) continue;
    const jump = s.arousal - sections[i - 1].arousal + (/(drop|chorus)/i.test(s.label) ? 0.25 : 0);
    if (jump > bestJump) {
      bestJump = jump;
      best = s;
    }
  }
  return best;
}

export function buildWorldFilm(a: MusicAnalysis, concept: Concept): WorldFilm {
  const duration = Math.max(1, a.durationSec);
  const speed = speedFor(a, concept.world);
  const sections: FilmSection[] = (a.sections.length ? a.sections : [{ startSec: 0, endSec: duration, label: "verse", arousal: 0.5 }]).map((s) => ({
    startSec: s.startSec,
    endSec: s.endSec,
    label: String(s.label),
    arousal: s.arousal,
  }));

  // Acts: the main world, with the turn world over the biggest change.
  const acts: WorldAct[] = [];
  const turn = concept.turn ? turnSection(sections, duration) : null;
  const pushAct = (world: WorldKind, t0: number, t1: number) => {
    if (t1 - t0 < 0.05) return;
    acts.push({ world, startSec: t0, endSec: t1, x0: t0 * speed, x1: t1 * speed });
  };
  if (turn && concept.turn) {
    pushAct(concept.world, 0, turn.startSec);
    pushAct(concept.turn, turn.startSec, turn.endSec);
    pushAct(concept.world, turn.endSec, duration + 3);
  } else {
    pushAct(concept.world, 0, duration + 3);
  }
  const worldAt = (t: number) => (acts.find((x) => t >= x.startSec && t < x.endSec) ?? acts[acts.length - 1]).world;

  const voices = voicesOf(a);
  const count = Math.max(1, Math.min(5, concept.count));
  const pal = PALETTES[concept.palette];
  const landings: Landing[] = [];
  const flights: CastFlight[] = [];
  const rails: Rail[] = [];

  for (let v = 0; v < count; v += 1) {
    const id = VOICES[v];
    const notes = voices[id];
    if (!notes.length) continue;
    const mine: Landing[] = notes.map((n, i) => {
      const world = worldAt(n.atSec);
      return {
        id: `${id}-${i}`,
        voice: v,
        atSec: n.atSec,
        midi: n.midi,
        strength: n.strength,
        pos: placeOn(world, { midi: n.midi, voice: v, count, x: n.atSec * speed, trebleVoice: id !== "bass" && id !== "kick" }),
        world,
        sharp: isSharp(n.midi),
        material: contactMaterial(concept.cast, world, n.midi),
      };
    });
    landings.push(...mine);
    const fl = flightThrough(`cast-${id}`, v, pal.voices[v], mine, concept, duration);
    const rolled = rollThrough(fl, mine, sections, concept.seed + v * 977);
    if (rolled) {
      fl.path = rolled.path;
      rails.push(...rolled.rails);
    }
    flights.push(fl);
  }

  // The reference's chord fans: at each confident chord change, two short-lived
  // bodies leave the melody's path and land the chord's third and fifth with it.
  const melody = flights.find((f) => f.voice === 0);
  if (melody) {
    let k = 0;
    for (const c of a.chords) {
      if (c.confidence < 0.45 || c.atSec < 0.8 || c.atSec > duration - 0.3) continue;
      const world = worldAt(c.atSec);
      const from = flightAt(melody.arcs, c.atSec - 0.42);
      for (const deg of [1, 2]) {
        const midi = 60 + c.root + (deg === 1 ? (c.minor ? 3 : 4) : 7);
        const pos = placeOn(world, { midi, voice: 0, count, x: c.atSec * speed, trebleVoice: true });
        const land: Landing = { id: `fan-${k}-${deg}`, voice: 0, atSec: c.atSec, midi, strength: 0.7, pos, world, chordTone: true, sharp: isSharp(midi), material: contactMaterial(concept.cast, world, midi) };
        landings.push(land);
        const g = gravityFor(world, 0.42);
        flights.push({
          id: `fan-${k}-${deg}`,
          voice: 0,
          color: pal.voices[0],
          arcs: [arcTo(from, pos, c.atSec - 0.42, c.atSec, { atSec: c.atSec, kind: "chord", strength: 0.7, midi }, g)],
          enterSec: c.atSec - 0.42,
          exitSec: c.atSec + 0.35,
          fan: true,
        });
      }
      k += 1;
    }
  }

  // The surprises. Planned from the song's shape and the concept's own seed
  // (mixed with its fingerprint), so two films never get the same sequence.
  const moments = planMoments({ durationSec: duration, sections, landings, beats: a.beats, flights, cast: concept.cast }, concept.seed ^ seedOfPrint(fingerprint(concept)));
  // A split adds bodies — each lands on real notes, solved like every other flight.
  const extra = applySplits(moments, {
    landings,
    flights,
    worldAt,
    speed,
    count,
    concept,
    colors: pal.voices,
    placeOn,
    gravityFor,
    bodyAt,
    material: (world, midi) => contactMaterial(concept.cast, world, midi),
  });
  landings.push(...extra.landings);
  flights.push(...extra.flights);
  // A morph changes what lands, so it changes how each contact sounds.
  for (const m of moments) {
    if (m.kind !== "morph" || !m.to) continue;
    for (const l of landings) if (l.atSec >= m.peakSec && l.atSec <= m.endSec) l.material = contactMaterial(m.to, l.world, l.midi);
  }

  landings.sort((p, q) => p.atSec - q.atSec);

  // Camera focus: where the melody is, smoothed so the camera glides.
  const focusStep = 1 / 15;
  const n = Math.ceil((duration + 3) / focusStep);
  const hero = flights.find((f) => f.voice === 0 && !f.fan) ?? flights[0];
  const raw: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const t = i * focusStep;
    raw.push(hero ? Math.max(t * speed - 1, Math.min(t * speed + 1, flightAt(hero.arcs, t).x)) : t * speed);
  }
  const focus = smooth(raw, Math.round(0.7 / focusStep));

  return { version: 1, concept, durationSec: duration, speed, acts, landings, flights, sections, beats: a.beats, focus, focusStep, moments, rails };
}

function seedOfPrint(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function gravityFor(world: WorldKind, dt: number): number {
  // apex of a level arc = g·dt²/8 → cap it at the world's ceiling.
  return Math.max(3, Math.min(G, (8 * MAX_APEX[world]) / Math.max(1e-3, dt * dt)));
}

/** Entry from the dark, a solved arc between every landing, then away. */
function flightThrough(id: string, voice: number, color: string, mine: Landing[], concept: Concept, duration: number): CastFlight {
  const arcs: Arc[] = [];
  const first = mine[0];
  const lead = Math.min(1.6, Math.max(0.5, first.atSec));
  const enter = v3(first.pos.x - 5.5, first.pos.y + (concept.cast === "person" || concept.cast === "raindrop" ? 9 : 4.5), first.pos.z - 1.2 + voice * 0.4);
  arcs.push(arcTo(enter, first.pos, first.atSec - lead, first.atSec, { atSec: first.atSec, kind: "note", strength: first.strength, midi: first.midi }, gravityFor(first.world, lead) * 0.6));
  for (let i = 1; i < mine.length; i += 1) {
    const p = mine[i - 1];
    const q = mine[i];
    const dt = q.atSec - p.atSec;
    arcs.push(arcTo(p.pos, q.pos, p.atSec, q.atSec, { atSec: q.atSec, kind: "note", strength: q.strength, midi: q.midi }, gravityFor(q.world, dt)));
  }
  const last = mine[mine.length - 1];
  const out = Math.max(1.2, Math.min(2.5, duration + 2.5 - last.atSec));
  arcs.push(arcTo(last.pos, v3(last.pos.x + 7, last.pos.y + 6, last.pos.z + (voice - 2) * 1.5), last.atSec, last.atSec + out, undefined, 4));
  return { id, voice, color, arcs, enterSec: first.atSec - lead, exitSec: last.atSec + out };
}

// ---------------------------------------------------------------------------
// Rolling, spiralling, swirling — the marble machine's paths
// ---------------------------------------------------------------------------

/** Height of the fall from a rail's lip onto the next bar. */
const DROP_H = 0.32;

const lerpN = (a: number, b: number, k: number) => a + (b - a) * k;

/** Arc-length parameter (0–1) for a polyline. */
function cumOf(pts: number[]): number[] {
  const n = pts.length / 3;
  const cum = [0];
  let total = 0;
  for (let i = 1; i < n; i += 1) {
    total += Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2], pts[i * 3 + 2] - pts[i * 3 - 1]);
    cum.push(total);
  }
  return cum.map((c) => (total > 0 ? c / total : 0));
}

/** Uniform Catmull-Rom through control points, sampled to `n` points. y is taken straight from the ends so a tube always runs downhill. */
function catmull(ctrl: Vec3[], n: number, y0: number, y1: number): number[] {
  const out: number[] = [];
  const P = (i: number) => ctrl[Math.max(0, Math.min(ctrl.length - 1, i))];
  const segs = ctrl.length - 1;
  for (let k = 0; k < n; k += 1) {
    const u = (k / (n - 1)) * segs;
    const i = Math.min(segs - 1, Math.floor(u));
    const f = u - i;
    const p0 = P(i - 1);
    const p1 = P(i);
    const p2 = P(i + 1);
    const p3 = P(i + 2);
    const cr = (a: number, b: number, c: number, d: number) =>
      0.5 * (2 * b + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
    const s = k / (n - 1);
    // A gentle sag so it reads as a rail under gravity, never a ruler line.
    const y = lerpN(y0, y1, s) - Math.sin(s * Math.PI) * 0.05;
    out.push(cr(p0.x, p1.x, p2.x, p3.x), y, cr(p0.z, p1.z, p2.z, p3.z));
  }
  return out;
}

/** Where the rail-riding body is at time t on a rail. Exact at both ends. */
export function railAt(seg: RailSeg, t: number): Vec3 {
  const span = seg.t1 - seg.t0;
  const tau = span > 1e-9 ? Math.max(0, Math.min(1, (t - seg.t0) / span)) : 1;
  const s = (1 - seg.accel) * tau + seg.accel * tau * tau;
  const { cum, pts } = seg;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < s) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(1, lo);
  const a = cum[i - 1];
  const b = cum[i];
  const k = b - a > 1e-12 ? (s - a) / (b - a) : 1;
  return v3(lerpN(pts[i * 3 - 3], pts[i * 3], k), lerpN(pts[i * 3 - 2], pts[i * 3 + 1], k), lerpN(pts[i * 3 - 1], pts[i * 3 + 2], k));
}

function tubeRail(R0: Vec3, R1: Vec3, wiggle: number): number[] {
  const m1 = v3(lerpN(R0.x, R1.x, 0.35), 0, lerpN(R0.z, R1.z, 0.35) + wiggle);
  const m2 = v3(lerpN(R0.x, R1.x, 0.7), 0, lerpN(R0.z, R1.z, 0.7) - wiggle * 0.7);
  return catmull([R0, m1, m2, R1], 40, R0.y, R1.y);
}

function spiralRail(R0: Vec3, R1: Vec3, turns: number, radius: number, dir: number): number[] {
  const th0 = Math.PI;
  const th1 = th0 + dir * turns * Math.PI * 2;
  const c0 = v3(R0.x - radius * Math.cos(th0), 0, R0.z - radius * Math.sin(th0));
  const c1 = v3(R1.x - radius * Math.cos(th1), 0, R1.z - radius * Math.sin(th1));
  const n = Math.max(24, Math.round(turns * 30));
  const out: number[] = [];
  for (let k = 0; k < n; k += 1) {
    const s = k / (n - 1);
    const th = lerpN(th0, th1, s);
    out.push(lerpN(c0.x, c1.x, s) + radius * Math.cos(th), lerpN(R0.y, R1.y, s), lerpN(c0.z, c1.z, s) + radius * Math.sin(th));
  }
  return out;
}

/**
 * A coin funnel: a short feed onto the rim, then the swirl — the orbit
 * shrinks and SPEEDS UP as it nears the hole (angular momentum), the way a
 * coin in a charity funnel does. Sampled in TIME, so the speed-up is real.
 */
function funnelRail(feed: Vec3, C: Vec3, rTop: number, rBottom: number, depth: number, turns: number, dir: number): { pts: number[]; cum: number[] } {
  const yOn = (r: number) => C.y + (depth * (1 / r - 1 / rBottom)) / (1 / rTop - 1 / rBottom);
  const th0 = Math.atan2(feed.z - C.z, feed.x - C.x);
  const rim = v3(C.x + rTop * Math.cos(th0), yOn(rTop), C.z + rTop * Math.sin(th0));
  const FEED = 0.16;
  const N = 140;
  // θ(τ) ∝ ∫ (rTop / r)² — the swirl's angle, normalised to `turns`.
  const rOf = (u: number) => rTop - (rTop - rBottom) * (1 - (1 - u) ** 1.4);
  const w: number[] = [0];
  for (let k = 1; k < N; k += 1) {
    const r = rOf((k - 0.5) / (N - 1));
    w.push(w[k - 1] + (rTop / r) ** 2);
  }
  const W = w[N - 1];
  const out: number[] = [];
  const cum: number[] = [];
  const nFeed = 8;
  for (let k = 0; k < nFeed; k += 1) {
    const s = k / nFeed;
    out.push(lerpN(feed.x, rim.x, s), lerpN(feed.y, rim.y, s), lerpN(feed.z, rim.z, s));
    cum.push(s * FEED);
  }
  for (let k = 0; k < N; k += 1) {
    const u = k / (N - 1);
    const r = rOf(u);
    const th = th0 + dir * (w[k] / W) * turns * Math.PI * 2;
    out.push(C.x + r * Math.cos(th), yOn(r), C.z + r * Math.sin(th));
    cum.push(FEED + (1 - FEED) * u);
  }
  return { pts: out, cum };
}

/**
 * Replace the long gaps of a marble-machine flight with rails: a hop off the
 * bar, a roll down a glass tube / a corkscrew down a spiral / a swirl round a
 * coin funnel, then a fall onto the next bar — exactly at the next note.
 * Short gaps stay free hops. Returns null when the flight never enters the machine.
 */
function rollThrough(fl: CastFlight, mine: Landing[], sections: FilmSection[], seed: number): { path: PathSeg[]; rails: Rail[] } | null {
  if (!mine.some((l) => l.world === "marble-machine")) return null;
  const r = rng(seed);
  const path: PathSeg[] = [];
  const rails: Rail[] = [];
  const building = (t: number) => {
    const s = sections.find((x) => t >= x.startSec && t < x.endSec);
    return !!s && /(build|pre-chorus|breakdown|bridge)/i.test(s.label);
  };
  fl.arcs.forEach((arc, j) => {
    const p = mine[j - 1];
    const q = mine[j];
    const dt = arc.t1 - arc.t0;
    if (!p || !q || j === 0 || p.world !== "marble-machine" || q.world !== "marble-machine" || dt < 0.12) {
      path.push({ kind: "arc", arc });
      return;
    }
    if (dt < 0.4) {
      // A quick run: the marble ROLLS straight over the bars, ringing each as it
      // passes — the stepped xylophone. Only downhill or level; uphill it hops.
      if (q.pos.y > p.pos.y + 0.06 || r() < 0.25) {
        path.push({ kind: "arc", arc });
        return;
      }
      const pts: number[] = [];
      for (let k = 0; k <= 12; k += 1) {
        const u = k / 12;
        pts.push(lerpN(p.pos.x, q.pos.x, u), lerpN(p.pos.y, q.pos.y, u) + Math.sin(u * Math.PI) * 0.035, lerpN(p.pos.z, q.pos.z, u));
      }
      const seg: RailSeg = { kind: "glide", t0: p.atSec, t1: q.atSec, pts, cum: cumOf(pts), accel: 0.25 };
      path.push(seg);
      rails.push({ ...seg, id: `${fl.id}-rail-${j}`, voice: fl.voice });
      return;
    }
    const L = q.pos.x - p.pos.x;
    const th = Math.max(0.1, Math.min(0.3, dt * 0.2));
    // Short gaps get a short rail and a short fall; long ones the full drop.
    const dropH = Math.max(0.12, Math.min(DROP_H, 0.12 + (dt - 0.4) * 0.4));
    const td = Math.sqrt((2 * dropH) / G);
    const tA = p.atSec + th;
    const tB = q.atSec - td;
    const R1 = v3(q.pos.x - Math.min(0.12, L * 0.05), q.pos.y + dropH, q.pos.z);
    const pick = r();
    const kind: RailSeg["kind"] = (dt >= 2 && pick < 0.62) || (building(p.atSec) && dt >= 1.3 && pick < 0.6) ? "funnel" : dt >= 1.2 && pick < 0.8 ? "spiral" : "tube";
    let seg: RailSeg;
    let R0: Vec3;
    if (kind === "funnel") {
      const rTop = Math.max(0.42, Math.min(0.85, L * 0.28));
      const rBottom = 0.08;
      const depth = 0.42 + r() * 0.12;
      const C = v3(q.pos.x, q.pos.y + dropH, q.pos.z);
      R0 = v3(p.pos.x + L * 0.1, Math.max(p.pos.y + 0.32, C.y + depth + 0.16), lerpN(p.pos.z, q.pos.z, 0.15));
      const { pts, cum } = funnelRail(R0, C, rTop, rBottom, depth, Math.max(2, Math.min(5, dt * 1.15)), r() < 0.5 ? 1 : -1);
      seg = { kind, t0: tA, t1: tB, pts, cum, accel: 0, funnel: { cx: C.x, cy: C.y, cz: C.z, rTop, rBottom, depth } };
    } else if (kind === "spiral") {
      const turns = 1 + Math.floor(r() * 2) + (dt > 1.8 ? 1 : 0);
      const radius = 0.3 + r() * 0.14;
      R0 = v3(p.pos.x + L * 0.12, Math.max(p.pos.y + 0.3, R1.y + turns * 0.2 + 0.12), lerpN(p.pos.z, q.pos.z, 0.12));
      const pts = spiralRail(R0, R1, turns, radius, r() < 0.5 ? 1 : -1);
      seg = { kind, t0: tA, t1: tB, pts, cum: cumOf(pts), accel: 0.35 };
    } else {
      const R0y = R1.y + 0.08 * Math.max(1, Math.hypot(L, q.pos.z - p.pos.z)) + 0.06;
      R0 = v3(p.pos.x + L * 0.12, Math.max(p.pos.y + 0.28, R0y), lerpN(p.pos.z, q.pos.z, 0.12));
      const pts = tubeRail(R0, R1, (r() - 0.5) * 0.9);
      seg = { kind, t0: tA, t1: tB, pts, cum: cumOf(pts), accel: 0.5 };
    }
    // The rail's own first point is where the hop must land.
    const start = v3(seg.pts[0], seg.pts[1], seg.pts[2]);
    const n = seg.pts.length / 3 - 1;
    const end = v3(seg.pts[n * 3], seg.pts[n * 3 + 1], seg.pts[n * 3 + 2]);
    path.push({ kind: "arc", arc: arcTo(p.pos, start, p.atSec, tA, undefined, gravityFor("marble-machine", th)) });
    path.push(seg);
    path.push({ kind: "arc", arc: arcTo(end, q.pos, tB, q.atSec, arc.hit, G) });
    rails.push({ ...seg, id: `${fl.id}-rail-${j}`, voice: fl.voice });
  });
  return rails.length ? { path, rails } : null;
}

/** Where a body REALLY is at t: its path when it has one (rails and hops), its arcs otherwise. */
export function bodyAt(fl: Pick<CastFlight, "arcs" | "path">, t: number): Vec3 {
  const path = fl.path;
  if (!path || !path.length) return flightAt(fl.arcs, t);
  const t0 = (s: PathSeg) => (s.kind === "arc" ? s.arc.t0 : s.t0);
  const t1 = (s: PathSeg) => (s.kind === "arc" ? s.arc.t1 : s.t1);
  if (t <= t0(path[0])) return path[0].kind === "arc" ? path[0].arc.p0 : railAt(path[0], t);
  let lo = 0;
  let hi = path.length - 1;
  if (t >= t1(path[hi])) lo = hi;
  else {
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (t1(path[mid]) < t) lo = mid + 1;
      else hi = mid;
    }
  }
  const s = path[lo];
  return s.kind === "arc" ? arcAt(s.arc, t) : railAt(s, t);
}

/** The path segment a body is on at t (for the renderer: on a rail it rolls, in the air it tumbles). */
export function segmentAt(fl: Pick<CastFlight, "path">, t: number): PathSeg | null {
  const path = fl.path;
  if (!path) return null;
  for (const s of path) {
    const a = s.kind === "arc" ? s.arc.t0 : s.t0;
    const b = s.kind === "arc" ? s.arc.t1 : s.t1;
    if (t >= a && t <= b) return s;
  }
  return null;
}

function smooth(xs: number[], radius: number): number[] {
  if (radius < 1) return xs;
  const w: number[] = [];
  const sigma = radius / 2;
  for (let k = -radius; k <= radius; k += 1) w.push(Math.exp(-(k * k) / (2 * sigma * sigma)));
  return xs.map((_, i) => {
    let s = 0;
    let ws = 0;
    for (let k = -radius; k <= radius; k += 1) {
      const j = i + k;
      if (j < 0 || j >= xs.length) continue;
      s += xs[j] * w[k + radius];
      ws += w[k + radius];
    }
    return s / ws;
  });
}

/** The camera's focus x at time t. */
export function focusAt(f: WorldFilm, t: number): number {
  const i = t / f.focusStep;
  const a = Math.max(0, Math.min(f.focus.length - 1, Math.floor(i)));
  const b = Math.min(f.focus.length - 1, a + 1);
  const k = Math.max(0, Math.min(1, i - a));
  return f.focus[a] + (f.focus[b] - f.focus[a]) * k;
}

export function actAt(f: WorldFilm, t: number): WorldAct {
  return f.acts.find((x) => t >= x.startSec && t < x.endSec) ?? f.acts[f.acts.length - 1];
}

export function sectionAt(f: WorldFilm, t: number): FilmSection {
  return f.sections.find((s) => t >= s.startSec && t < s.endSec) ?? f.sections[f.sections.length - 1];
}

/**
 * The proof, measured: for every landing, is its body exactly there at its note?
 * Returns the share within one 60 fps frame of position error budget and the worst miss.
 */
export function landingAccuracy(f: WorldFilm): { landings: number; onTheNote: number; worstMm: number } {
  let ok = 0;
  let worst = 0;
  const byVoice = new Map<string, CastFlight>();
  for (const fl of f.flights) byVoice.set(fl.id, fl);
  for (const l of f.landings) {
    const fl = l.chordTone ? f.flights.find((x) => x.id === l.id) : f.flights.find((x) => x.voice === l.voice && !x.fan);
    if (!fl) continue;
    // Measured on the path the renderer really draws (rails included), not only the arcs.
    const p = bodyAt(fl, l.atSec);
    const q = flightAt(fl.arcs, l.atSec);
    const d = Math.max(Math.hypot(p.x - l.pos.x, p.y - l.pos.y, p.z - l.pos.z), Math.hypot(q.x - l.pos.x, q.y - l.pos.y, q.z - l.pos.z));
    worst = Math.max(worst, d);
    if (d < 1e-3) ok += 1;
  }
  return { landings: f.landings.length, onTheNote: f.landings.length ? ok / f.landings.length : 1, worstMm: Math.round(worst * 1000 * 100) / 100 };
}

/**
 * Where a tapped-in guest lands: the first main landing at least `lead`
 * seconds after t that no other guest has taken. Null when the song is out of
 * notes. Pure, so the tap-to-drop contract is testable without a GPU.
 */
export function nextFreeLanding(f: Pick<WorldFilm, "landings">, t: number, taken: ReadonlySet<string>, lead = 0.25): Landing | null {
  const ls = f.landings;
  let lo = 0;
  let hi = ls.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ls[mid].atSec < t + lead) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < ls.length; i += 1) {
    const l = ls[i];
    if (!l.chordTone && !taken.has(l.id)) return l;
  }
  return null;
}
