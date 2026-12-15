// ---------------------------------------------------------------------------
// Alex's live face, started and stopped from the page.
//
// The Chat agent, the Realtime Agent and the TikTok Live agent are all the same
// LiveTalking server on this PC (127.0.0.1:8010). Nothing ever started it: it
// only ran if somebody typed a long command, so every restart of the PC killed
// all three and the page said "LiveTalking isn't running on this PC".
//
//   POST /face/status   { installed, running, starting, problem, seconds }
//   POST /face/start    starts it (no-op when it is running or starting)
//   POST /face/stop     stops it and gives the graphics card back
//
// What it runs is fixed here; the page cannot pass a command or an argument.
//
// Which face it wears is the one choice the page can make, and only between
// two: Alex (`alex_live` + his moves), or the owner's own video (`own_face`,
// made by own-face.mjs). The choice lives in out/own-face.json.
// ---------------------------------------------------------------------------

import { execFile, spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const LOG = join(OUT, "live-face.log");
const SERVE = join(HERE, "..", "live-face", "serve.py");
const ROOT = process.env.LIVETALKING_DIR || "C:/dev/livetalking";
const PORT = 8010;
/** The face and its recognizer need about this much free on the card. */
const NEED_MB = 1800;
/** Loading from a cold disk is slow; past this it is stuck, not slow. */
const STUCK_MS = 240_000;

/** His voice: Phonon, on the CPU (tools/phonon-tts). Without it he uses an online voice. */
const VOICE_DIR = join(HERE, "..", "phonon-tts");
const VOICE_PY = join(VOICE_DIR, ".venv", "Scripts", "python.exe");
const VOICE_PORT = 8123;

let child = null;
let voice = null;
let startedAt = 0;
let problem = "";
/** Set by own-face.mjs while it is making a face: the card can't hold both. */
let busyWhy = "";

export const LT_ROOT = ROOT;
export const python = () => join(ROOT, ".venv", "Scripts", "python.exe");

/** The avatar made from the owner's own video (own-face.mjs). */
export const OWN_ID = "own_face";
const WEAR_FILE = join(OUT, "own-face.json");

/** "alex" or "own" out of the saved setting; anything else is Alex. Pure. */
export function parseWear(text) {
  try {
    return JSON.parse(String(text ?? ""))?.wear === "own" ? "own" : "alex";
  } catch {
    return "alex";
  }
}

export function readWear() {
  try {
    return parseWear(readFileSync(WEAR_FILE, "utf8"));
  } catch {
    return "alex";
  }
}

export function writeWear(wear) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(WEAR_FILE, JSON.stringify({ wear: wear === "own" ? "own" : "alex" }), "utf8");
}

/** A finished own face: genavatar writes coords.pkl last. */
export function ownReady() {
  return existsSync(join(ROOT, "data", "avatars", OWN_ID, "coords.pkl"));
}

/** What he actually wears on the next start: own only when it is chosen AND made. */
export function wearing() {
  return readWear() === "own" && ownReady() ? "own" : "alex";
}

/** own-face.mjs holds starts while it builds; "" lets them through again. */
export function setBusy(why) {
  busyWhy = String(why ?? "");
}

/**
 * The one command line. Alex wears his moves when they have been rendered;
 * the owner's own face has none (its video IS the idle), so no moves config.
 */
export function faceArgs({ hasMoves = true, own = false } = {}) {
  return [
    SERVE,
    "--transport", "webrtc",
    "--model", "wav2lip",
    "--avatar_id", own ? OWN_ID : "alex_live",
    "--modelres", "256",
    ...(hasMoves && !own ? ["--customvideo_config", "data/alex_moves.json"] : []),
    "--REF_FILE", "en-US-AndrewNeural",
    // No STUN: the browser is on this PC, so asking a server abroad first only delays the face.
    "--stun", "",
    "--listenport", String(PORT),
  ];
}

/** Why it died while starting, in plain words. */
export function explainExit(log, code) {
  const t = String(log ?? "");
  if (/out of memory|OutOfMemory/i.test(t)) {
    return "The graphics card ran out of memory. Close what else is using it (WanGP, a game, Blender), then try again.";
  }
  if (/address already in use|10048/i.test(t)) return "Something else is already using port 8010 on this PC.";
  const missing = /ModuleNotFoundError: No module named '([^']+)'/.exec(t);
  if (missing) return `LiveTalking is missing a part it needs (${missing[1]}).`;
  if (/alex_live/i.test(t) && /No such file|not found|cannot find/i.test(t)) {
    return "Alex's face files are missing. Run the install step in tools/alex-moves.";
  }
  if (/own_face/i.test(t) && /No such file|not found|cannot find/i.test(t)) {
    return "The face made from your video is missing. Switch back to Alex, or drop your video in again.";
  }
  return `The live face stopped while starting${code === null || code === undefined ? "" : ` (code ${code})`}. The details are in tools/jarvis-bridge/out/live-face.log.`;
}

async function answering(ms = 1500) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/api/admin/config`, { signal: AbortSignal.timeout(ms) });
    return r.ok;
  } catch {
    return false;
  }
}

/** Start his voice unless it is already up. Never a reason not to start the face. */
async function startVoice() {
  if (voice || !existsSync(VOICE_PY)) return;
  try {
    const r = await fetch(`http://127.0.0.1:${VOICE_PORT}/health`, { signal: AbortSignal.timeout(1500) });
    if (r.ok) return;
  } catch {
    /* not running: start it */
  }
  const fd = openSync(join(OUT, "live-voice.log"), "w");
  try {
    const proc = spawn(VOICE_PY, [join(VOICE_DIR, "server.py")], {
      cwd: VOICE_DIR,
      windowsHide: true,
      stdio: ["ignore", fd, fd],
      env: { ...process.env, PYTHONUTF8: "1" },
    });
    voice = proc;
    const gone = () => {
      if (voice === proc) voice = null;
    };
    proc.on("error", gone);
    proc.on("exit", gone);
    proc.unref();
  } finally {
    closeSync(fd);
  }
}

export function freeMb() {
  return new Promise((done) => {
    execFile(
      "nvidia-smi",
      ["--query-gpu=memory.free", "--format=csv,noheader,nounits"],
      { timeout: 6000, windowsHide: true },
      (e, out) => {
        const n = Number.parseInt(String(out ?? ""), 10);
        done(e || !Number.isFinite(n) ? null : n);
      },
    );
  });
}

function logTail() {
  try {
    return readFileSync(LOG, "utf8").slice(-6000);
  } catch {
    return "";
  }
}

export async function status() {
  const running = await answering();
  if (running) problem = "";
  return {
    installed: existsSync(python()) && existsSync(SERVE),
    running,
    starting: !running && !!child && Date.now() - startedAt < STUCK_MS,
    problem: problem || (running ? "" : busyWhy),
    seconds: child && startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0,
    /** Which face a start puts on: "alex" or "own". */
    wearing: wearing(),
  };
}

/** Two tabs asking at once must be one start: the checks below await. */
let pending = null;
export function start() {
  pending ??= launch().finally(() => {
    pending = null;
  });
  return pending;
}

async function launch() {
  if (await answering()) {
    await startVoice().catch(() => {});
    return status();
  }
  if (child && Date.now() - startedAt < STUCK_MS) return status();
  if (child) await stop();
  // A face being made from the owner's video holds the card; status says why.
  if (busyWhy) return status();
  if (!existsSync(python())) {
    problem = `LiveTalking isn't installed on this PC (expected in ${ROOT}).`;
    return status();
  }
  const free = await freeMb();
  if (free !== null && free < NEED_MB) {
    problem = `The graphics card is busy: only ${(free / 1024).toFixed(1)} GB free. Close what is using it (WanGP, a game, Blender), then try again.`;
    return status();
  }

  problem = "";
  mkdirSync(OUT, { recursive: true });
  await startVoice().catch(() => {});
  const fd = openSync(LOG, "w");
  try {
    const args = wearing() === "own" ? faceArgs({ own: true }) : faceArgs({ hasMoves: existsSync(join(ROOT, "data", "alex_moves.json")) });
    const proc = spawn(python(), args, {
      cwd: ROOT,
      windowsHide: true,
      stdio: ["ignore", fd, fd],
      env: { ...process.env, PYTHONUTF8: "1", PYTHONUNBUFFERED: "1" },
    });
    child = proc;
    startedAt = Date.now();
    proc.on("error", (e) => {
      if (child === proc) child = null;
      problem = `The live face could not be started: ${e.message}`;
    });
    proc.on("exit", (code) => {
      if (child !== proc) return;
      child = null;
      // 0 is it leaving by itself after nobody needed it for a while.
      if (code !== 0) problem = explainExit(logTail(), code);
    });
    // The helper restarting must not wait for the face.
    proc.unref();
  } finally {
    closeSync(fd);
  }
  return status();
}

/** Whoever listens on the port, so a face started by an earlier helper can be stopped too. */
function pidOnPort() {
  return new Promise((done) => {
    execFile("netstat", ["-ano", "-p", "TCP"], { timeout: 6000, windowsHide: true }, (_e, out) => {
      const line = String(out ?? "")
        .split(/\r?\n/)
        .find((l) => new RegExp(`:${PORT}\\s+\\S+\\s+LISTENING`).test(l));
      done(Number(line?.trim().split(/\s+/).pop()) || 0);
    });
  });
}

export async function stop() {
  const mine = child;
  child = null;
  // Only ever LiveTalking: a port held by something that doesn't answer as it is left alone.
  const pid = mine?.pid ?? ((await answering()) ? await pidOnPort() : 0);
  if (pid) await new Promise((done) => execFile("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true }, () => done()));
  const v = voice;
  voice = null;
  if (v?.pid) await new Promise((done) => execFile("taskkill", ["/PID", String(v.pid), "/T", "/F"], { windowsHide: true }, () => done()));
  problem = "";
  return status();
}
