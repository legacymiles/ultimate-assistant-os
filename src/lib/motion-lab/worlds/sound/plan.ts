// ---------------------------------------------------------------------------
// Planning the ASMR layer — once per film, never per frame.
//
// Every landing in the world film becomes one PlannedHit: when (the landing's
// own `atSec`, untouched), which sound (material × note × brightness ×
// variant), how loud and where in the stereo field. Live playback and the
// export both read this list, so they hear the same hits at the same instants.
//
// Loudness is physical: a stronger note lands harder, a longer flight is a
// bigger drop, and a hit that lands together with others is shared out so a
// chord never stacks into a spike. A small seeded variation per hit keeps a
// run of repeated notes from sounding like a sampler — and because it is
// seeded by the film, the export is the same every time.
//
// Pure. No DOM, no WebAudio.
// ---------------------------------------------------------------------------

import { rng } from "../../solver";
import type { WorldFilm } from "../film";
import { landingMaterial, type ContactMaterial } from "./material";
import { BRIGHT, foldMidi, VARIANTS, type HitSpec } from "./synth";

export interface PlannedHit {
  /** The landing's id (or `guest-n`). */
  id: string;
  /** Film time of the contact — exactly the landing's `atSec`. */
  atSec: number;
  spec: HitSpec;
  /** Linear gain applied to the rendered hit. */
  gain: number;
  /** -1 left … 1 right. */
  pan: number;
}

/** Voice weights: melody leads, hats whisper. Index = landing.voice. */
const VOICE_GAIN = [1, 0.85, 0.78, 0.68, 0.48];

interface LandingLike {
  id: string;
  voice: number;
  atSec: number;
  midi: number;
  strength: number;
  pos: { x: number; y: number; z: number };
  world: string;
  chordTone?: boolean;
  material?: unknown;
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

function brightOf(strength: number, drop: number): number {
  const k = 0.65 * strength + 0.35 * drop;
  return k > 0.72 ? BRIGHT[2] : k > 0.42 ? BRIGHT[1] : BRIGHT[0];
}

/** The ASMR layer of a world film: one hit per landing, sorted by time. */
export function planHits(film: Pick<WorldFilm, "concept" | "landings">): PlannedHit[] {
  const landings = [...(film.landings as unknown as LandingLike[])].sort((p, q) => p.atSec - q.atSec);
  if (!landings.length) return [];
  const cast = String(film.concept.cast);
  const rand = rng(((film.concept.seed ?? 0) ^ 0xa5a5_1234) >>> 0);

  // Stereo: the film's lateral spread maps onto a gentle stereo field.
  let zMin = Infinity;
  let zMax = -Infinity;
  for (const l of landings) {
    zMin = Math.min(zMin, l.pos.z);
    zMax = Math.max(zMax, l.pos.z);
  }
  const zMid = (zMin + zMax) / 2;
  const zHalf = Math.max(0.5, (zMax - zMin) / 2);

  const lastAt = new Map<number, number>();
  const out: PlannedHit[] = [];
  for (const l of landings) {
    const material: ContactMaterial = landingMaterial(l, cast);
    // Drop size: a long flight is a big drop (chord fans fly 0.42 s).
    const prev = l.chordTone ? l.atSec - 0.42 : lastAt.get(l.voice);
    if (!l.chordTone) lastAt.set(l.voice, l.atSec);
    const gap = prev === undefined ? 1.2 : l.atSec - prev;
    const drop = clamp(gap / 0.9, 0, 1);
    const strength = clamp(Number.isFinite(l.strength) ? l.strength : 0.6, 0, 1);

    const vary = 0.92 + rand() * 0.14;
    const variant = Math.floor(rand() * VARIANTS) % VARIANTS;
    const panJitter = (rand() - 0.5) * 0.1;
    const voiceGain = VOICE_GAIN[clamp(Math.round(l.voice), 0, VOICE_GAIN.length - 1)] * (l.chordTone ? 0.55 : 1);
    const gain = voiceGain * (0.35 + 0.65 * strength) * (0.75 + 0.25 * drop) * vary;
    const pan = clamp((-(l.pos.z - zMid) / zHalf) * 0.6 + panJitter, -0.7, 0.7);

    out.push({
      id: l.id,
      atSec: l.atSec,
      spec: { material, midi: foldMidi(l.midi, material), bright: brightOf(strength, drop), variant },
      gain,
      pan,
    });
  }

  // Share the loudness of hits that land together (±25 ms), so a chord or a
  // five-voice downbeat is full, not a spike.
  for (let i = 0; i < out.length; i += 1) {
    let n = 1;
    for (let j = i - 1; j >= 0 && out[i].atSec - out[j].atSec < 0.025; j -= 1) n += 1;
    for (let j = i + 1; j < out.length && out[j].atSec - out[i].atSec < 0.025; j += 1) n += 1;
    if (n > 1) out[i].gain /= Math.sqrt(n);
  }
  return out;
}

/** A guest body dropped by a tap — bright, close, a little off-centre. */
export function guestHit(g: { atSec: number; midi: number; material: ContactMaterial }, n: number): PlannedHit {
  const r = rng(0x9e37 + n * 131)();
  return {
    id: `guest-${n}`,
    atSec: g.atSec,
    spec: { material: g.material, midi: foldMidi(g.midi, g.material), bright: BRIGHT[2], variant: n % VARIANTS },
    gain: 0.95,
    pan: (r - 0.5) * 0.8,
  };
}

/** Index of the first hit at or after `t` (hits sorted by time). */
export function firstAtOrAfter(times: ArrayLike<number>, t: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
