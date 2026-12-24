"use client";

// ---------------------------------------------------------------------------
// Making the actual video file.
//
// The brief is blunt about this: "The final output must be an actual video
// file, not just an interactive browser preview." So this encodes frames.
//
// MP4 is the frame-exact path. The player draws frame i at t = i/fps, WebCodecs
// encodes it to H.264, the owner's own uploaded audio is encoded to AAC (Opus
// where the browser has no AAC encoder) and mp4-muxer writes a fast-start MP4.
// Nothing is real time, so a slow laptop makes the SAME file as a fast one,
// only later — and because the audio is the original buffer rather than
// anything re-synthesised, picture and sound cannot drift: frame i and sample
// i·(rate/fps) are both derived from the same clock.
//
// WebM is a real-time recording through MediaRecorder, which is the honest
// shape for it here: there is no WebM muxer in this repo, and pretending
// otherwise would mean shipping a button that quietly produced MP4. It is
// labelled as the real-time path in the UI for the same reason.
//
// Abort is checked every frame, progress is reported with real counts, and a
// failed encoder configuration steps down through resolutions rather than
// failing at 4K with "unsupported".
// ---------------------------------------------------------------------------

import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { durationOf, sizeFor } from "./film";
// Moved out so the export sheet can ask what this browser supports without
// pulling the renderer, and Three.js, into the first load.
import { bitrateFor, canEncodeFrames, pickVideoCodec, supportedSizes } from "./codecs";

export { canEncodeFrames, supportedSizes };
import { MotionPlayer } from "./player";
import type { MotionFilm } from "./types";
import { mixForExport } from "./worlds/sound/export";
import { mixLabel, type MixPrefs } from "./worlds/sound/prefs";

export interface RenderProgress {
  stage: "preparing" | "audio" | "frames" | "finishing";
  done: number;
  total: number;
  /** One line for the owner. */
  note: string;
}

export interface RenderOptions {
  /** Short edge in pixels: 720, 1080, 1440 or 2160. */
  short?: number;
  fps?: number;
  format?: "mp4" | "webm";
  /** The owner's own track. Without it the video is silent and says so. */
  audio?: AudioBuffer | null;
  /**
   * The ASMR layer: every landing's contact sound, mixed with the song as the
   * owner picked on the stage (Song + ASMR / ASMR only / Song only). The song
   * is read sample-for-sample, never re-timed. Absent = Song only.
   */
  asmr?: MixPrefs | null;
  onProgress?: (p: RenderProgress) => void;
  signal?: AbortSignal;
}

export interface RenderResult {
  blob: Blob;
  type: string;
  width: number;
  height: number;
  seconds: number;
  fps: number;
  method: "webcodecs" | "recorder";
  /** Anything that degraded, in plain words. */
  notes: string[];
}

const yieldUI = () => new Promise<void>((r) => setTimeout(r, 0));


async function pickAudioCodec(sampleRate: number): Promise<{ cfg: AudioEncoderConfig; mux: "aac" | "opus" } | null> {
  if (typeof AudioEncoder === "undefined") return null;
  for (const t of [
    { cfg: { codec: "mp4a.40.2", sampleRate, numberOfChannels: 2, bitrate: 192_000 } as AudioEncoderConfig, mux: "aac" as const },
    { cfg: { codec: "opus", sampleRate, numberOfChannels: 2, bitrate: 160_000 } as AudioEncoderConfig, mux: "opus" as const },
  ]) {
    try {
      if ((await AudioEncoder.isConfigSupported(t.cfg)).supported) return t;
    } catch {
      /* next */
    }
  }
  return null;
}

/**
 * Render the film to a video file.
 *
 * Steps down rather than failing: 4K that the encoder refuses becomes 1440p
 * with a note, a missing AAC encoder becomes Opus, and a browser with no
 * WebCodecs at all records in real time. The owner always gets a file and
 * always gets told what they got.
 */
export async function renderFilm(film: MotionFilm, opts: RenderOptions = {}): Promise<RenderResult> {
  const fps = opts.fps ?? 30;
  const want = opts.short ?? 1080;
  const seconds = durationOf(film);
  const notes: string[] = [];
  if (seconds <= 0) throw new Error("This film has no scenes yet — upload a song and direct it first.");

  opts.onProgress?.({ stage: "preparing", done: 0, total: 1, note: "Setting up the encoder…" });

  const audio = await withAsmr(film, opts, seconds, notes);

  if (opts.format === "webm" || !canEncodeFrames()) {
    if (opts.format !== "webm") notes.push("This browser has no frame encoder, so the film was recorded in real time. Chrome or Edge make a frame-exact MP4.");
    const { width, height } = sizeFor(film, want);
    const player = new MotionPlayer({ width, height, quality: "final" });
    try {
      player.setFilm(film);
      return { ...(await recordRealtime(player, { width, height, fps, seconds, audio, opts })), notes };
    } finally {
      player.dispose();
    }
  }

  // Step down until the encoder accepts a size.
  let short = want;
  let cfg: VideoEncoderConfig | null = null;
  let width = 0;
  let height = 0;
  for (const candidate of [want, 1440, 1080, 720].filter((s, i, arr) => s <= want && arr.indexOf(s) === i)) {
    const size = sizeFor(film, candidate);
    cfg = await pickVideoCodec(size.width, size.height, fps, bitrateFor(size.width, size.height, fps));
    if (cfg) {
      short = candidate;
      width = size.width;
      height = size.height;
      break;
    }
  }
  if (!cfg) throw new Error("This browser's video encoder refused every size. Try Chrome or Edge, or render it on your PC.");
  if (short !== want) notes.push(`${want}p was refused by this browser's encoder, so it rendered at ${short}p.`);

  const sampleRate = audio?.sampleRate ?? 48000;
  const acodec = audio ? await pickAudioCodec(sampleRate) : null;
  if (audio && !acodec) notes.push("No audio encoder was available, so the file is silent. The preview still plays with sound.");
  if (!audio) notes.push("The song wasn't loaded in this tab, so the file is silent. Re-open the project and play it once first.");
  if (acodec?.mux === "opus") notes.push("AAC wasn't available, so the audio is Opus-in-MP4. Most players handle it; re-render in Chrome for AAC.");

  const player = new MotionPlayer({ width, height, quality: "final" });
  try {
    player.setFilm(film);
    const out = await encodeFrames(player, {
      width,
      height,
      fps,
      seconds,
      vcfg: cfg,
      acodec,
      audio,
      opts,
    });
    return { ...out, notes };
  } finally {
    player.dispose();
  }
}

/**
 * The song with the ASMR layer mixed in, as a new buffer — or the song itself
 * for Song only, a film without a world, or when mixing fails (with a note).
 * Rendered from the same planned hits and the same synth samples the stage
 * plays, so the file sounds like the preview.
 */
async function withAsmr(film: MotionFilm, opts: RenderOptions, seconds: number, notes: string[]): Promise<AudioBuffer | null> {
  const song = opts.audio ?? null;
  const mix = opts.asmr;
  if (!song || !film.world || !mix || mix.mode === "song" || typeof AudioBuffer === "undefined") return song;
  opts.onProgress?.({ stage: "audio", done: 0, total: 1, note: "Mixing the ASMR layer — a contact sound on every landing…" });
  try {
    const m = await mixForExport(film.world, song, mix, seconds, {
      signal: opts.signal,
      onHits: (done, total) => opts.onProgress?.({ stage: "audio", done, total, note: `Contact sounds: ${done} of ${total}` }),
    });
    if (!m) return song;
    const buf = new AudioBuffer({ length: m.left.length, numberOfChannels: 2, sampleRate: m.sampleRate });
    buf.copyToChannel(m.left as Float32Array<ArrayBuffer>, 0);
    buf.copyToChannel(m.right as Float32Array<ArrayBuffer>, 1);
    notes.push(`Sound: ${mixLabel(mix)} — ${m.hits} contact sounds, each on its landing's note.`);
    return buf;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    notes.push("The ASMR contact sounds could not be mixed in this browser, so the file has your song only.");
    return song;
  }
}

async function encodeFrames(
  player: MotionPlayer,
  a: {
    width: number;
    height: number;
    fps: number;
    seconds: number;
    vcfg: VideoEncoderConfig;
    acodec: { cfg: AudioEncoderConfig; mux: "aac" | "opus" } | null;
    audio: AudioBuffer | null;
    opts: RenderOptions;
  },
): Promise<Omit<RenderResult, "notes">> {
  const { width, height, fps, seconds, opts } = a;
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: "avc", width, height, frameRate: fps },
    ...(a.acodec && a.audio
      ? { audio: { codec: a.acodec.mux, sampleRate: a.audio.sampleRate, numberOfChannels: 2 } }
      : {}),
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  let failure: Error | null = null;
  const fail = (e: unknown) => {
    failure = e instanceof Error ? e : new Error(String(e));
  };

  const venc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: fail });
  venc.configure(a.vcfg);

  let aenc: AudioEncoder | null = null;
  if (a.acodec && a.audio) {
    aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: fail });
    aenc.configure(a.acodec.cfg);

    // Audio first: it is quick, and then the frames own the progress bar.
    opts.onProgress?.({ stage: "audio", done: 0, total: 1, note: "Encoding the song…" });
    const total = Math.min(a.audio.length, Math.ceil(seconds * a.audio.sampleRate));
    const left = a.audio.getChannelData(0);
    const right = a.audio.numberOfChannels > 1 ? a.audio.getChannelData(1) : left;
    const block = 2048;
    for (let i = 0; i < total; i += block) {
      if (opts.signal?.aborted) throw new DOMException("Render cancelled.", "AbortError");
      const n = Math.min(block, total - i);
      const planar = new Float32Array(n * 2);
      planar.set(left.subarray(i, i + n), 0);
      planar.set(right.subarray(i, i + n), n);
      const data = new AudioData({
        format: "f32-planar",
        sampleRate: a.audio.sampleRate,
        numberOfFrames: n,
        numberOfChannels: 2,
        timestamp: Math.round((i / a.audio.sampleRate) * 1e6),
        data: planar,
      });
      aenc.encode(data);
      data.close();
      if (i % (block * 64) === 0) await yieldUI();
    }
    opts.onProgress?.({ stage: "audio", done: 1, total: 1, note: "Song encoded." });
  }

  const frames = Math.round(seconds * fps);
  const dur = Math.round(1e6 / fps);
  for (let i = 0; i < frames; i += 1) {
    if (opts.signal?.aborted) throw new DOMException("Render cancelled.", "AbortError");
    if (failure) throw failure;
    player.render(i / fps);
    const frame = new VideoFrame(player.canvas, { timestamp: i * dur, duration: dur });
    venc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    while (venc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 4));
    if (i % 3 === 0) {
      opts.onProgress?.({ stage: "frames", done: i + 1, total: frames, note: `Frame ${i + 1} of ${frames}` });
      await yieldUI();
    }
  }

  opts.onProgress?.({ stage: "finishing", done: frames, total: frames, note: "Writing the file…" });
  await venc.flush();
  if (aenc) await aenc.flush();
  if (failure) throw failure;
  venc.close();
  aenc?.close();
  muxer.finalize();
  const buf = (muxer.target as ArrayBufferTarget).buffer;
  return { blob: new Blob([buf], { type: "video/mp4" }), type: "video/mp4", width, height, seconds, fps, method: "webcodecs" };
}

/**
 * The real-time path.
 *
 * Plays the film once while recording the canvas and the audio together. Used
 * for WebM and for browsers with no WebCodecs. It is honest about being real
 * time: it takes exactly as long as the song.
 */
async function recordRealtime(
  player: MotionPlayer,
  a: { width: number; height: number; fps: number; seconds: number; audio: AudioBuffer | null; opts: RenderOptions },
): Promise<Omit<RenderResult, "notes">> {
  if (typeof MediaRecorder === "undefined" || !player.canvas.captureStream) {
    throw new Error("This browser can't make video files at all. Try Chrome or Edge, or render it on your PC.");
  }
  const prefer = a.opts.format === "webm"
    ? ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
    : ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
  const type = prefer.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";

  const ac = new AudioContext();
  const tracks: MediaStreamTrack[] = [...player.canvas.captureStream(a.fps).getVideoTracks()];
  let src: AudioBufferSourceNode | null = null;
  if (a.audio) {
    const dest = ac.createMediaStreamDestination();
    src = ac.createBufferSource();
    src.buffer = a.audio;
    src.connect(dest);
    tracks.push(...dest.stream.getAudioTracks());
  }

  const rec = new MediaRecorder(new MediaStream(tracks), type ? { mimeType: type, videoBitsPerSecond: bitrateFor(a.width, a.height, a.fps) } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));

  player.render(0);
  rec.start(250);
  const t0 = ac.currentTime + 0.06;
  src?.start(t0);
  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (a.opts.signal?.aborted) return reject(new DOMException("Render cancelled.", "AbortError"));
      const t = ac.currentTime - t0;
      player.render(Math.max(0, t));
      a.opts.onProgress?.({ stage: "frames", done: Math.min(a.seconds, Math.max(0, t)), total: a.seconds, note: `Recording — ${Math.max(0, Math.round(a.seconds - t))}s left` });
      if (t >= a.seconds) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }).finally(() => {
    rec.stop();
    void ac.close();
  });
  await stopped;

  const mime = (type.split(";")[0] || "video/webm") as string;
  return { blob: new Blob(chunks, { type: mime }), type: mime, width: a.width, height: a.height, seconds: a.seconds, fps: a.fps, method: "recorder" };
}

/** A still of one moment, for the project thumbnail. */
export function grabThumb(film: MotionFilm, atSec: number, width = 480): string {
  const { width: w, height: h } = sizeFor(film, film.aspect === "9:16" ? width : Math.round((width * 9) / 16));
  const player = new MotionPlayer({ width: Math.min(w, 640), height: Math.min(h, 640), quality: "medium" });
  try {
    player.setFilm(film);
    player.render(atSec);
    return player.canvas.toDataURL("image/jpeg", 0.7);
  } catch {
    return "";
  } finally {
    player.dispose();
  }
}
