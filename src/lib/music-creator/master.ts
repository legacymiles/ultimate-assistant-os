// ---------------------------------------------------------------------------
// Music Creator — the mastering pass.
//
// Everything upstream is generation; this is the one stage that is ordinary
// audio engineering. A finished mix is replayed through ffmpeg with a loudness
// target and a true-peak limiter, then encoded at 320 kbps so the file that
// leaves the studio is the same one that plays in the library.
//
// One-pass loudnorm is used rather than two-pass because the mix is already
// available as bytes and the extra analysis pass would double the wait for a
// few tenths of a LU of accuracy. The note says so rather than pretending it
// is a full mastering chain.
// ---------------------------------------------------------------------------

import "server-only";

import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";

/** −14 LUFS integrated, −1.5 dBTP, the usual streaming target. */
export const MASTER_I = -14;
export const MASTER_TP = -1.5;
export const MASTER_LRA = 11;

export interface MasterResult {
  bytes: Buffer;
  ext: "mp3";
}

/**
 * Run the mastering filter over finished audio.
 *
 * Null when ffmpeg is missing or fails; the caller then keeps the unmastered
 * mix rather than losing the song.
 */
export function masterAudio(input: Buffer, opts: { targetLufs?: number } = {}): Promise<MasterResult | null> {
  const bin = ffmpegPath as unknown as string | null;
  if (!bin || !input.length) return Promise.resolve(null);
  const I = Number.isFinite(opts.targetLufs) ? Math.max(-24, Math.min(-8, opts.targetLufs as number)) : MASTER_I;
  const filter = `loudnorm=I=${I}:TP=${MASTER_TP}:LRA=${MASTER_LRA},alimiter=limit=0.891`;

  return new Promise((resolve) => {
    const proc = spawn(bin, [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      "pipe:0",
      "-vn",
      "-af",
      filter,
      "-ar",
      "44100",
      "-ac",
      "2",
      "-codec:a",
      "libmp3lame",
      "-b:a",
      "320k",
      "-f",
      "mp3",
      "pipe:1",
    ]);
    const out: Buffer[] = [];
    proc.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    proc.on("error", () => resolve(null));
    proc.on("close", (code) => {
      resolve(code === 0 && out.length ? { bytes: Buffer.concat(out), ext: "mp3" } : null);
    });
    proc.stdin.on("error", () => {});
    proc.stdin.end(input);
  });
}
