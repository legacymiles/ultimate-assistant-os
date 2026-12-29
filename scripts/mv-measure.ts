// How busy a clip is, measured with ffmpeg the way the PC helper measures an upload.
import { spawnSync } from "node:child_process";

const FF = process.env.FFMPEG_PATH || "ffmpeg";
const STEP = 0.5;

/** Per-half-second motion of a clip: mean |Δ| of 64×36 grey frames, 0–1. */
export function measure(file: string): { durationSec: number; motion: number[]; portrait: boolean } {
  const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", file], { encoding: "utf8" });
  const j = JSON.parse(probe.stdout || "{}");
  const durationSec = Number(j.format?.duration) || 0;
  const w = Number(j.streams?.[0]?.width) || 16;
  const h = Number(j.streams?.[0]?.height) || 9;
  const W = 64;
  const H = 36;
  const r = spawnSync(FF, ["-v", "error", "-i", file, "-vf", `fps=${1 / STEP * 2},scale=${W}:${H},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 });
  const buf = r.stdout as Buffer;
  const n = Math.floor(buf.length / (W * H));
  const motion: number[] = [];
  for (let k = 0; k + 1 < n; k += 2) {
    let sum = 0;
    for (let p = 0; p < W * H; p++) sum += Math.abs(buf[(k + 1) * W * H + p] - buf[k * W * H + p]);
    motion.push(sum / (W * H) / 255);
  }
  return { durationSec, motion, portrait: h > w };
}
