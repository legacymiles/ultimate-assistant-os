/**
 * What this browser can encode.
 *
 * Its own file, apart from encode.ts, for one reason: the export sheet asks
 * these questions the moment it opens, and encode.ts reaches the renderer,
 * which reaches Three.js. Half a megabyte of 3D engine should not be the
 * price of asking "can this machine make an MP4?". Nothing here imports the
 * renderer, so the answer costs a few lines.
 */
import { sizeFor } from "./film";
import type { MotionFilm } from "./types";

/** True when this browser can make the file frame by frame. */
export function canEncodeFrames(): boolean {
  return typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined" && typeof AudioEncoder !== "undefined";
}

export const bitrateFor = (w: number, h: number, fps: number) => Math.min(80_000_000, Math.round(w * h * fps * 0.11));

export async function pickVideoCodec(width: number, height: number, fps: number, bitrate: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined") return null;
  // High profile first: level 5.2 covers 4K, and the lower ones are there so a
  // modest machine still gets a file rather than an error.
  for (const codec of ["avc1.640034", "avc1.640028", "avc1.4d0028", "avc1.42002a", "avc1.42001f"]) {
    const cfg: VideoEncoderConfig = { codec, width, height, bitrate, framerate: fps, avc: { format: "avc" } };
    try {
      if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg;
    } catch {
      /* next */
    }
  }
  return null;
}

/** The resolutions this browser will actually accept for an aspect. */
export async function supportedSizes(film: MotionFilm, fps = 30): Promise<number[]> {
  const out: number[] = [];
  for (const short of [720, 1080, 1440, 2160]) {
    const { width, height } = sizeFor(film, short);
    if (await pickVideoCodec(width, height, fps, bitrateFor(width, height, fps))) out.push(short);
  }
  return out.length ? out : [720];
}
