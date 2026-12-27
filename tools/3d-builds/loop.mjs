// ---------------------------------------------------------------------------
// The loop film: the last step of a 3D build, made by itself once the Three.js
// model exists (owner, 2026-12-27: "u can have h3 auto create the looping video
// after th 3js is done … make sure that the h3 video is at the 700 resolution").
//
// MiniMax H3 on the owner's own GPU through WanGP: free. The SAME picture is the
// first and the last frame, so the clip ends where it began. The file is always
// 1280 × 720, H.264, silent, and starts playing before it has finished loading.
//
//   node loop.mjs --image <picture> --prompt "<text>" --out loop.mp4 [--seconds 5] [--seed n]
//
// WanGP itself is driven by the H3 lab worker's own client: one copy of how to
// start it, how to wait for memory, and how to explain a failure.
// ---------------------------------------------------------------------------

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { config } from "../h3-lab-worker/lib/env.mjs";
import { memorySnapshot, refusal } from "../h3-lab-worker/lib/memory.mjs";
import { run } from "../h3-lab-worker/lib/proc.mjs";
import { WanGP } from "../h3-lab-worker/lib/wangp.mjs";

export const LOOP_W = 1280;
export const LOOP_H = 720;
const FPS = 24;
const TURBO = "https://huggingface.co/DeepBeepMeep/MiniMax-H3/resolve/main/loras/minimax_h3_lightx2v_fl2v_turbo_4step_alpha16_v0.1.safetensors";

/** H3 renders 107 + 17k frames; the nearest count to the seconds asked for. */
export function framesFor(seconds) {
  return 107 + 17 * Math.max(1, Math.round((seconds * FPS - 107) / 17));
}

/** The prompt, from what the library knows about the machine. One position, one verb, one camera sentence. */
export function loopPrompt(asset) {
  const what = asset.family || asset.title;
  const motion =
    String(asset.motion || "").trim() ||
    "its joints and moving parts travel smoothly through a small, real range of motion, light slides across its panels, and it settles back into exactly its opening pose";
  return [
    `integrated_multimodal_description: A photoreal studio product film of one ${what}${asset.material ? `, made of ${asset.material}` : ""}.`,
    `The machine stays centred and whole in frame for the entire shot, on the same seamless backdrop: ${motion.replace(/\.$/, "")}.`,
    "Its design, part count, colours and markings never change. The camera is locked off on a tripod: no zoom, no push, no pan, every edge of the machine stays inside the frame.",
    "The last frame matches the first frame. No people, no text, no cuts.",
    "overall_soundscape: soft mechanical whir. non_diegetic_music: No music.",
  ].join(" ");
}

/** WanGP's settings for one loop. Pure, so the 720p rule can be tested. */
export function loopSettings({ frame, prompt, seconds = 5, seed }) {
  return {
    model_type: "minimax_h3_fl2va_pruned",
    prompt: prompt.replace(/\s*[\r\n]+\s*/g, " ").trim(),
    resolution: `${LOOP_W}x${LOOP_H}`,
    video_length: framesFor(seconds),
    seed,
    num_inference_steps: 4,
    guidance_scale: 1,
    flow_shift: 12,
    loras_multipliers: "1.0",
    activated_loras: [TURBO],
    config: "gguf_q2_k,int8_convrot,lower_ram",
    image_start: [frame],
    image_end: [frame],
  };
}

const ffmpeg = async (args, what) => {
  const r = await run("ffmpeg", ["-y", "-v", "error", ...args], { timeoutMs: 5 * 60_000 });
  if (!r.ok) throw new Error(`${what} failed: ${r.stderr.trim().slice(-300) || "ffmpeg isn't installed on this PC"}`);
};

/** { width, height, frames } of a clip. */
export async function probe(file) {
  const r = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=width,height,nb_read_packets", "-of", "csv=p=0", file], { timeoutMs: 60_000 });
  const [width, height, frames] = r.stdout.toString().trim().split(",").map(Number);
  if (!(width && height)) throw new Error("The finished clip couldn't be read.");
  return { width, height, frames };
}

const BLEND = 6;

const SMALL = [96, 54];
const SHORTEST = 60; // 2.5 s: any shorter and the repeat itself is what people notice

/**
 * Where to loop. H3 is asked to end where it began and often doesn't: a wing is
 * up in the first frame and down in the last, and melting one into the other
 * shows two wings. So find the two moments that look alike AND are moving alike
 * (six frames compared, not one) and loop between those. Among joins as good
 * as the best, the longest film wins. `frames` are small grey pictures. Pure.
 *
 * Sometimes nothing repeats (H3 moved the camera). A join there is several
 * ordinary frames' worth of change at once and ghosts: measured, clean ones cost
 * 0.6 and 0.9 frames and a ghosted one 3.1. Then the film plays forward and back
 * instead (`mirror`), turning round where the picture is calmest.
 */
export function bestLoop(frames) {
  const n = frames.length - 1; // the last frame repeats the first: played twice it reads as a stutter
  const apart = (a, b) => a.reduce((sum, v, k) => sum + Math.abs(v - b[k]), 0) / a.length;
  const steps = frames.slice(1).map((f, i) => apart(f, frames[i]));
  const usual = steps.reduce((a, b) => a + b, 0) / steps.length || 1;
  const joins = [];
  for (let from = 0; from + SHORTEST + BLEND <= n; from++) {
    for (let back = from + SHORTEST; back + BLEND <= n; back++) {
      let cost = 0;
      for (let k = 0; k < BLEND; k++) cost += apart(frames[from + k], frames[back + k]) / BLEND;
      joins.push({ from, to: back + BLEND, cost });
    }
  }
  if (!joins.length) return { from: 0, to: n, cost: 0 };
  const good = Math.min(...joins.map((x) => x.cost)) * 1.15 + 0.05;
  const best = joins.filter((x) => x.cost <= good).sort((a, b) => b.to - b.from - (a.to - a.from) || a.cost - b.cost)[0];
  if (best.cost <= 1.5 * usual + 0.05) return best;
  const calmest = (lo, hi) => steps.slice(lo, hi).reduce((at, v, i) => (v < steps[at] ? lo + i : at), lo);
  const from = calmest(0, 24);
  return { from, to: calmest(from + SHORTEST, n), cost: best.cost, mirror: true };
}

async function smallFrames(file) {
  const [w, h] = SMALL;
  const r = await run("ffmpeg", ["-v", "error", "-i", file, "-vf", `scale=${w}:${h}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: 60_000 });
  if (!r.ok) throw new Error("The finished clip couldn't be read.");
  return Array.from({ length: Math.floor(r.stdout.length / (w * h)) }, (_, i) => r.stdout.subarray(i * w * h, (i + 1) * w * h));
}

/** The film's join: the last quarter second melts into the opening one, and the clip starts right after it. */
export function loopFilter({ from, to, mirror }) {
  const n = to - from;
  const fit = `scale=${LOOP_W}:${LOOP_H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${LOOP_W}:${LOOP_H},setsar=1,format=yuv420p,fps=${FPS}`;
  const cut = `[0:v]trim=start_frame=${from}:end_frame=${to},setpts=PTS-STARTPTS,${fit},split[a][b];`;
  // Both turning frames are left out on the way back, or each would show twice.
  if (mirror) return `${cut}[b]reverse,trim=start_frame=1:end_frame=${n - 1},setpts=PTS-STARTPTS[back];[a][back]concat=n=2:v=1[v]`;
  return cut +
    `[a]trim=start_frame=${BLEND},setpts=PTS-STARTPTS[body];[b]trim=end_frame=${BLEND},setpts=PTS-STARTPTS[head];` +
    `[body][head]xfade=transition=fade:duration=${BLEND / FPS}:offset=${(n - 2 * BLEND) / FPS}[v]`;
}

/** H3's raw clip -> the film: joined, 720p, silent, ready for the web. */
export async function finish(raw, out) {
  const cut = bestLoop(await smallFrames(raw));
  await ffmpeg(["-i", raw, "-filter_complex", loopFilter(cut), "-map", "[v]", "-an",
    "-c:v", "libx264", "-crf", "18", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], "Finishing the loop");
  const got = await probe(out);
  if (got.width !== LOOP_W || got.height !== LOOP_H) throw new Error(`The loop came out ${got.width}×${got.height}, not ${LOOP_W}×${LOOP_H}.`);
  return { seconds: got.frames / FPS, seam: await seam(out), cut };
}

/** How alike the first and last frames are, 0..1. Under about 0.9 the join can be seen. */
export async function seam(file) {
  const { frames } = await probe(file);
  const r = await run("ffmpeg", ["-i", file, "-i", file, "-filter_complex", `[0:v]select=eq(n\\,0),setpts=0[a];[1:v]select=eq(n\\,${frames - 1}),setpts=0[b];[a][b]ssim`, "-frames:v", "1", "-f", "null", "-"], { timeoutMs: 60_000 });
  const m = /All:([\d.]+)/.exec(r.stderr);
  return m ? Number(m[1]) : null;
}

/** Wait for other programs to let go of memory, then refuse in plain words. */
async function waitForMemory(frames, cfg, say) {
  const deadline = Date.now() + cfg.memoryWaitMin * 60_000;
  for (;;) {
    const snap = await memorySnapshot().catch(() => null);
    // 720p holds more than the 480p this estimate was measured at, so ask for half as much again.
    const why = refusal(snap, Math.round(frames * 1.5), cfg.minFreeGB);
    if (!why) return;
    if (Date.now() >= deadline) throw new Error(why);
    say(`Waiting for memory: ${why}`);
    await new Promise((r) => setTimeout(r, 20_000));
  }
}

/** The process listening on a local port, from netstat's own table. Pure. */
export function listenerOn(port, table) {
  const line = table.split(/\r?\n/).find((l) => new RegExp(`^\\s*TCP\\s+\\S+:${port}\\s+\\S+\\s+LISTENING\\s+\\d+`).test(l));
  return line ? Number(line.trim().split(/\s+/).pop()) : 0;
}

/**
 * Idle, H3 keeps about 20 GB of the PC's 32 GB. When this film is what started
 * it, this film closes it, unless something else has begun a render on it since.
 */
async function closeH3(wangp, cfg) {
  const size = () => fs.statSync(wangp.logFile(), { throwIfNoEntry: false })?.size ?? 0;
  const before = size();
  await new Promise((r) => setTimeout(r, 15_000));
  if (size() !== before) return;
  const pid = listenerOn(cfg.mcpPort, String((await run("netstat", ["-ano", "-p", "TCP"], { timeoutMs: 20_000 })).stdout));
  if (pid) await run("taskkill", ["/PID", String(pid), "/T", "/F"], { timeoutMs: 20_000 });
}

/**
 * Make one loop. Returns { file, seconds, seam, renderSeconds }.
 * Throws with a sentence a person can act on.
 */
export async function makeLoop({ image, prompt, out, seconds = 5, seed = Math.floor(Math.random() * 2 ** 31), say = () => {} }) {
  const cfg = config();
  const dir = path.dirname(path.resolve(out));
  const frame = path.join(dir, ".loop-frame.png");
  // Fill 16:9 from the middle; a picture of another shape gets its own blurred edges, never black bars.
  await ffmpeg(["-i", image, "-filter_complex",
    `[0:v]split[a][b];[a]scale=${LOOP_W}:${LOOP_H}:force_original_aspect_ratio=increase,crop=${LOOP_W}:${LOOP_H},gblur=sigma=40[bg];` +
    `[b]scale=${LOOP_W}:${LOOP_H}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`,
    "-frames:v", "1", frame], "Preparing the first frame");

  const wangp = new WanGP(cfg, say);
  // Only an empty process list proves this film started H3. One that is up, still loading or busy
  // with another session's render answers nothing and is not ours to close.
  const already = await wangp.wgpProcesses();
  const mine = already?.length === 0;
  if (already?.length && !(await wangp.up())) throw new Error("H3 is busy with another render on this PC. This film starts by itself when it's free.");
  await wangp.ensure((s) => s % 30 === 0 && say(`Starting MiniMax H3 (${s} s so far).`));
  let raw, renderSeconds;
  const settings = loopSettings({ frame, prompt, seconds, seed });
  try {
    await waitForMemory(settings.video_length, cfg, say);
    say(`H3 is filming the loop at ${settings.resolution}.`);
    const t0 = Date.now();
    raw = await wangp.generate(path.basename(dir), settings);
    renderSeconds = Math.round((Date.now() - t0) / 1000);
  } finally {
    if (mine) await closeH3(wangp, cfg);
  }

  const film = await finish(raw, out);
  fs.rmSync(frame, { force: true });
  return { file: out, raw, ...film, renderSeconds, seed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const flag = (k, d) => {
    const i = process.argv.indexOf(k);
    return i > 0 ? process.argv[i + 1] : d;
  };
  const image = flag("--image"), prompt = flag("--prompt"), out = flag("--out", "loop.mp4");
  if (!image || !fs.existsSync(image) || !prompt) {
    console.error('usage: node loop.mjs --image <picture> --prompt "<text>" --out loop.mp4 [--seconds 5] [--seed n]');
    process.exit(2);
  }
  makeLoop({ image, prompt, out, seconds: Number(flag("--seconds", 5)), ...(flag("--seed") ? { seed: Number(flag("--seed")) } : {}), say: (m) => console.log(new Date().toLocaleTimeString(), m) })
    .then((r) => console.log(JSON.stringify(r)))
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
}
