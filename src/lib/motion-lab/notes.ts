// ---------------------------------------------------------------------------
// Pitch, notes and chords — the one piece of listening this app had to add.
//
// `src/lib/seedance/audio/` already measures tempo, bar lines, sections and the
// drum kit, and Motion Lab uses all of it. What it does not measure is PITCH,
// and pitch is the whole difference between a visualiser and what the owner
// actually asked for: "The ball should sometimes hit objects precisely on
// individual notes, not merely on every beat." A kick lane can tell you when
// to bounce. Only a note can tell you WHICH chime to ring.
//
// How it works, and what it honestly is:
//
//   - Hann-windowed FFT frames (2048 @ 22.05 kHz: 93 ms window, 23 ms hop).
//   - Harmonic Product Spectrum for f0, scored as a SUM OF LOGS with a floor
//     rather than a raw product: every harmonic series still collapses onto
//     its fundamental, but an instrument missing its 4th harmonic pays a
//     bounded penalty instead of being zeroed out and losing to leakage an
//     octave up. The winning bin is then refined by parabolic interpolation on
//     the raw magnitude spectrum, so the estimate is finer than one 10.8 Hz
//     bin — without that, everything below A3 snaps to the wrong semitone.
//   - Confidence is the share of the band's energy sitting in that harmonic
//     series, against what a flat spectrum would put there by chance. Noise
//     scores ~0; a clean tone scores ~1.
//   - A note is a RUN of frames agreeing within ±0.6 semitones for at least
//     60 ms. Runs shorter than that are vibrato, bleed, or a cymbal.
//   - Chords come from a chroma vector (the spectrum folded onto 12 pitch
//     classes) matched against major and minor triad templates.
//
// What it is NOT: source separation. A bass line and a lead an octave apart
// both land in the spectrum, and HPS picks whichever is louder; a dense mix
// yields fewer, less confident notes. That is why every note carries a
// `confidence`, and why the choreographer spends its tuned chimes on the top
// of that list and lets the rest become sparks. A wrong note placed as a
// visible piano key is far worse than a note not placed at all.
//
// Pure and synchronous: it takes samples and gives numbers. Tested against
// synthesised tones of known frequency.
// ---------------------------------------------------------------------------

import type { ChordEvent, InstrumentActivity, NoteEvent } from "./types";

/** Window size. 93 ms at 22.05 kHz — long enough to resolve a bass note. */
export const PITCH_FRAME = 2048;
/** Hop. 23 ms, so a 16th note at 160 BPM still gets four frames. */
export const PITCH_HOP = 512;
/** How many harmonics the HPS score folds down. */
const HARMONICS = 4;
/** The pitch range we believe. 55 Hz (A1) to 2093 Hz (C7). */
const MIN_HZ = 55;
const MAX_HZ = 2093;

// ---------------------------------------------------------------------------
// FFT — iterative radix-2 Cooley–Tukey, in place
// ---------------------------------------------------------------------------

export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const ang = (-2 * Math.PI) / size;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = size >> 1;
    for (let i = 0; i < n; i += size) {
      let cr = 1;
      let ci = 0;
      for (let j = 0; j < half; j += 1) {
        const ar = re[i + j];
        const ai = im[i + j];
        const br = re[i + j + half] * cr - im[i + j + half] * ci;
        const bi = re[i + j + half] * ci + im[i + j + half] * cr;
        re[i + j] = ar + br;
        im[i + j] = ai + bi;
        re[i + j + half] = ar - br;
        im[i + j + half] = ai - bi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

const hann = (n: number): Float32Array => {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i += 1) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
  return w;
};

const WINDOW = hann(PITCH_FRAME);

/** One frame's magnitude spectrum. Reuses its scratch buffers. */
function spectrumInto(
  samples: Float32Array,
  at: number,
  re: Float32Array,
  im: Float32Array,
  mag: Float32Array,
): void {
  for (let i = 0; i < PITCH_FRAME; i += 1) {
    const s = at + i < samples.length ? samples[at + i] : 0;
    re[i] = s * WINDOW[i];
    im[i] = 0;
  }
  fft(re, im);
  for (let i = 0; i < mag.length; i += 1) mag[i] = Math.hypot(re[i], im[i]);
}

// ---------------------------------------------------------------------------
// Pitch
// ---------------------------------------------------------------------------

export const hzToMidi = (hz: number): number => 69 + 12 * Math.log2(hz / 440);
export const midiToHz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

/** "C#4" for MIDI 61. */
export function noteName(midi: number): string {
  const m = Math.round(midi);
  return `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}

export interface PitchFrame {
  atSec: number;
  hz: number;
  /** 0–1. Mean energy of this frame relative to the loudest frame. */
  level: number;
  /** 0–1. Share of band energy in this pitch's harmonics, vs. flat. */
  confidence: number;
}

/**
 * The strongest pitch in every frame of the track.
 *
 * A frame with no credible pitch gets hz = 0, which is a real answer: drums
 * alone, silence, and a wash of noise all genuinely have no note in them, and
 * saying so is better than reporting the loudest bin.
 */
export function pitchTrack(samples: Float32Array, sampleRate: number): PitchFrame[] {
  const bins = PITCH_FRAME >> 1;
  const re = new Float32Array(PITCH_FRAME);
  const im = new Float32Array(PITCH_FRAME);
  const mag = new Float32Array(bins);
  const hps = new Float32Array(bins);
  const binHz = sampleRate / PITCH_FRAME;
  const lo = Math.max(1, Math.floor(MIN_HZ / binHz));
  const hi = Math.min(bins - 2, Math.ceil(MAX_HZ / binHz));

  const out: PitchFrame[] = [];
  let loudest = 1e-9;

  for (let at = 0; at + PITCH_FRAME <= samples.length; at += PITCH_HOP) {
    spectrumInto(samples, at, re, im, mag);

    let energy = 0;
    for (let i = lo; i <= hi; i += 1) energy += mag[i];
    energy /= Math.max(1, hi - lo);
    if (energy > loudest) loudest = energy;

    // Harmonic Product Spectrum, in the LOG domain with a floor.
    //
    // Plain HPS multiplies the raw magnitudes, which means one missing
    // harmonic multiplies the whole candidate by ~0 and the true fundamental
    // loses to leakage noise. A real instrument routinely lacks its 4th or
    // 5th harmonic, so that failure is the common case, not the rare one: a
    // 110 Hz tone with three harmonics reported as 220 Hz — exactly an octave
    // out — until this was changed. Summing log(1 + mag/floor) instead makes a
    // missing harmonic cost a bounded penalty, and the fundamental keeps the
    // most harmonics of any candidate, so it still wins.
    const floor = Math.max(1e-9, energy * 0.25);
    hps.fill(0);
    for (let i = lo; i <= hi; i += 1) {
      let p = 0;
      for (let k = 1; k <= HARMONICS; k += 1) {
        const j = Math.round(i * k);
        if (j >= bins - 1) break;
        // Take the best of three bins: an integer multiple of a fractional
        // fundamental drifts off the true harmonic by a bin or two up high.
        const m = Math.max(mag[j - 1], mag[j], mag[j + 1]);
        p += Math.log(1 + m / floor);
      }
      hps[i] = p;
    }

    let best = lo;
    let bestV = 0;
    for (let i = lo; i <= hi; i += 1) {
      if (hps[i] > bestV) {
        bestV = hps[i];
        best = i;
      }
    }

    // Refine on the RAW spectrum, not on the HPS score. The HPS peak is a
    // sum of logs and has no particular shape; the raw magnitude peak of a
    // Hann-windowed sinusoid is a clean parabola, and 10.8 Hz is more than a
    // semitone at the bottom of the range, so this is what makes a bass note
    // land on the right key instead of the one next door.
    let peak = best;
    for (let i = Math.max(1, best - 2); i <= Math.min(bins - 2, best + 2); i += 1) {
      if (mag[i] > mag[peak]) peak = i;
    }
    const y0 = mag[peak - 1] ?? 0;
    const y1 = mag[peak];
    const y2 = mag[peak + 1] ?? 0;
    const denom = y0 - 2 * y1 + y2;
    const shift = Math.abs(denom) > 1e-20 ? (0.5 * (y0 - y2)) / denom : 0;
    const hz = (peak + Math.max(-0.5, Math.min(0.5, shift))) * binHz;

    // Confidence is how much of the band's energy actually sits in this
    // candidate's harmonic series, measured against what a flat spectrum
    // would put there by chance. A tone concentrates nearly everything into
    // its harmonics and reads near 1; white noise reads near 0, which is the
    // honest answer — peak-to-mean on the HPS score cannot tell them apart,
    // because a product of five random numbers is spiky by nature.
    let total = 0;
    for (let i = lo; i <= hi; i += 1) total += mag[i];
    let harmonic = 0;
    let taken = 0;
    for (let k = 1; k <= HARMONICS; k += 1) {
      const j = Math.round(peak * k);
      if (j >= bins - 1) break;
      harmonic += mag[j - 1] + mag[j] + mag[j + 1];
      taken += 3;
    }
    const flat = Math.max(1e-6, taken / Math.max(1, hi - lo + 1));
    const share = total > 1e-20 ? Math.min(1, harmonic / total) : 0;
    const confidence = Math.max(0, Math.min(1, (share / flat - 1) / 6));

    out.push({
      atSec: at / sampleRate,
      hz: confidence > 0.12 && hz >= MIN_HZ && hz <= MAX_HZ ? hz : 0,
      level: energy,
      confidence,
    });
  }

  for (const f of out) f.level = Math.min(1, f.level / loudest);
  return out;
}

/**
 * Pitch frames grouped into notes.
 *
 * The rule is stability, not loudness: a run of frames whose pitch agrees
 * within `tolerance` semitones is one note. Vibrato stays inside a note
 * because it is narrow; a real note change breaks the run because it is at
 * least a semitone.
 */
export function notesFrom(
  frames: PitchFrame[],
  opts: { minSec?: number; tolerance?: number; minConfidence?: number } = {},
): NoteEvent[] {
  const minSec = opts.minSec ?? 0.06;
  const tolerance = opts.tolerance ?? 0.6;
  const minConfidence = opts.minConfidence ?? 0.2;

  const notes: NoteEvent[] = [];
  let run: PitchFrame[] = [];
  let anchor = 0;

  const flush = (endSec: number) => {
    if (run.length) {
      const strong = run.filter((f) => f.confidence >= minConfidence);
      const use = strong.length >= Math.max(2, run.length * 0.5) ? strong : run;
      const mid = median(use.map((f) => hzToMidi(f.hz)));
      const dur = endSec - run[0].atSec;
      if (dur >= minSec && Number.isFinite(mid)) {
        notes.push({
          atSec: round3(run[0].atSec),
          endSec: round3(endSec),
          midi: Math.round(mid),
          hz: round3(midiToHz(Math.round(mid))),
          strength: round3(Math.max(...use.map((f) => f.level))),
          confidence: round3(mean(use.map((f) => f.confidence))),
        });
      }
    }
    run = [];
  };

  for (const f of frames) {
    if (!f.hz || f.confidence < minConfidence * 0.6) {
      flush(f.atSec);
      continue;
    }
    const midi = hzToMidi(f.hz);
    if (!run.length) {
      run = [f];
      anchor = midi;
      continue;
    }
    if (Math.abs(midi - anchor) <= tolerance) {
      run.push(f);
      // Track the run's own centre so a slow glide does not snap back.
      anchor = anchor * 0.82 + midi * 0.18;
    } else {
      flush(f.atSec);
      run = [f];
      anchor = midi;
    }
  }
  flush(frames.length ? frames[frames.length - 1].atSec + PITCH_HOP / 22050 : 0);
  return notes;
}

// ---------------------------------------------------------------------------
// Chroma and chords
// ---------------------------------------------------------------------------

/**
 * The spectrum folded onto 12 pitch classes, one vector per `windowSec`.
 *
 * Magnitudes are weighted by how close a bin sits to the centre of its
 * semitone, which stops a slightly-sharp instrument smearing across two
 * classes and making every chord read as a cluster.
 */
export function chromagram(
  samples: Float32Array,
  sampleRate: number,
  windowSec = 0.5,
): { atSec: number; chroma: number[] }[] {
  const bins = PITCH_FRAME >> 1;
  const re = new Float32Array(PITCH_FRAME);
  const im = new Float32Array(PITCH_FRAME);
  const mag = new Float32Array(bins);
  const binHz = sampleRate / PITCH_FRAME;
  const perWindow = Math.max(1, Math.round((windowSec * sampleRate) / PITCH_HOP));

  const out: { atSec: number; chroma: number[] }[] = [];
  let acc = new Array(12).fill(0) as number[];
  let n = 0;
  let startSec = 0;

  for (let at = 0; at + PITCH_FRAME <= samples.length; at += PITCH_HOP) {
    if (n === 0) startSec = at / sampleRate;
    spectrumInto(samples, at, re, im, mag);
    for (let i = 2; i < bins; i += 1) {
      const hz = i * binHz;
      if (hz < 65 || hz > 2200) continue;
      const midi = hzToMidi(hz);
      const nearest = Math.round(midi);
      const off = Math.abs(midi - nearest);
      if (off > 0.4) continue;
      acc[((nearest % 12) + 12) % 12] += mag[i] * (1 - off / 0.4);
    }
    n += 1;
    if (n >= perWindow) {
      const peak = Math.max(...acc, 1e-12);
      out.push({ atSec: round3(startSec), chroma: acc.map((v) => round3(v / peak)) });
      acc = new Array(12).fill(0);
      n = 0;
    }
  }
  return out;
}

const MAJOR = [0, 4, 7];
const MINOR = [0, 3, 7];

/**
 * Chord spans from a chromagram.
 *
 * Plain triad template matching, then neighbouring windows with the same
 * answer are merged. Honest limits: it finds triads, so it will call a 7th
 * chord by its triad and it has no opinion about inversions. For choosing
 * when the LIGHTING changes colour, a triad is plenty.
 */
export function chordsFrom(
  windows: { atSec: number; chroma: number[] }[],
  windowSec = 0.5,
): ChordEvent[] {
  const raw = windows.map((w) => {
    let best = { root: 0, minor: false, score: -1 };
    for (let root = 0; root < 12; root += 1) {
      for (const minor of [false, true]) {
        const tpl = minor ? MINOR : MAJOR;
        let inChord = 0;
        for (const iv of tpl) inChord += w.chroma[(root + iv) % 12];
        let out = 0;
        for (let i = 0; i < 12; i += 1) if (!tpl.includes((i - root + 12) % 12)) out += w.chroma[i];
        const score = inChord / 3 - (out / 9) * 0.7;
        if (score > best.score) best = { root, minor, score };
      }
    }
    return { atSec: w.atSec, ...best };
  });

  const out: ChordEvent[] = [];
  for (const r of raw) {
    const last = out[out.length - 1];
    if (last && last.root === r.root && last.minor === r.minor) {
      last.endSec = round3(r.atSec + windowSec);
      last.confidence = round3(Math.max(last.confidence, clamp01(r.score)));
      continue;
    }
    out.push({
      atSec: r.atSec,
      endSec: round3(r.atSec + windowSec),
      root: r.root,
      minor: r.minor,
      confidence: round3(clamp01(r.score)),
    });
  }
  // A chord nobody held for half a bar is noise between two real ones.
  return out.filter((c) => c.endSec - c.atSec >= windowSec * 1.5 || c.confidence > 0.5);
}

/** "F#m" / "A". */
export function chordName(c: { root: number; minor: boolean }): string {
  return `${NOTE_NAMES[((c.root % 12) + 12) % 12]}${c.minor ? "m" : ""}`;
}

// ---------------------------------------------------------------------------
// Who is playing
// ---------------------------------------------------------------------------

/**
 * Low / mid / high / vocal activity, one value per bar.
 *
 * The three bands are measured. `vocal` is a reasoned guess and is labelled as
 * one everywhere it is used: a sustained, confidently-pitched 200–1200 Hz
 * voice with energy above it in the 2–5 kHz consonant region reads as singing.
 * A lead synth holding a long note reads the same way, which is a limitation
 * the choreographer can live with — both deserve the same treatment on screen.
 */
export function instrumentActivity(
  samples: Float32Array,
  sampleRate: number,
  bars: number[],
  durationSec: number,
  pitch: PitchFrame[],
): InstrumentActivity {
  const edges = bars.length >= 2 ? [...bars, durationSec] : [0, durationSec];
  const bins = PITCH_FRAME >> 1;
  const re = new Float32Array(PITCH_FRAME);
  const im = new Float32Array(PITCH_FRAME);
  const mag = new Float32Array(bins);
  const binHz = sampleRate / PITCH_FRAME;

  const low: number[] = [];
  const mid: number[] = [];
  const high: number[] = [];
  const vocal: number[] = [];

  for (let b = 0; b < edges.length - 1; b += 1) {
    const from = Math.floor(edges[b] * sampleRate);
    const to = Math.min(samples.length, Math.floor(edges[b + 1] * sampleRate));
    let l = 0;
    let m = 0;
    let h = 0;
    let consonant = 0;
    let frames = 0;
    // Three probes per bar is enough for an activity curve and keeps a
    // four-minute track under a second of work.
    const step = Math.max(PITCH_HOP, Math.floor((to - from - PITCH_FRAME) / 3));
    for (let at = from; at + PITCH_FRAME <= to; at += step) {
      spectrumInto(samples, at, re, im, mag);
      for (let i = 1; i < bins; i += 1) {
        const hz = i * binHz;
        const v = mag[i];
        if (hz < 250) l += v;
        else if (hz < 2000) m += v;
        else h += v;
        if (hz >= 2000 && hz <= 5000) consonant += v;
      }
      frames += 1;
    }
    const total = l + m + h || 1;
    low.push(round3(l / total));
    mid.push(round3(m / total));
    high.push(round3(h / total));

    // Sustained confident pitch in the voice register, with consonants above.
    const inBar = pitch.filter((p) => p.atSec >= edges[b] && p.atSec < edges[b + 1] && p.hz > 0);
    const sung = inBar.filter((p) => p.hz >= 150 && p.hz <= 1200 && p.confidence > 0.3);
    const held = inBar.length ? sung.length / inBar.length : 0;
    const bright = frames ? consonant / (total || 1) : 0;
    vocal.push(round3(clamp01(held * 0.75 + Math.min(1, bright * 4) * 0.25)));
  }

  return { low, mid, high, vocal };
}

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const round3 = (n: number) => Math.round(n * 1000) / 1000;

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const i = s.length >> 1;
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}
