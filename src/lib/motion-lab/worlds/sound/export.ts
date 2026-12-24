// ---------------------------------------------------------------------------
// The ASMR layer for the MP4 — the same hits, the same samples, the same room.
//
// 1. plan the hits (the same list the preview schedules),
// 2. add their rendered samples into a stereo track at round(atSec × rate),
// 3. run that track through the SAME room impulse in an OfflineAudioContext's
//    ConvolverNode (normalize off, as live),
// 4. lay it over the owner's decoded song sample-for-sample (`mixTracks`).
//
// The song buffer is only ever read index-for-index: never resampled, never
// shifted, never re-timed. Without an OfflineAudioContext (Node, old
// browsers) the room is skipped and the dry layer is used — still on time.
// ---------------------------------------------------------------------------

import type { WorldFilm } from "../film";
import { mixDryInto, mixTracks, withRoom, type Stereo } from "./mix";
import { planHits, type PlannedHit } from "./plan";
import type { MixPrefs } from "./prefs";
import { HitCache, roomImpulse } from "./synth";

const yieldUI = () => new Promise<void>((r) => setTimeout(r, 0));

/** Convolve a stereo track with the room, offline. Null when this runtime has no OfflineAudioContext. */
export async function roomOf(dry: Stereo, sampleRate: number): Promise<Stereo | null> {
  const OAC = (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
  if (!OAC || !dry[0].length) return null;
  const n = dry[0].length;
  const ctx = new OAC(2, n, sampleRate);
  const src = ctx.createBuffer(2, n, sampleRate);
  src.copyToChannel(dry[0] as Float32Array<ArrayBuffer>, 0);
  src.copyToChannel(dry[1] as Float32Array<ArrayBuffer>, 1);
  const [irL, irR] = roomImpulse(sampleRate);
  const ir = ctx.createBuffer(2, irL.length, sampleRate);
  ir.copyToChannel(irL as Float32Array<ArrayBuffer>, 0);
  ir.copyToChannel(irR as Float32Array<ArrayBuffer>, 1);
  const conv = ctx.createConvolver();
  conv.normalize = false;
  conv.buffer = ir;
  const node = ctx.createBufferSource();
  node.buffer = src;
  node.connect(conv);
  conv.connect(ctx.destination);
  node.start(0);
  const out = await ctx.startRendering();
  return [out.getChannelData(0).slice(), out.getChannelData(1).slice()];
}

/**
 * The ASMR layer (before its level) for `length` samples of a film at `sampleRate`.
 * Yields to the page every few dozen hits so a long song never freezes the tab.
 */
export async function asmrLayer(
  hits: PlannedHit[],
  sampleRate: number,
  length: number,
  opts: { signal?: AbortSignal; room?: boolean; onHits?: (done: number, total: number) => void } = {},
): Promise<Stereo> {
  const cache = new HitCache(sampleRate);
  const dry: Stereo = [new Float32Array(length), new Float32Array(length)];
  const step = 48;
  for (let i = 0; i < hits.length; i += step) {
    if (opts.signal?.aborted) throw new DOMException("Render cancelled.", "AbortError");
    mixDryInto(dry, hits.slice(i, i + step), cache);
    opts.onHits?.(Math.min(hits.length, i + step), hits.length);
    await yieldUI();
  }
  if (opts.room === false) return dry;
  return withRoom(dry, await roomOf(dry, sampleRate));
}

export interface MixedAudio {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  hits: number;
}

/**
 * The export's audio: the song and the ASMR layer, mixed as the owner picked.
 * Returns null for Song only — the caller then uses the song buffer itself.
 */
export async function mixForExport(
  world: WorldFilm,
  song: AudioBuffer,
  mix: MixPrefs,
  seconds: number,
  opts: { signal?: AbortSignal; onHits?: (done: number, total: number) => void } = {},
): Promise<MixedAudio | null> {
  if (mix.mode === "song") return null;
  const sr = song.sampleRate;
  const length = Math.min(song.length, Math.ceil(seconds * sr));
  const hits = planHits(world);
  const layer = await asmrLayer(hits, sr, length, opts);
  const left = song.getChannelData(0);
  const right = song.numberOfChannels > 1 ? song.getChannelData(1) : left;
  const [L, R] = mixTracks([left, right], layer, mix.mode, mix.level, length);
  return { left: L, right: R, sampleRate: sr, hits: hits.length };
}
