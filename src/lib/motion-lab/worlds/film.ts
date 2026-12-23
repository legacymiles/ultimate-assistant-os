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

import { arcTo, flightAt, G, v3 } from "../solver";
import type { Arc, MotionEvent, MusicAnalysis, Vec3 } from "../types";
import type { Concept, WorldKind } from "./grammar";
import { PALETTES } from "./grammar";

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
const MAX_APEX: Record<WorldKind, number> = { score: 0.75, clouds: 1.8, puddles: 1.25, keyboard: 2.2, blocks: 1.1 };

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
  }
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
  const base: Record<WorldKind, number> = { score: 1.55, clouds: 2.6, puddles: 2.2, keyboard: 2.4, blocks: 1.9 };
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
      };
    });
    landings.push(...mine);
    flights.push(flightThrough(`cast-${id}`, v, pal.voices[v], mine, concept, duration));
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
        const land: Landing = { id: `fan-${k}-${deg}`, voice: 0, atSec: c.atSec, midi, strength: 0.7, pos, world, chordTone: true, sharp: isSharp(midi) };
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

  return { version: 1, concept, durationSec: duration, speed, acts, landings, flights, sections, beats: a.beats, focus, focusStep };
}

function gravityFor(world: WorldKind, dt: number): number {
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
    const p = flightAt(fl.arcs, l.atSec);
    const d = Math.hypot(p.x - l.pos.x, p.y - l.pos.y, p.z - l.pos.z);
    worst = Math.max(worst, d);
    if (d < 1e-3) ok += 1;
  }
  return { landings: f.landings.length, onTheNote: f.landings.length ? ok / f.landings.length : 1, worstMm: Math.round(worst * 1000 * 100) / 100 };
}
