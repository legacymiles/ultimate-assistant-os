// ---------------------------------------------------------------------------
// The owner's own face for the Local agent, made from a video of them.
//
// The page drops a 15–30 s clip of the owner; this PC turns it into a
// LiveTalking avatar (`own_face`) exactly the way tools/alex-moves builds
// Alex's: ffmpeg to 540x960 @ 25 fps with no sound, then wav2lip's genavatar,
// which cuts out the face box on every frame. LiveTalking then plays the
// owner's real footage and redraws only the mouth.
//
//   POST /face/own/status   {}                         → status (below)
//   POST /face/own/upload   raw video bytes (video/*)   → status, build started
//   POST /face/own/wear     { wear: "alex" | "own" }    → status (+ restarted)
//
// The video goes browser → this PC only; nothing here talks to the internet.
// The page can never pass a path, a command or an avatar id — only the bytes
// and the alex/own choice. Everything it runs is fixed in this file.
//
// status: { state: idle | preparing | building | ready | failed, problem,
//           progress (0-100 or null), note, wear, wearing, hasOwn, seconds,
//           clipSeconds }
// ---------------------------------------------------------------------------

import { execFile, spawn } from "node:child_process";
import { appendFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

import * as face from "./face.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const LOG = join(OUT, "own-face.log");
const UPLOAD = join(OUT, "own-face-upload.bin");

/** Biggest clip the PC takes. A minute of phone 4K is about this. */
export const MAX_BYTES = 200 * 1024 * 1024;
/** Shorter than this has too few frames to look alive. */
export const MIN_SECONDS = 5;
/** Longer than this is trimmed: every frame sits in memory while he talks. */
export const KEEP_SECONDS = 30;
/** Building the face box needs about this much free on the graphics card. */
const NEED_MB = 1200;
/** Where the half-built face goes, so a failed build never costs the working one. */
const NEW_ID = `${face.OWN_ID}_new`;

/** 540x960 at 25 fps — LiveTalking's frame size and clock (same as tools/alex-moves). */
const FIT = "fps=25,scale=540:960:force_original_aspect_ratio=increase,crop=540:960";

/**
 * genavatar's own function, called with a progress callback (its command line
 * has none), then a count of the frames where it really found a face: when it
 * finds none it silently uses the whole frame, which would make a face that
 * lip-syncs a forehead.
 */
const BUILD_PY = `
import sys, pickle
from avatars.wav2lip.genavatar import generate_avatar
vid, aid = sys.argv[1], sys.argv[2]
generate_avatar(video_path=vid, avatar_id=aid, img_size=256, progress_callback=lambda p: print(f"PROGRESS {int(p)}", flush=True))
with open(f"data/avatars/{aid}/coords.pkl", "rb") as f:
    boxes = pickle.load(f)
whole = sum(1 for (y1, y2, x1, x2) in boxes if (y2 - y1) * (x2 - x1) > 0.6 * 540 * 960)
print(f"FACES {len(boxes) - whole} {len(boxes)}", flush=True)
`;

// ---------------------------------------------------------------------------
// Pure parts (tested in own-face.test.mjs)
// ---------------------------------------------------------------------------

/** Is this upload one the PC will take? Returns { status, problem } or null. */
export function checkUpload({ contentType, length } = {}) {
  const type = String(contentType ?? "").split(";")[0].trim().toLowerCase();
  if (!/^video\/[a-z0-9.+-]+$/.test(type)) {
    return { status: 415, problem: "That isn't a video. Drop in a video file (MP4, MOV or WebM)." };
  }
  const n = Number(length);
  if (!Number.isFinite(n) || n <= 0) {
    return { status: 411, problem: "The video arrived empty. Try choosing it again." };
  }
  if (n > MAX_BYTES) {
    return { status: 413, problem: `That video is ${Math.round(n / 1024 / 1024)} MB; the most this PC takes is ${MAX_BYTES / 1024 / 1024} MB. Use a shorter clip (15–30 seconds is plenty).` };
  }
  return null;
}

/** Is the clip long enough? `seconds` is ffprobe's answer, or NaN when it had none. */
export function checkClip(seconds) {
  if (!Number.isFinite(seconds)) return "This PC couldn't read that video. Try an MP4 or MOV straight from your phone or camera.";
  if (seconds < MIN_SECONDS) return `That clip is only ${seconds.toFixed(1)} seconds. Use 15–30 seconds of you looking at the camera.`;
  return "";
}

/** The wear choice out of a request body, or null when it is not one of the two. */
export function parseWearChoice(body) {
  const w = body?.wear;
  return w === "alex" || w === "own" ? w : null;
}

/** One line of the build's output → { progress } | { faces, frames } | null. */
export function readLine(line) {
  const p = /^PROGRESS (\d{1,3})\b/.exec(String(line).trim());
  if (p) return { progress: Math.min(100, Number(p[1])) };
  const f = /^FACES (\d+) (\d+)\b/.exec(String(line).trim());
  if (f) return { faces: Number(f[1]), frames: Number(f[2]) };
  return null;
}

/** Enough frames with a real face in them to be worth wearing. */
export function enoughFaces(faces, frames) {
  return frames > 0 && faces / frames >= 0.6;
}

/** Why the build stopped, in plain words. */
export function explainBuildFail(log, code) {
  const t = String(log ?? "");
  if (/out of memory|OutOfMemory|Image too big/i.test(t)) {
    return "The graphics card ran out of memory while making your face. Close what else is using it (WanGP, a game, Blender), then drop the video in again.";
  }
  const missing = /ModuleNotFoundError: No module named '([^']+)'/.exec(t);
  if (missing) return `LiveTalking is missing a part it needs to make a face (${missing[1]}).`;
  if (/Invalid data found|moov atom not found|could not find codec|Error opening input/i.test(t)) {
    return "This PC couldn't read that video. Try an MP4 or MOV straight from your phone or camera.";
  }
  return `Making your face stopped${code === null || code === undefined ? "" : ` (code ${code})`}. The details are in tools/jarvis-bridge/out/own-face.log.`;
}

/** The one line shown under the status while it works. Pure. */
export function noteFor({ state, stoppedFace }) {
  if (state !== "preparing" && state !== "building") return "";
  return stoppedFace
    ? "Alex's live face was stopped to free the graphics card. He comes back, wearing your face, when this is done."
    : "Alex's live face waits until this is done — they share the graphics card.";
}

// ---------------------------------------------------------------------------
// The job
// ---------------------------------------------------------------------------

/** One build at a time; the last one's result is kept until the next starts. */
let job = { state: "", problem: "", progress: null, stoppedFace: false, startedAt: 0, clipSeconds: 0 };

const busy = () => job.state === "preparing" || job.state === "building";
/** An upload is still arriving (before the job exists). */
let receiving = false;

export async function status() {
  const hasOwn = face.ownReady();
  const state = job.state || (hasOwn ? "ready" : "idle");
  return {
    state,
    problem: state === "failed" ? job.problem : "",
    progress: busy() ? job.progress : null,
    note: noteFor({ state, stoppedFace: job.stoppedFace }),
    wear: face.readWear(),
    wearing: face.wearing(),
    hasOwn,
    seconds: busy() && job.startedAt ? Math.round((Date.now() - job.startedAt) / 1000) : 0,
    clipSeconds: job.clipSeconds || 0,
  };
}

const fail = (status, message) => Object.assign(new Error(message), { status });

function run(cmd, args, opts = {}) {
  return new Promise((done) => {
    execFile(cmd, args, { windowsHide: true, timeout: 120_000, maxBuffer: 4 * 1024 * 1024, ...opts }, (e, stdout, stderr) =>
      done({ ok: !e, stdout: String(stdout ?? ""), stderr: String(stderr ?? e?.message ?? "") }),
    );
  });
}

/** Length in seconds, or NaN when ffprobe finds no video in it. */
async function clipLength(file) {
  const r = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_type:format=duration", "-of", "json", file]);
  if (!r.ok) return NaN;
  try {
    const j = JSON.parse(r.stdout);
    if (!j.streams?.some((s) => s.codec_type === "video")) return NaN;
    return Number.parseFloat(j.format?.duration);
  } catch {
    return NaN;
  }
}

/**
 * The upload. Reads the raw body straight to a file (never into memory), with
 * its own cap, then checks it really is a video of a usable length before
 * answering. The build runs on after the answer; /face/own/status follows it.
 */
export async function upload(req) {
  // Drain whatever was sent so the browser reads this answer instead of a reset.
  const refuse = (status, problem) => {
    req.resume();
    throw fail(status, problem);
  };
  if (busy() || receiving) refuse(409, "Your face is already being made on this PC. Wait for it to finish.");
  if (!existsSync(face.python())) refuse(503, `LiveTalking isn't installed on this PC (expected in ${face.LT_ROOT}).`);
  const bad = checkUpload({ contentType: req.headers["content-type"], length: req.headers["content-length"] });
  if (bad) refuse(bad.status, bad.problem);
  // Set before the first await: two tabs dropping at once must not share one file.
  receiving = true;
  try {
    return await receive(req);
  } finally {
    receiving = false;
  }
}

async function receive(req) {
  mkdirSync(OUT, { recursive: true });
  let seen = 0;
  const cap = new Transform({
    transform(chunk, _enc, next) {
      seen += chunk.length;
      if (seen > MAX_BYTES) return next(fail(413, `That video is bigger than ${MAX_BYTES / 1024 / 1024} MB. Use a shorter clip.`));
      next(null, chunk);
    },
  });
  try {
    await pipeline(req, cap, createWriteStream(UPLOAD));
  } catch (e) {
    rmSync(UPLOAD, { force: true });
    throw e?.status ? e : fail(400, "The video didn't arrive in one piece. Try again.");
  }

  const seconds = await clipLength(UPLOAD);
  const why = checkClip(seconds);
  if (why) {
    rmSync(UPLOAD, { force: true });
    throw fail(422, why);
  }

  job = { state: "preparing", problem: "", progress: 0, stoppedFace: false, startedAt: Date.now(), clipSeconds: Math.min(seconds, KEEP_SECONDS) };
  face.setBusy("Your own face is being made on this PC. Alex wakes up when it's done.");
  void build().catch((e) => finish(String(e?.message ?? e)));
  return status();
}

function finish(problem) {
  job = { ...job, state: problem ? "failed" : "", problem, progress: null };
  face.setBusy("");
  rmSync(UPLOAD, { force: true });
}

async function build() {
  writeFileSync(LOG, `own face build ${new Date().toISOString()}\n`, "utf8");
  const log = (s) => appendFileSync(LOG, s);

  // The card can't hold the live face and a build at once.
  const before = await face.status();
  if (before.running || before.starting) {
    job.stoppedFace = true;
    await face.stop();
  }

  // 1. The clip, the way LiveTalking plays it: 540x960, 25 fps, no sound, at most 30 s.
  const source = join(face.LT_ROOT, "data", "source", `${face.OWN_ID}.mp4`);
  mkdirSync(dirname(source), { recursive: true });
  const ff = await run("ffmpeg", ["-v", "error", "-y", "-i", UPLOAD, "-t", String(KEEP_SECONDS), "-vf", FIT, "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "veryfast", source], { timeout: 300_000 });
  log(ff.stderr);
  rmSync(UPLOAD, { force: true });
  if (!ff.ok) return finish(explainBuildFail(ff.stderr, null));
  job.progress = 5;

  const free = await face.freeMb();
  if (free !== null && free < NEED_MB) {
    return finish(`The graphics card is busy: only ${(free / 1024).toFixed(1)} GB free. Close what is using it (WanGP, a game, Blender), then drop the video in again.`);
  }

  // 2. The face box on every frame, into a side folder so the working face survives a failure.
  job.state = "building";
  const fresh = join(face.LT_ROOT, "data", "avatars", NEW_ID);
  rmSync(fresh, { recursive: true, force: true });
  let faces = 0;
  let frames = 0;
  const code = await new Promise((done) => {
    const proc = spawn(face.python(), ["-c", BUILD_PY, `data/source/${face.OWN_ID}.mp4`, NEW_ID], {
      cwd: face.LT_ROOT,
      windowsHide: true,
      env: { ...process.env, PYTHONPATH: ".", PYTHONIOENCODING: "utf-8", PYTHONUNBUFFERED: "1" },
    });
    let rest = "";
    const read = (chunk) => {
      const text = String(chunk);
      log(text);
      rest += text;
      const lines = rest.split(/\r?\n|\r/);
      rest = lines.pop() ?? "";
      for (const line of lines) {
        const got = readLine(line);
        if (got && "progress" in got) job.progress = Math.max(job.progress ?? 0, 5 + Math.round(got.progress * 0.94));
        if (got && "faces" in got) ({ faces, frames } = got);
      }
    };
    proc.stdout.on("data", read);
    proc.stderr.on("data", read);
    proc.on("error", (e) => {
      log(`\n${e.message}\n`);
      done(-1);
    });
    proc.on("exit", (c) => {
      read("\n");
      done(c);
    });
  });

  if (code !== 0) {
    rmSync(fresh, { recursive: true, force: true });
    return finish(explainBuildFail(readLog(), code));
  }
  if (!enoughFaces(faces, frames)) {
    rmSync(fresh, { recursive: true, force: true });
    return finish("I couldn't find your face in most of the video. Look straight at the camera, in good light, with your whole face in the picture — then drop it in again.");
  }

  // 3. Swap it in, and wear it: that is why the video was dropped in.
  const live = join(face.LT_ROOT, "data", "avatars", face.OWN_ID);
  rmSync(live, { recursive: true, force: true });
  renameSync(fresh, live);
  face.writeWear("own");
  const restart = job.stoppedFace;
  finish("");
  if (restart) void face.start().catch(() => {});
}

function readLog() {
  try {
    return readFileSync(LOG, "utf8").slice(-6000);
  } catch {
    return "";
  }
}

/** Alex or the owner's face. Restarts the live face when it is up, so the change shows. */
export async function setWear(body) {
  const wear = parseWearChoice(body);
  if (!wear) throw fail(400, 'Choose "alex" or "own".');
  if (wear === "own" && !face.ownReady()) throw fail(409, "There's no face made from your video yet. Drop a video in first.");
  const changed = face.readWear() !== wear;
  face.writeWear(wear);
  let restarted = false;
  if (changed && !busy()) {
    const now = await face.status();
    if (now.running || now.starting) {
      await face.stop();
      await face.start();
      restarted = true;
    }
  }
  return { ...(await status()), restarted };
}
