// ---------------------------------------------------------------------------
// The contact synth — one physically-modelled sound per landing.
//
// Every hit is rendered to SAMPLES here, in plain JavaScript, by a pure
// function of (material, note, brightness, variant, sample rate). The live
// preview plays those samples through an AudioBufferSourceNode at the exact
// audio-clock instant; the MP4 export adds the very same samples into the
// song's timeline at the exact sample index. One synth, one set of numbers,
// so the export sounds like the preview and a test in Node can measure it.
//
// The models, briefly:
//   glass  — modal synthesis: inharmonic partials of a glass bar, a pair of
//            slightly detuned fundamentals that beat (the shimmer), and a tiny
//            high "tink" transient. Fast attack, long decay.
//   metal  — bell partials (hum, minor third, fifth, octave…), long ring.
//   bell   — celesta / glockenspiel: near-harmonic bright bar, short ring.
//   wood   — marimba: tuned bar (1 : 3.93 : 9.2), soft mallet, short.
//   felt   — a felt-hammer piano note: harmonic partials with string
//            inharmonicity, a detuned second string, a low felt thud.
//   water  — a raindrop plip: a bubble whose pitch glides UP fast, a tiny
//            bandpassed splash, a second smaller bubble, a soft pitched tail.
//   fire   — a soft crackling sizzle, a low thump, a warm note under it.
//   jelly  — a squelchy low thump with a wobbling pitch.
//
// Oscillators are recursive phasors (two multiplies per sample, no Math.sin
// in the hot loop), so a two-second glass ring costs well under a
// millisecond. Results are cached by key, so a film renders each distinct
// sound once.
//
// Pure. No DOM, no WebAudio.
// ---------------------------------------------------------------------------

import type { ContactMaterial } from "./material";

/** Brightness buckets: a harder landing is brighter, like a real strike. */
export const BRIGHT = [0.35, 0.65, 1] as const;
/** Variants per (material, note, brightness): small detune / decay / noise differences. */
export const VARIANTS = 3;

export interface HitSpec {
  material: ContactMaterial;
  /** MIDI note after the material's register fold. */
  midi: number;
  bright: number;
  /** 0 … VARIANTS-1. */
  variant: number;
}

export const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** Where each material sounds natural; notes are folded by octaves into it (pitch class kept). */
export const REGISTER: Record<ContactMaterial, [number, number]> = {
  glass: [67, 98],
  metal: [55, 88],
  bell: [72, 100],
  wood: [48, 90],
  felt: [36, 96],
  water: [67, 91],
  fire: [43, 79],
  jelly: [40, 72],
};

export function foldMidi(midi: number, material: ContactMaterial): number {
  const [lo, hi] = REGISTER[material];
  let m = Math.round(midi);
  while (m < lo) m += 12;
  while (m > hi) m -= 12;
  return m;
}

export function hitKey(s: HitSpec): string {
  return `${s.material}:${s.midi}:${s.bright}:${s.variant}`;
}

/** Small seeded PRNG (mulberry32), local so the synth has no imports beyond types. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

/**
 * Add one decaying sine mode: amplitude `amp`, -60 dB after `t60` seconds,
 * a linear attack of `attack` seconds. Recursive phasor + multiplicative decay.
 */
function mode(out: Float32Array, sr: number, f: number, amp: number, t60: number, attack = 0.0008, delay = 0) {
  if (f <= 0 || f >= sr * 0.45 || amp <= 0) return;
  const w = (2 * Math.PI * f) / sr;
  const c = Math.cos(w);
  const s = Math.sin(w);
  const decay = Math.pow(0.001, 1 / Math.max(1, t60 * sr));
  const start = Math.round(delay * sr);
  const atk = Math.max(1, Math.round(attack * sr));
  const n = Math.min(out.length - start, Math.ceil(t60 * sr));
  // The phasor e^{iφ}: the output is its imaginary part, sin φ, from φ = 0 — no click.
  let re = 1;
  let im = 0;
  let env = amp;
  for (let i = 0; i < n; i += 1) {
    const a = i < atk ? env * (i / atk) : env;
    out[start + i] += a * im;
    const nr = re * c - im * s;
    im = re * s + im * c;
    re = nr;
    env *= decay;
  }
}

/** RBJ biquad coefficients. */
function biquad(type: "lp" | "hp" | "bp", f: number, q: number, sr: number) {
  const w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr;
  const cw = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  let b0: number, b1: number, b2: number;
  if (type === "lp") {
    b0 = (1 - cw) / 2;
    b1 = 1 - cw;
    b2 = (1 - cw) / 2;
  } else if (type === "hp") {
    b0 = (1 + cw) / 2;
    b1 = -(1 + cw);
    b2 = (1 + cw) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  const a0 = 1 + alpha;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * cw) / a0, a2: (1 - alpha) / a0 };
}

/**
 * Add a filtered noise burst: `len` seconds, exponential decay with time constant
 * `tau`, optional crackle (sparse spikes — a fire's pops).
 */
function noise(
  out: Float32Array,
  sr: number,
  rand: () => number,
  o: { amp: number; len: number; tau: number; type: "lp" | "hp" | "bp"; f: number; q: number; delay?: number; crackle?: number; attack?: number },
) {
  const k = biquad(o.type, o.f, o.q, sr);
  const start = Math.round((o.delay ?? 0) * sr);
  const n = Math.min(out.length - start, Math.ceil(o.len * sr));
  const atk = Math.max(1, Math.round((o.attack ?? 0.0005) * sr));
  const dec = Math.exp(-1 / Math.max(1, o.tau * sr));
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let env = o.amp;
  for (let i = 0; i < n; i += 1) {
    let x = rand() * 2 - 1;
    if (o.crackle) {
      const r = rand();
      x *= r < o.crackle ? 3.2 : 0.55;
    }
    const y = k.b0 * x + k.b1 * x1 + k.b2 * x2 - k.a1 * y1 - k.a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    const a = i < atk ? env * (i / atk) : env;
    // Taper the last 3 ms so a cut burst never clicks.
    const tail = n - i < sr * 0.003 ? (n - i) / (sr * 0.003) : 1;
    out[start + i] += y * a * tail;
    env *= dec;
  }
}

/**
 * A sine whose frequency glides from f0 to f1 (exponentially, over `glide` s)
 * with an exponential amplitude decay — the bubble in a raindrop, the thump
 * under a fire, the wobble in jelly (`wobble` adds a decaying vibrato).
 */
function glide(
  out: Float32Array,
  sr: number,
  o: { f0: number; f1: number; glide: number; amp: number; tau: number; len: number; delay?: number; attack?: number; wobble?: { depth: number; rate: number; tau: number } },
) {
  const start = Math.round((o.delay ?? 0) * sr);
  const n = Math.min(out.length - start, Math.ceil(o.len * sr));
  const atk = Math.max(1, Math.round((o.attack ?? 0.001) * sr));
  const dec = Math.exp(-1 / Math.max(1, o.tau * sr));
  const ratio = o.f1 / o.f0;
  let phase = 0;
  let env = o.amp;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    const g = Math.min(1, t / Math.max(1e-4, o.glide));
    let f = o.f0 * Math.pow(ratio, g);
    if (o.wobble) f *= 1 + o.wobble.depth * Math.exp(-t / o.wobble.tau) * Math.sin(2 * Math.PI * o.wobble.rate * t);
    phase += (2 * Math.PI * f) / sr;
    const a = i < atk ? env * (i / atk) : env;
    const tail = n - i < sr * 0.004 ? (n - i) / (sr * 0.004) : 1;
    out[start + i] += a * Math.sin(phase) * tail;
    env *= dec;
  }
}

// ---------------------------------------------------------------------------
// The materials
// ---------------------------------------------------------------------------

/** Longest ring per material (seconds) — the buffer length. */
export const RING: Record<ContactMaterial, number> = {
  glass: 2.4,
  metal: 2.8,
  bell: 1.4,
  wood: 0.9,
  felt: 1.8,
  water: 0.5,
  fire: 0.75,
  jelly: 0.55,
};

/** Peak each material is normalised to, so a level slider means the same thing for all of them. */
const PEAK: Record<ContactMaterial, number> = {
  glass: 0.5,
  metal: 0.42,
  bell: 0.42,
  wood: 0.55,
  felt: 0.55,
  water: 0.5,
  fire: 0.42,
  jelly: 0.55,
};

function draw(out: Float32Array, sr: number, s: HitSpec, rand: () => number) {
  const det = 1 + (rand() - 0.5) * 0.004; // ±3.5 cents
  const f = midiHz(s.midi) * det;
  const dm = 0.9 + rand() * 0.2; // decay ×0.9–1.1
  const b = s.bright;
  // Higher notes ring shorter, as real bars and strings do.
  const reg = Math.pow(523.25 / f, 0.35);

  switch (s.material) {
    case "glass": {
      const t = 2.2 * dm * Math.min(1.3, reg);
      mode(out, sr, f, 1, t);
      mode(out, sr, f * 1.0021, 0.55, t * 0.95); // the beat — the shimmer
      mode(out, sr, f * 2.32, 0.34 * (0.5 + b * 0.5), t * 0.5);
      mode(out, sr, f * 4.25, 0.17 * b, t * 0.28);
      mode(out, sr, f * 6.63, 0.08 * b, t * 0.16);
      noise(out, sr, rand, { amp: 0.32 * b, len: 0.006, tau: 0.0015, type: "hp", f: 5200, q: 0.8 });
      break;
    }
    case "metal": {
      const t = 2.6 * dm * Math.min(1.3, reg);
      mode(out, sr, f * 0.5, 0.28, t * 1.1);
      mode(out, sr, f, 1, t);
      mode(out, sr, f * 1.19, 0.42, t * 0.75);
      mode(out, sr, f * 1.5, 0.3, t * 0.6);
      mode(out, sr, f * 2.0, 0.34 * (0.5 + b * 0.5), t * 0.5);
      mode(out, sr, f * 2.52, 0.2 * b, t * 0.33);
      mode(out, sr, f * 3.01, 0.12 * b, t * 0.22);
      noise(out, sr, rand, { amp: 0.25 * b, len: 0.008, tau: 0.002, type: "bp", f: f * 3, q: 2 });
      break;
    }
    case "bell": {
      const t = 1.3 * dm * Math.min(1.2, reg);
      mode(out, sr, f, 1, t);
      mode(out, sr, f * 3.0, 0.24 * (0.4 + b * 0.6), t * 0.4);
      mode(out, sr, f * 4.07, 0.08 * b, t * 0.22);
      mode(out, sr, f * 10.0, 0.05 * b, t * 0.06);
      noise(out, sr, rand, { amp: 0.14 * b, len: 0.004, tau: 0.001, type: "lp", f: 3200, q: 0.7 });
      break;
    }
    case "wood": {
      const t = 0.75 * dm * Math.min(1.4, reg);
      mode(out, sr, f, 1, t, 0.0015);
      mode(out, sr, f * 3.93, 0.28 * (0.4 + b * 0.6), t * 0.26, 0.001);
      mode(out, sr, f * 9.2, 0.08 * b, t * 0.08, 0.001);
      noise(out, sr, rand, { amp: 0.3 * (0.5 + b * 0.5), len: 0.012, tau: 0.003, type: "lp", f: 1600, q: 0.7 });
      break;
    }
    case "felt": {
      const t = 1.7 * dm * Math.min(1.5, Math.pow(261.6 / f, 0.5));
      const B = 0.00035;
      for (let n = 1; n <= 7; n += 1) {
        const fn = n * f * Math.sqrt(1 + B * n * n);
        const amp = (1 / Math.pow(n, 1.35)) * (n > 2 ? 0.35 + b * 0.65 : 1);
        mode(out, sr, fn, amp, t / Math.pow(n, 0.6), 0.002);
        mode(out, sr, fn * 1.0007, amp * 0.45, (t * 0.85) / Math.pow(n, 0.6), 0.002); // the second string
      }
      noise(out, sr, rand, { amp: 0.32 * (0.6 + b * 0.4), len: 0.02, tau: 0.005, type: "lp", f: 900, q: 0.7 });
      break;
    }
    case "water": {
      // The bubble: pitch rises fast as it closes — the "plip".
      glide(out, sr, { f0: f * 0.82, f1: f * 1.65, glide: 0.032 * dm, amp: 1, tau: 0.045 * dm, len: 0.22 });
      glide(out, sr, { f0: f * 1.3, f1: f * 2.2, glide: 0.02, amp: 0.3, tau: 0.025, len: 0.12, delay: 0.022 + rand() * 0.01 });
      noise(out, sr, rand, { amp: 0.22 * b, len: 0.008, tau: 0.002, type: "bp", f: Math.min(9000, f * 2.6), q: 5 });
      mode(out, sr, f, 0.22, 0.35 * dm, 0.004); // the note, so the melody stays audible
      break;
    }
    case "fire": {
      noise(out, sr, rand, { amp: 0.55 * (0.5 + b * 0.5), len: 0.6, tau: 0.13 * dm, type: "hp", f: 2600, q: 0.6, crackle: 0.05, attack: 0.003 });
      glide(out, sr, { f0: 120, f1: 52, glide: 0.08, amp: 0.7, tau: 0.075, len: 0.3 });
      mode(out, sr, f, 0.55, 0.6 * dm, 0.006);
      mode(out, sr, f * 3, 0.06, 0.25 * dm, 0.006);
      break;
    }
    case "jelly": {
      glide(out, sr, { f0: f * 1.06, f1: f, glide: 0.05, amp: 1, tau: 0.16 * dm, len: 0.5, attack: 0.004, wobble: { depth: 0.045, rate: 7 + rand() * 2, tau: 0.2 } });
      glide(out, sr, { f0: f * 0.6, f1: f * 0.5, glide: 0.04, amp: 0.5, tau: 0.05, len: 0.2, attack: 0.002 });
      noise(out, sr, rand, { amp: 0.14 * b, len: 0.035, tau: 0.01, type: "lp", f: 650, q: 1.2 });
      break;
    }
  }
}

/** Render one hit, mono, normalised to the material's peak. Deterministic for a spec + rate. */
export function renderHit(s: HitSpec, sr: number): Float32Array {
  const out = new Float32Array(Math.ceil(RING[s.material] * sr));
  const seed = (s.midi * 7919 + s.variant * 104729 + Math.round(s.bright * 100) * 31 + s.material.length * 1009 + s.material.charCodeAt(0) * 17) >>> 0;
  draw(out, sr, s, prng(seed));
  let peak = 0;
  for (let i = 0; i < out.length; i += 1) peak = Math.max(peak, Math.abs(out[i]));
  const g = peak > 0 ? PEAK[s.material] / peak : 0;
  // A 15 ms fade at the very end: a ring that is cut never clicks.
  const fade = Math.round(sr * 0.015);
  for (let i = 0; i < out.length; i += 1) {
    const tail = out.length - i < fade ? (out.length - i) / fade : 1;
    out[i] *= g * tail;
  }
  return out;
}

/** Rendered hits, by key — one render per distinct sound per sample rate. */
export class HitCache {
  private map = new Map<string, Float32Array>();
  constructor(readonly sampleRate: number) {}
  get(s: HitSpec): Float32Array {
    const k = hitKey(s);
    let v = this.map.get(k);
    if (!v) {
      v = renderHit(s, this.sampleRate);
      this.map.set(k, v);
    }
    return v;
  }
  has(s: HitSpec) {
    return this.map.has(hitKey(s));
  }
  get size() {
    return this.map.size;
  }
}

// ---------------------------------------------------------------------------
// The room and the bus — shared by live playback and the export
// ---------------------------------------------------------------------------

/** How much of the room is heard under the dry hits. */
export const WET = 0.24;
/** The song under the ASMR layer in "Song + ASMR", so the contacts sit on top without clipping. */
export const SONG_DUCK = 0.8;

/**
 * A small, warm room: early reflections, then a diffuse tail that darkens as
 * it decays. Stereo-decorrelated, seeded (same room every time), energy-
 * normalised so `WET` means the same at any rate. Used as a ConvolverNode's
 * buffer live AND in the export, with `normalize = false` both places.
 */
export function roomImpulse(sr: number, seconds = 1.8, seed = 0x51ab): [Float32Array, Float32Array] {
  const n = Math.ceil(seconds * sr);
  const chans: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
  for (let c = 0; c < 2; c += 1) {
    const rand = prng(seed + c * 977);
    const ir = chans[c];
    // Early reflections: a few taps 7–45 ms, alternating sides.
    for (let k = 0; k < 7; k += 1) {
      const at = Math.round((0.007 + rand() * 0.038) * sr);
      ir[at] += (rand() < 0.5 ? -1 : 1) * (0.5 - k * 0.05);
    }
    // Diffuse tail with a one-pole lowpass that closes over time.
    let lp = 0;
    const tau = seconds / 6.9; // -60 dB at `seconds`
    for (let i = Math.round(0.012 * sr); i < n; i += 1) {
      const t = i / sr;
      const cut = 0.55 * Math.exp(-t / (seconds * 0.45)) + 0.05;
      lp += cut * (rand() * 2 - 1 - lp);
      const fadeIn = Math.min(1, (t - 0.012) / 0.03);
      ir[i] += lp * Math.exp(-t / tau) * fadeIn * 1.6;
    }
    let e = 0;
    for (let i = 0; i < n; i += 1) e += ir[i] * ir[i];
    const g = e > 0 ? 1 / Math.sqrt(e) : 0;
    for (let i = 0; i < n; i += 1) ir[i] *= g;
  }
  return chans;
}

/**
 * The master soft-clipper on the final sum. Transparent below 0.9, a smooth
 * knee to ±1 above — no harsh digital clipping, ever. The live WaveShaper's
 * curve is sampled from this same function.
 */
export const KNEE = 0.9;
export function softClip(x: number): number {
  const a = Math.abs(x);
  if (a <= KNEE) return x;
  const y = KNEE + (1 - KNEE) * Math.tanh((a - KNEE) / (1 - KNEE));
  return x < 0 ? -y : y;
}

export function softClipCurve(points = 4096): Float32Array<ArrayBuffer> {
  const c = new Float32Array(points);
  // WaveShaper maps input -1…1 onto the curve; inputs beyond ±1 hold the ends.
  // So the curve spans ±2 of signal by feeding the shaper half the level and
  // having the curve undo it: input u ∈ [-1,1] stands for x = 2u.
  for (let i = 0; i < points; i += 1) {
    const u = (i / (points - 1)) * 2 - 1;
    c[i] = softClip(u * 2);
  }
  return c;
}
/** The gain in front of the shaper that makes `softClipCurve` read ±2 of signal. */
export const SHAPER_PRE = 0.5;

/** Equal-power pan, the same law as a StereoPannerNode on a mono input. */
export function panGains(pan: number): [number, number] {
  const p = Math.max(-1, Math.min(1, pan));
  const x = ((p + 1) / 2) * (Math.PI / 2);
  return [Math.cos(x), Math.sin(x)];
}
