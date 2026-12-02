// ---------------------------------------------------------------------------
// The drum kit, pulled apart.
//
// grid.ts finds WHEN the energy jumps across the whole spectrum, which is enough
// for a tempo and a bar line. An editor needs more than that: a kick and a snare
// are different invitations — the kick is weight (a cut, a punch-in), the snare
// is a crack (a flash cut, a stutter), the hats are texture you almost never
// cut on. So the track is split into bands with plain biquad filters and each
// band gets its own onset envelope and its own events.
//
// Honest about its limits: this is band-energy onset detection, not source
// separation. A bass synth with a hard attack will register in the kick lane and
// a clap in the snare lane. That is fine for its job — choosing WHICH moments
// may carry an accent — and every event carries a strength so the director can
// ignore the weak ones. Pure, synchronous, and testable on synthetic signals.
// ---------------------------------------------------------------------------

/** Hop used for every band envelope: ~11.6 ms at 22.05 kHz, same as grid.ts. */
export const BAND_HOP = 256;

export type BandId = "kick" | "snare" | "hat" | "bass";

interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** RBJ audio-EQ-cookbook coefficients, normalised by a0. */
function design(type: "lowpass" | "highpass" | "bandpass", freq: number, q: number, sr: number): Biquad {
  const w0 = (2 * Math.PI * Math.min(freq, sr * 0.45)) / sr;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  let b0: number, b1: number, b2: number;
  if (type === "lowpass") {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
  } else if (type === "highpass") {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  const a0 = 1 + alpha;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

function filter(x: Float32Array, f: Biquad): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = f.b0 * x[i] + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/** Two cascaded sections: 24 dB/oct, enough to keep a hi-hat out of the kick lane. */
function band(x: Float32Array, sr: number, id: BandId): Float32Array {
  switch (id) {
    case "kick": {
      const f = design("lowpass", 110, 0.707, sr);
      return filter(filter(x, f), f);
    }
    case "bass": {
      const f = design("lowpass", 260, 0.707, sr);
      return filter(filter(x, f), f);
    }
    case "snare": {
      const hp = design("highpass", 180, 0.707, sr);
      const lp = design("lowpass", 3500, 0.707, sr);
      return filter(filter(x, hp), lp);
    }
    case "hat": {
      const f = design("highpass", Math.min(7000, sr * 0.3), 0.707, sr);
      return filter(filter(x, f), f);
    }
  }
}

export interface BandEnvelope {
  id: BandId;
  /** RMS level per hop, normalised 0–1 to the band's own peak. */
  level: number[];
  /** Positive change in log level per hop, normalised 0–1. The onset curve. */
  flux: number[];
  frameRate: number;
}

/** Level and onset flux of one band, per hop. */
export function bandEnvelope(samples: Float32Array, sampleRate: number, id: BandId): BandEnvelope {
  const y = band(samples, sampleRate, id);
  const hop = BAND_HOP;
  const frames = Math.floor(y.length / hop);
  const level = new Array<number>(frames).fill(0);
  for (let f = 0; f < frames; f++) {
    let s = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) s += y[i] * y[i];
    level[f] = Math.sqrt(s / hop);
  }
  const peak = level.reduce((a, b) => (b > a ? b : a), 0) || 1;
  const norm = level.map((v) => v / peak);
  // Log compression before differencing: an onset is a RATIO jump, so a kick
  // after silence and a kick over a sustained bass both register.
  const log = norm.map((v) => Math.log10(1e-3 + v));
  const flux = new Array<number>(frames).fill(0);
  for (let f = 1; f < frames; f++) {
    const d = log[f] - log[f - 1];
    // Only rises that end somewhere audible: a jump from -60 dB to -50 dB is
    // noise, not a drum.
    if (d > 0 && norm[f] > 0.04) flux[f] = d;
  }
  const fmax = flux.reduce((a, b) => (b > a ? b : a), 0) || 1;
  return { id, level: norm, flux: flux.map((v) => v / fmax), frameRate: sampleRate / hop };
}

export interface BandHit {
  atSec: number;
  /** 0–1, relative to the strongest onset in the same band. */
  strength: number;
}

/** The shortest gap between two hits a single drum voice can make. */
const MIN_GAP: Record<BandId, number> = { kick: 0.16, snare: 0.16, hat: 0.06, bass: 0.2 };

/**
 * Onsets in one band: local maxima of the flux that stand out from their own
 * second of context. Adaptive, so a quiet verse still has kicks.
 */
export function bandHits(env: BandEnvelope, opts: { sigma?: number } = {}): BandHit[] {
  const { flux, frameRate } = env;
  const sigma = opts.sigma ?? 1.2;
  const half = Math.max(2, Math.round(frameRate * 0.5));
  const gap = Math.round(MIN_GAP[env.id] * frameRate);
  const out: BandHit[] = [];
  let last = -Infinity;
  for (let f = 1; f < flux.length - 1; f++) {
    const v = flux[f];
    if (v <= 0 || v < flux[f - 1] || v < flux[f + 1]) continue;
    const lo = Math.max(0, f - half);
    const hi = Math.min(flux.length, f + half);
    let sum = 0, sq = 0;
    for (let i = lo; i < hi; i++) {
      sum += flux[i];
      sq += flux[i] * flux[i];
    }
    const n = hi - lo;
    const m = sum / n;
    const sd = Math.sqrt(Math.max(0, sq / n - m * m));
    if (v < m + sigma * sd || v < 0.12) continue;
    if (f - last < gap) {
      // Two peaks inside one drum's ring: keep the bigger.
      if (out.length && v > out[out.length - 1].strength) {
        out[out.length - 1] = { atSec: f / frameRate, strength: v };
        last = f;
      }
      continue;
    }
    out.push({ atSec: f / frameRate, strength: v });
    last = f;
  }
  // Strength against the 95th percentile, not the single loudest onset: in a
  // real mix one crash or vocal attack can be ten times any snare, and scaling
  // by it would rank every real drum hit as "weak".
  const sorted = out.map((h) => h.strength).sort((a, b) => a - b);
  const top = sorted[Math.floor(sorted.length * 0.95)] || sorted[sorted.length - 1] || 1;
  return out.map((h) => ({ atSec: Math.round(h.atSec * 1000) / 1000, strength: Math.round(Math.min(1, h.strength / top) * 1000) / 1000 }));
}

export interface Silence {
  startSec: number;
  endSec: number;
}

/**
 * Stretches where the whole track falls away — a stop before a drop, a breath
 * between sections. A held silence is one of the strongest edit points a song
 * offers, and the onset grid cannot see it because nothing happens in it.
 */
export function silences(samples: Float32Array, sampleRate: number, opts: { minSec?: number; floor?: number } = {}): Silence[] {
  const win = Math.round(sampleRate * 0.05);
  const minSec = opts.minSec ?? 0.25;
  const frames = Math.floor(samples.length / win);
  const rms: number[] = [];
  let total = 0;
  for (let f = 0; f < frames; f++) {
    let s = 0;
    for (let i = f * win; i < (f + 1) * win; i++) s += samples[i] * samples[i];
    const r = Math.sqrt(s / win);
    rms.push(r);
    total += r;
  }
  const mean = total / Math.max(1, frames);
  const floor = mean * (opts.floor ?? 0.06);
  const out: Silence[] = [];
  let start = -1;
  for (let f = 0; f <= frames; f++) {
    const quiet = f < frames && rms[f] < floor;
    if (quiet && start < 0) start = f;
    if (!quiet && start >= 0) {
      const s = (start * win) / sampleRate;
      const e = (f * win) / sampleRate;
      if (e - s >= minSec) out.push({ startSec: Math.round(s * 1000) / 1000, endSec: Math.round(e * 1000) / 1000 });
      start = -1;
    }
  }
  return out;
}

/**
 * Downbeat phase and meter, from the kick lane.
 *
 * The beat grid knows where beats are, not which one is ONE. Kicks land on the
 * one far more than anywhere else in almost every popular style, so the phase
 * whose beats carry the most kick energy is the downbeat, and comparing the best
 * 3-beat phase with the best 4-beat phase is a fair test of the meter. Returns
 * low confidence when the kick lane is flat (four-on-the-floor house is exactly
 * that, and is 4/4 — the default — anyway).
 */
export function meterFromKicks(
  beats: number[],
  kick: BandEnvelope,
): { beatsPerBar: 3 | 4; phase: number; confidence: number; ratios: number[] } {
  const at = (t: number) => {
    const i = Math.round(t * kick.frameRate);
    return Math.max(kick.level[i] ?? 0, kick.level[i + 1] ?? 0, kick.level[i + 2] ?? 0);
  };
  const energy = beats.map(at);
  const ratiosFor = (n: number) => {
    const out: number[] = [];
    for (let p = 0; p < n; p++) {
      let on = 0, onN = 0, off = 0, offN = 0;
      energy.forEach((e, i) => {
        if ((i - p) % n === 0) { on += e; onN++; } else { off += e; offN++; }
      });
      out.push(onN && offN && off > 0 ? on / onN / (off / offN) : 0);
    }
    return out;
  };
  const best = (n: number) => {
    let top = { phase: 0, ratio: 0 };
    for (let p = 0; p < n; p++) {
      let on = 0, onN = 0, off = 0, offN = 0;
      energy.forEach((e, i) => {
        if ((i - p) % n === 0) {
          on += e;
          onN++;
        } else {
          off += e;
          offN++;
        }
      });
      const ratio = onN && offN && off > 0 ? on / onN / (off / offN) : 0;
      if (ratio > top.ratio) top = { phase: p, ratio };
    }
    return top;
  };
  if (beats.length < 16) return { beatsPerBar: 4, phase: 0, confidence: 0, ratios: [] };
  const four = best(4);
  const three = best(3);
  const beatsPerBar: 3 | 4 = three.ratio > four.ratio * 1.12 ? 3 : 4;
  const chosen = beatsPerBar === 3 ? three : four;
  const other = beatsPerBar === 3 ? four : three;
  // 1.0 = no accent at all. A clear downbeat sits around 1.5–2.5.
  const accent = Math.max(0, Math.min(1, (chosen.ratio - 1.05) / 0.8));
  const separation = Math.max(0, Math.min(1, (chosen.ratio - other.ratio) / 0.4 + 0.5));
  return { beatsPerBar, phase: chosen.phase, confidence: Math.round(accent * separation * 100) / 100, ratios: ratiosFor(beatsPerBar) };
}

/**
 * Tempo in a window, by autocorrelating an onset curve. Used to see whether a
 * track holds one tempo or moves — a live band drifts, a DJ edit can switch.
 */
export function windowTempo(flux: number[], frameRate: number, around: number): number {
  const lo = Math.round((60 / 200) * frameRate);
  const hi = Math.round((60 / 55) * frameRate);
  let best = 0, bestLag = 0;
  for (let lag = lo; lag <= hi; lag++) {
    let s = 0;
    for (let i = 0; i + lag < flux.length; i++) s += flux[i] * flux[i + lag];
    if (s > best) {
      best = s;
      bestLag = lag;
    }
  }
  if (!bestLag) return 0;
  let bpm = (60 * frameRate) / bestLag;
  // Fold onto the global tempo's octave: half- and double-time are the same
  // tempo to an editor.
  if (around > 0) {
    while (bpm < around / 1.5) bpm *= 2;
    while (bpm > around * 1.5) bpm /= 2;
  }
  return Math.round(bpm * 10) / 10;
}

/**
 * Fit the beat grid to the drums: tempo to a hundredth of a BPM, and phase.
 *
 * A tempo estimate rounded to the nearest BPM is fine for a label and wrong for
 * a grid: at 99 instead of 99.38 the bar lines drift a quarter of a second off
 * the music across a 90-second song, and every "on the bar" cut lands late. So
 * tempo and phase are searched together, around the estimate, for the grid
 * whose beats sit on the most kick and snare onset energy.
 */
export function fitGrid(
  flux: number[],
  frameRate: number,
  bpm: number,
  durationSec: number,
): { bpm: number; beats: number[]; score: number } {
  if (!(bpm > 0) || flux.length < 16) return { bpm, beats: [], score: 0 };
  const at = (t: number) => {
    const i = Math.round(t * frameRate);
    return Math.max(flux[i - 1] ?? 0, flux[i] ?? 0, flux[i + 1] ?? 0);
  };
  let best = { bpm, phase: 0, score: -1 };
  // Half-time and double-time errors are the analyser's to make, not ours: stay
  // within ±2% of its estimate, which covers rounding and nothing else.
  for (let b = bpm * 0.98; b <= bpm * 1.02; b += 0.02) {
    const period = 60 / b;
    for (let phase = 0; phase < period; phase += 1 / frameRate) {
      let score = 0;
      let n = 0;
      for (let t = phase; t < durationSec; t += period) {
        score += at(t);
        n++;
      }
      score /= Math.max(1, n);
      if (score > best.score) best = { bpm: b, phase, score };
    }
  }
  const period = 60 / best.bpm;
  const beats: number[] = [];
  // The phase search lives inside one period, so a beat a frame before zero
  // wraps to the END of the period and the song's first beat disappears —
  // which silently moves which beat is ONE. Extend the grid back to the top.
  let first = best.phase;
  while (first - period > -period * 0.15) first -= period;
  for (let t = first; t < durationSec; t += period) beats.push(Math.max(0, Math.round(t * 1000) / 1000));
  return { bpm: Math.round(best.bpm * 100) / 100, beats, score: best.score };
}

/**
 * Which beat is ONE, from where the arrangement changes.
 *
 * Kicks on one AND three leave the kick test unable to choose between them.
 * Arrangements change on bar lines, though — a section, a drop, a fill landing —
 * so the phase whose bars show the biggest energy steps between neighbours is
 * the one aligned with the song's own structure. Combined with the kick accent.
 */
export function downbeatPhase(beats: number[], level: number[], frameRate: number, beatsPerBar: number, kickRatios: number[]): number {
  const energyOf = (from: number, to: number) => {
    const a = Math.floor(from * frameRate);
    const b = Math.max(a + 1, Math.floor(to * frameRate));
    let s = 0;
    for (let i = a; i < b; i++) s += level[i] ?? 0;
    return s / (b - a);
  };
  const scores: number[] = [];
  for (let p = 0; p < beatsPerBar; p++) {
    const bars = beats.filter((_, i) => i >= p && (i - p) % beatsPerBar === 0);
    const e = bars.map((t, i) => energyOf(t, bars[i + 1] ?? t + (bars[1] - bars[0] || 2)));
    let steps = 0;
    for (let i = 1; i < e.length; i++) steps += Math.abs(e[i] - e[i - 1]);
    scores.push(steps / Math.max(1, e.length - 1));
  }
  const top = Math.max(...scores) || 1;
  const kTop = Math.max(...kickRatios, 1e-9);
  let best = 0;
  let bestScore = -1;
  for (let p = 0; p < beatsPerBar; p++) {
    const s = scores[p] / top + 0.5 * ((kickRatios[p] ?? 0) / kTop);
    // A near-tie is a genuine ambiguity (kicks on one AND three, no arrangement
    // change): keep the earliest phase rather than a rounding-error winner.
    if (s > bestScore * 1.05) {
      bestScore = s;
      best = p;
    }
  }
  return best;
}
