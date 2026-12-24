// ---------------------------------------------------------------------------
// Mixing — the ASMR layer into the song, sample-exact.
//
// `mixDry` adds each planned hit's rendered samples into a stereo track at
// sample index round(atSec × rate): the same instant the live preview
// schedules it at. `mixTracks` lays that layer over the owner's decoded song
// sample-for-sample — output[i] is made from song[i] and asmr[i], never from
// a shifted index — so the song is never re-timed, only (in Song + ASMR)
// turned down a little so the contacts sit on top without clipping.
//
// Pure. No WebAudio. (The room's convolution runs in an OfflineAudioContext,
// in `export.ts`.)
// ---------------------------------------------------------------------------

import type { PlannedHit } from "./plan";
import type { MixMode } from "./prefs";
import { HitCache, panGains, SONG_DUCK, softClip, WET } from "./synth";

export type Stereo = [Float32Array, Float32Array];

/** Add hits into [L, R] (`length` samples from track sample `from`). */
export function mixDryInto(out: Stereo, hits: PlannedHit[], cache: HitCache, from = 0) {
  const sr = cache.sampleRate;
  const [L, R] = out;
  const n = L.length;
  for (const h of hits) {
    const buf = cache.get(h.spec);
    const at = Math.round(h.atSec * sr) - from;
    if (at >= n || at + buf.length <= 0) continue;
    const [gl, gr] = panGains(h.pan);
    const a = gl * h.gain;
    const b = gr * h.gain;
    const i0 = Math.max(0, -at);
    const i1 = Math.min(buf.length, n - at);
    for (let i = i0; i < i1; i += 1) {
      const s = buf[i];
      L[at + i] += s * a;
      R[at + i] += s * b;
    }
  }
}

export function mixDry(hits: PlannedHit[], cache: HitCache, length: number): Stereo {
  const out: Stereo = [new Float32Array(length), new Float32Array(length)];
  mixDryInto(out, hits, cache);
  return out;
}

/** dry + WET × room → the ASMR layer before its level. */
export function withRoom(dry: Stereo, wet: Stereo | null): Stereo {
  if (!wet) return dry;
  const [L, R] = dry;
  const out: Stereo = [new Float32Array(L.length), new Float32Array(L.length)];
  for (let i = 0; i < L.length; i += 1) {
    out[0][i] = L[i] + WET * (wet[0][i] ?? 0);
    out[1][i] = R[i] + WET * (wet[1][i] ?? 0);
  }
  return out;
}

/** Song gain per mode — the same numbers the live graph uses. */
export function songGainFor(mode: MixMode): number {
  return mode === "asmr" ? 0 : mode === "both" ? SONG_DUCK : 1;
}
/** With no song under it, the layer gets make-up gain (+5 dB) — the soft clipper still guards the top. */
export const ASMR_ALONE = 1.8;
export function asmrGainFor(mode: MixMode, level: number): number {
  return mode === "song" ? 0 : Math.max(0, level) * (mode === "asmr" ? ASMR_ALONE : 1);
}

/**
 * The final mix, sample-aligned. Song only returns the song's own samples
 * untouched; anything with the ASMR layer goes through the soft clipper.
 */
export function mixTracks(song: Stereo, asmr: Stereo | null, mode: MixMode, level: number, length = song[0].length): Stereo {
  const n = Math.min(length, song[0].length);
  if (mode === "song" || !asmr) return [song[0].slice(0, n), song[1].slice(0, n)];
  const sg = songGainFor(mode);
  const ag = asmrGainFor(mode, level);
  const out: Stereo = [new Float32Array(n), new Float32Array(n)];
  for (let c = 0; c < 2; c += 1) {
    const s = song[c];
    const a = asmr[c];
    const o = out[c];
    for (let i = 0; i < n; i += 1) o[i] = softClip(sg * s[i] + ag * (i < a.length ? a[i] : 0));
  }
  return out;
}
