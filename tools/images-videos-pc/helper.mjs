#!/usr/bin/env node
// The PC helper for Images & Videos: listens to videos (Whisper) and makes
// 1080p H.264 copies that play in any browser (ffmpeg). It asks the site for
// work; the site never pushes. Installs nothing, downloads no models.
//
//   node helper.mjs --check     say what is here and what is missing
//   node helper.mjs             work the queue, then wait
//   node helper.mjs --once      one job, then stop
// Env: IMAGES_VIDEOS_URL (default https://bighomieai.com), IMAGES_VIDEOS_PC_TOKEN
//      WHISPER_PYTHON, WHISPER_MODEL (a .pt file) override what is found.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdtemp, open, rm, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const PIECE = 8 * 1024 * 1024;

export function findTools(env = process.env) {
  const python = [env.WHISPER_PYTHON, "C:/pinokio/api/wan/app/venv/Scripts/python.exe"].find((p) => p && existsSync(p)) ?? null;
  const cache = path.join(homedir(), ".cache", "whisper");
  const model = [env.WHISPER_MODEL, ...["large-v3-turbo", "medium", "small", "base"].map((m) => path.join(cache, `${m}.pt`))].find((p) => p && existsSync(p)) ?? null;
  return { python, model };
}

export async function check(env = process.env) {
  const { python, model } = findTools(env);
  const has = async (cmd, args) => run(cmd, args, { timeout: 120_000 }).then(() => true, () => false);
  const report = {
    ffmpeg: await has("ffmpeg", ["-version"]),
    ffprobe: await has("ffprobe", ["-version"]),
    python,
    whisper: python ? await has(python, ["-I", "-c", "import whisper, torch"]) : false,
    model,
    token: Boolean(env.IMAGES_VIDEOS_PC_TOKEN),
  };
  const missing = [];
  if (!report.ffmpeg || !report.ffprobe) missing.push("ffmpeg and ffprobe on PATH (winget install Gyan.FFmpeg)");
  if (!report.python) missing.push("a Python with Whisper: set WHISPER_PYTHON to its python.exe");
  else if (!report.whisper) missing.push(`Whisper in that Python (${python} -m pip install openai-whisper)`);
  if (!report.model) missing.push(`a Whisper model file: put small.pt or large-v3-turbo.pt in ${path.join(homedir(), ".cache", "whisper")}`);
  if (!report.token) missing.push("IMAGES_VIDEOS_PC_TOKEN (the same value as on the site)");
  return { ...report, missing };
}

export async function transcribe(input, dir, env = process.env) {
  const { python, model } = findTools(env);
  if (!python || !model) throw new Error("Whisper is not set up on this PC");
  const wav = path.join(dir, "sound.wav");
  const probe = await run("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", input]);
  if (!probe.stdout.trim()) return { segments: [], lang: null, engine: "no sound" };
  await run("ffmpeg", ["-y", "-i", input, "-vn", "-ac", "1", "-ar", "16000", wav], { maxBuffer: 1 << 26 });
  const out = await run(python, ["-I", path.join(here, "transcribe.py"), model, wav], { maxBuffer: 1 << 27, timeout: 3 * 3600_000, env: { ...env, PYTHONIOENCODING: "utf-8" } });
  const result = JSON.parse(out.stdout.trim().split("\n").pop());
  return { segments: result.segments, lang: result.lang, engine: `whisper ${path.basename(model, ".pt")} (${result.device})` };
}

/** Never larger than 1080p, never scaled up, plays everywhere. */
export async function playableCopy(input, dir) {
  const out = path.join(dir, "playable.mp4");
  await run("ffmpeg", [
    "-y", "-i", input, "-map", "0:v:0", "-map", "0:a:0?",
    "-vf", "scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out,
  ], { maxBuffer: 1 << 27, timeout: 6 * 3600_000 });
  return out;
}

async function sha256Of(file) {
  const h = createHash("sha256");
  for await (const c of createReadStream(file)) h.update(c);
  return h.digest("hex");
}

/** Resumable PUT, piece by piece, straight to Drive. */
export async function sendToDrive(url, file, headers = {}, send = fetch) {
  const { size } = await stat(file);
  const fh = await open(file, "r");
  try {
    let at = 0, tries = 0;
    for (;;) {
      const buf = Buffer.alloc(Math.min(PIECE, size - at));
      await fh.read(buf, 0, buf.length, at);
      let res = null;
      try {
        res = await send(url, { method: "PUT", redirect: "manual", headers: { ...headers, "content-range": `bytes ${at}-${at + buf.length - 1}/${size}` }, body: buf, signal: AbortSignal.timeout(600_000) });
      } catch (e) {
        if (++tries > 6) throw e;
      }
      if (res?.status === 200 || res?.status === 201) return res.json();
      if (res?.status === 308) {
        const m = /bytes=0-(\d+)/.exec(res.headers.get("range") ?? "");
        at = m ? Number(m[1]) + 1 : 0;
        tries = 0;
        continue;
      }
      if (res && res.status < 500 && res.status !== 429) throw new Error(`Drive refused the copy (${res.status})`);
      if (++tries > 6) throw new Error("Drive kept dropping the copy");
      await new Promise((r) => setTimeout(r, 1000 * 2 ** tries));
      const q = await send(url, { method: "PUT", redirect: "manual", headers: { ...headers, "content-range": `bytes */${size}` } });
      if (q.status === 200 || q.status === 201) return q.json();
      at = Number(/bytes=0-(\d+)/.exec(q.headers.get("range") ?? "")?.[1] ?? -1) + 1;
    }
  } finally {
    await fh.close();
  }
}

async function workOne(base, token) {
  const auth = { authorization: `Bearer ${token}` };
  const call = async (p, body) => {
    const res = await fetch(`${base}/api/images-videos/${p}`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`${p}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.json();
  };
  const { job } = await call("jobs/claim", {});
  if (!job) return false;
  const dir = await mkdtemp(path.join(tmpdir(), "iv-pc-"));
  try {
    console.log(`${job.kind}: ${job.name}`);
    const input = path.join(dir, `source${path.extname(job.name).replace(/[^.\w]/g, "")}`);
    const src = await fetch(base + job.sourceUrl, { headers: auth });
    if (!src.ok || !src.body) throw new Error(`could not fetch the video (${src.status})`);
    await pipeline(Readable.fromWeb(src.body), createWriteStream(input));
    if (job.kind === "transcribe") {
      await call("jobs/result", { jobId: job.id, ok: true, ...(await transcribe(input, dir)) });
    } else {
      const out = await playableCopy(input, dir);
      const bytes = (await stat(out)).size;
      const { url } = await call("jobs/result", { jobId: job.id, wantUpload: bytes });
      // The sample preview answers with a path on the site; Google with a full link.
      const made = await sendToDrive(new URL(url, base).href, out, url.startsWith("/") ? auth : {});
      await call("jobs/result", { jobId: job.id, ok: true, driveFileId: made.id, bytes, sha256: await sha256Of(out) });
    }
    console.log("done");
  } catch (e) {
    console.error(`failed: ${e.message}`);
    // Told to the site so it shows, and tries again or gives up after three.
    await call("jobs/result", { jobId: job.id, ok: false, error: String(e.message).slice(0, 280) });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return true;
}

async function main() {
  const report = await check();
  if (process.argv.includes("--check")) {
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.missing.length ? 1 : 0);
  }
  if (report.missing.length) {
    console.error(`Missing:\n- ${report.missing.join("\n- ")}`);
    process.exit(1);
  }
  const base = (process.env.IMAGES_VIDEOS_URL || "https://bighomieai.com").replace(/\/$/, "");
  let wait = 60_000;
  for (;;) {
    try {
      const worked = await workOne(base, process.env.IMAGES_VIDEOS_PC_TOKEN);
      wait = 60_000;
      if (process.argv.includes("--once")) return;
      if (worked) continue;
    } catch (e) {
      console.error(e.message);
      if (process.argv.includes("--once")) process.exit(1);
      wait = Math.min(wait * 2, 15 * 60_000);
    }
    await new Promise((r) => setTimeout(r, wait));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
