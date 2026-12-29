#!/usr/bin/env node
// ---------------------------------------------------------------------------
// music-local — the free music studio on the owner's PC.
//
//   node tools/music-local/server.mjs            (127.0.0.1:3393)
//
// Why: Mashup and Remix rendered on a RunPod pod that no longer exists, so
// every render failed. This does the same jobs on the owner's own card with
// WanGP (ACE-Step 1.5 + its Roformer vocal splitter + Whisper + librosa),
// with yt-dlp for YouTube links and ffmpeg (rubberband) for beat- and
// key-matching. No key, no account, no spend.
//
// The hub page calls it straight from the browser (like the picture drawer
// on 3391), so it binds 127.0.0.1 only and answers its own computer only.
//
//   GET  /health                -> { ok, busy, loaded, ytdlp, ffmpeg, hasWanGP, queue }
//   POST /source {url}|{name,data}  -> a source: { id, title, seconds, bpm, key, thumb }
//   GET  /audio/<id>.mp3        -> a source or a take, for the player and Download
//   POST /make {mode,...}       -> { job }   mode: song | remix | mashup | sample
//   GET  /job/<id>              -> { state, stage, take?, error? }
//
// Every take keeps its recipe, and every expensive middle step (a split, a
// transcription) is cached by content, so "make the drums harder" re-renders
// the song and nothing else.
// ---------------------------------------------------------------------------

import { createServer } from "node:http";
import { spawn, execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, createReadStream, statSync } from "node:fs";
import { mkdir, readFile, writeFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blendGains, clipSeconds, genreTempoFor, pitchFactor, sampleRegion, semitoneShift, plainLinkError, splitStretch, tempoRatio } from "./plan.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const PORT = Number(arg("port", process.env.MUSIC_LOCAL_PORT || 3393));
const ROOT = arg("root", process.env.WANGP_ROOT || "C:/pinokio/api/wan/app");
const WORK = arg("work", process.env.MUSIC_LOCAL_DIR || path.join(os.homedir(), ".jarvis", "music-local"));
const DRAWER = "http://127.0.0.1:3391/health"; // the picture drawer shares the card
const JOB_TIMEOUT_MS = 25 * 60_000;
const IDLE_UNLOAD_MS = 12 * 60_000;
const MAX_UPLOAD = 80 * 1024 * 1024;

const SOURCES = path.join(WORK, "sources");
const STEMS = path.join(WORK, "stems");
const TAKES = path.join(WORK, "takes");
const TMP = path.join(WORK, "tmp");

// ----- tools on this PC -----------------------------------------------------

function which(names) {
  const dirs = (process.env.PATH || "").split(path.delimiter);
  for (const n of names) {
    if (path.isAbsolute(n) && existsSync(n)) return n;
    for (const d of dirs) {
      for (const ext of ["", ".exe", ".cmd"]) {
        const p = path.join(d, n + ext);
        if (existsSync(p)) return p;
      }
    }
  }
  return "";
}
const FFMPEG = which([path.join(ROOT, "ffmpeg_bins", "ffmpeg.exe"), "ffmpeg"]);
const FFPROBE = which([path.join(ROOT, "ffmpeg_bins", "ffprobe.exe"), "ffprobe"]);
const YTDLP = which([path.join(os.homedir(), ".local", "bin", "yt-dlp.exe"), "yt-dlp"]);
const PY = path.join(ROOT, "venv", "Scripts", "python.exe");

function run(cmd, args, { timeout = 10 * 60_000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        const tail = String(stderr || err.message).trim().split(/\r?\n/).slice(-3).join(" ");
        reject(new Error(tail || err.message));
      } else resolve(String(stdout));
    });
  });
}

const ff = (args) => run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args]);

async function seconds(file) {
  const out = await run(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Number(out.trim()) || 0;
}

// ----- the Python worker (WanGP) ---------------------------------------------

let worker = null;
let nextId = 1;
let idleTimer = null;

function startWorker() {
  const proc = spawn(PY, [path.join(HERE, "generate.py"), "--serve", "--root", ROOT], {
    cwd: ROOT,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const jobs = new Map();
  let buf = "";
  let settle;
  const ready = new Promise((resolve, reject) => (settle = { resolve, reject }));
  ready.catch(() => {});
  proc.stdout.on("data", (chunk) => {
    buf += chunk.toString();
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.ready !== undefined) {
        if (msg.ready) settle.resolve();
        else settle.reject(new Error(msg.error || "WanGP could not start."));
        continue;
      }
      const done = msg.id && jobs.get(String(msg.id));
      if (done) {
        jobs.delete(String(msg.id));
        done(msg);
      }
    }
  });
  proc.stderr.on("data", (d) => {
    const text = d.toString();
    if (/\[music-local\]|error|Traceback|Exception|download/i.test(text)) process.stderr.write(text.slice(0, 1500));
  });
  const die = (reason) => {
    for (const [, resolve] of jobs) resolve({ ok: false, error: reason });
    jobs.clear();
    if (worker && worker.proc === proc) worker = null;
    settle.reject(new Error(reason));
  };
  proc.on("error", (e) => die(`Couldn't start WanGP's Python (${PY}): ${e.message}`));
  proc.on("close", (code) => die(`The music worker stopped (exit ${code}). The next request restarts it.`));
  worker = { proc, ready, jobs };
  return worker;
}

async function ask(job) {
  clearTimeout(idleTimer);
  if (!worker) startWorker();
  const w = worker;
  await w.ready;
  const result = await new Promise((resolve) => {
    const id = String(nextId++);
    const timer = setTimeout(() => {
      if (!w.jobs.has(id)) return;
      w.jobs.delete(id);
      try {
        w.proc.kill("SIGKILL");
      } catch {}
      resolve({ ok: false, error: `That step took longer than ${JOB_TIMEOUT_MS / 60000} minutes and was stopped.` });
    }, JOB_TIMEOUT_MS);
    w.jobs.set(id, (r) => {
      clearTimeout(timer);
      resolve(r);
    });
    w.proc.stdin.write(JSON.stringify({ ...job, id }) + "\n");
  });
  // Free the RAM the models hold once nobody has asked for a while: the
  // picture drawer and the H3 renders share this machine.
  idleTimer = setTimeout(() => {
    try {
      worker?.proc.stdin.write(JSON.stringify({ stop: true }) + "\n");
    } catch {}
  }, IDLE_UNLOAD_MS);
  if (!result.ok) throw new Error(result.error || "The music worker failed.");
  return result;
}

/** One GPU job at a time on a 6 GB card: wait while the picture drawer draws. */
async function waitForCard(stage) {
  const started = Date.now();
  for (;;) {
    let busy = false;
    try {
      const r = await fetch(DRAWER, { signal: AbortSignal.timeout(3000) });
      busy = (await r.json())?.busy === true;
    } catch {
      busy = false; // drawer not running: the card is ours
    }
    if (!busy) return;
    if (Date.now() - started > 10 * 60_000) throw new Error("The graphics card has been busy drawing pictures for 10 minutes. Try again when it is free.");
    stage("waiting for the graphics card (a picture is being drawn)");
    await new Promise((r) => setTimeout(r, 5000));
  }
}

// ----- sources ----------------------------------------------------------------

const hash = (s) => createHash("sha1").update(s).digest("hex").slice(0, 16);
const srcWav = (id) => path.join(SOURCES, `${id}.wav`);
const srcMeta = (id) => path.join(SOURCES, `${id}.json`);

async function readMeta(id) {
  try {
    return JSON.parse(await readFile(srcMeta(id), "utf8"));
  } catch {
    return null;
  }
}

function safeUrl(text) {
  let u;
  try {
    u = new URL(String(text || "").trim());
  } catch {
    throw new Error("That doesn't look like a link. Paste a YouTube (or other video) address.");
  }
  if (!/^https?:$/.test(u.protocol)) throw new Error("Only web links (http or https) can be fetched.");
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[?::1)/.test(u.hostname)) throw new Error("That link points inside this computer.");
  return u.toString();
}

async function addFromUrl(url) {
  if (!YTDLP) throw new Error("yt-dlp isn't installed on this PC, so links can't be fetched. Drop the audio file instead.");
  const clean = safeUrl(url);
  const id = hash(`url:${clean}`);
  const known = await readMeta(id);
  if (known && existsSync(srcWav(id))) return known;
  const raw = path.join(TMP, `${id}.%(ext)s`);
  const info = JSON.parse(
    await run(YTDLP, ["--no-playlist", "--no-warnings", "-f", "bestaudio/best", "-x", "--audio-format", "wav", "--ffmpeg-location", path.dirname(FFMPEG), "-o", raw, "--print-json", "--no-simulate", "--max-filesize", "300M", clean], { timeout: 6 * 60_000 })
      .then((out) => out.trim().split(/\r?\n/).pop())
      .catch((e) => {
        throw new Error(plainLinkError(String(e.message || e)));
      }),
  );
  const got = (await readdir(TMP)).find((f) => f.startsWith(id) && f.endsWith(".wav"));
  if (!got) throw new Error("The link downloaded but no audio came out of it.");
  await ff(["-i", path.join(TMP, got), "-t", "420", "-ac", "2", "-ar", "44100", srcWav(id)]);
  await rm(path.join(TMP, got), { force: true });
  return finishSource(id, { title: info.title || "Untitled", artist: info.artist || info.uploader || info.channel || "", thumb: info.thumbnail || "", url: clean });
}

async function addFromUpload(name, base64) {
  const bytes = Buffer.from(String(base64 || "").replace(/^data:[^,]*,/, ""), "base64");
  if (bytes.length < 1000) throw new Error("That file is empty or isn't audio.");
  if (bytes.length > MAX_UPLOAD) throw new Error("That file is over 80 MB. Trim it or use a shorter song.");
  const id = hash(bytes);
  const known = await readMeta(id);
  if (known && existsSync(srcWav(id))) return known;
  const tmp = path.join(TMP, `${id}.upload`);
  await writeFile(tmp, bytes);
  try {
    await ff(["-i", tmp, "-vn", "-t", "420", "-ac", "2", "-ar", "44100", srcWav(id)]);
  } catch {
    throw new Error("That file couldn't be read as audio. MP3, WAV, M4A, FLAC, OGG and video files with sound all work.");
  } finally {
    await rm(tmp, { force: true });
  }
  return finishSource(id, { title: String(name || "My upload").replace(/\.[a-z0-9]{2,4}$/i, ""), artist: "", thumb: "", url: "" });
}

/**
 * Tempo and key without waking WanGP: librosa alone in a one-shot Python.
 * Loading the WanGP session first cost 2m16s for a song to appear (measured
 * 2026-12-27); this answers in seconds and leaves the card alone.
 */
/**
 * A quick step (split, lyrics, align) without the song model: run on its own
 * unless the worker is already loaded, in which case it is reused. Loading
 * WanGP just to line two clips up cost minutes per mashup (measured 2026-12-27).
 */
async function helper(job) {
  if (worker) return ask(job);
  const out = await run(PY, [path.join(HERE, "generate.py"), "--helper", JSON.stringify(job)], { timeout: JOB_TIMEOUT_MS });
  const line = out.trim().split(/\r?\n/).pop() || "{}";
  let r;
  try {
    r = JSON.parse(line);
  } catch {
    throw new Error("The music helper answered in a way that couldn't be read.");
  }
  if (!r.ok) throw new Error(r.error || "The music helper failed.");
  return r;
}

async function measure(file) {
  const out = await run(PY, [path.join(HERE, "generate.py"), "--analyze", file], { timeout: 3 * 60_000 });
  const line = out.trim().split(/\r?\n/).pop() || "{}";
  const a = JSON.parse(line);
  if (!a.ok) throw new Error(a.error || "Couldn't measure that song's tempo and key.");
  return a;
}

async function finishSource(id, base) {
  const a = await measure(srcWav(id));
  const meta = { id, ...base, seconds: a.seconds, bpm: a.bpm, key: a.key, audio: `/audio/${id}.mp3` };
  await writeFile(srcMeta(id), JSON.stringify(meta));
  return meta;
}

/** Vocals + backing for a source, made once and reused. */
async function stemsOf(id, stage) {
  const v = path.join(STEMS, `${id}-vocals.wav`);
  const b = path.join(STEMS, `${id}-backing.wav`);
  if (existsSync(v) && existsSync(b)) return { vocals: v, backing: b };
  await waitForCard(stage);
  stage("splitting the singer from the band");
  const out = await helper({ kind: "split", path: srcWav(id), vocals: v, backing: b });
  return { vocals: out.vocals, backing: out.backing };
}

async function lyricsOf(id, stage) {
  const file = path.join(STEMS, `${id}-lyrics.txt`);
  if (existsSync(file)) return readFile(file, "utf8");
  const { vocals } = await stemsOf(id, stage);
  stage("listening for the words");
  const out = await helper({ kind: "lyrics", path: vocals });
  await writeFile(file, out.lyrics || "");
  return out.lyrics || "";
}

// ----- ffmpeg building blocks ------------------------------------------------

async function cut(input, out, start, dur) {
  await ff(["-ss", String(start || 0), "-i", input, "-t", String(dur), "-ac", "2", "-ar", "44100", out]);
  return out;
}

async function stretch(input, out, ratio, semis) {
  if (Math.abs(ratio - 1) < 0.005 && !semis) return input;
  await ff(["-i", input, "-af", `rubberband=tempo=${ratio}:pitch=${pitchFactor(semis)}:transients=crisp`, "-ar", "44100", out]);
  return out;
}

async function loopTo(input, out, dur) {
  await ff(["-stream_loop", "-1", "-i", input, "-t", String(dur), out]);
  return out;
}

/** Lay tracks on top of each other: [{ file, gain, delay }]. Limited, never clipped. */
async function mix(tracks, out, dur) {
  const args = [];
  tracks.forEach((t) => args.push("-i", t.file));
  const chains = tracks.map((t, i) => {
    const delayMs = Math.max(0, Math.round((t.delay || 0) * 1000));
    const trim = t.delay < 0 ? `atrim=start=${-t.delay},asetpts=PTS-STARTPTS,` : "";
    return `[${i}:a]${trim}adelay=${delayMs}|${delayMs},volume=${t.gain ?? 1}${t.filter ? "," + t.filter : ""}[t${i}]`;
  });
  const graph = `${chains.join(";")};${tracks.map((_, i) => `[t${i}]`).join("")}amix=inputs=${tracks.length}:duration=longest:normalize=0,alimiter=limit=0.89,atrim=0:${dur}[out]`;
  await ff([...args, "-filter_complex", graph, "-map", "[out]", "-ar", "44100", out]);
  return out;
}

// ----- the recipes -------------------------------------------------------------

const VOICES = {
  female: "soulful female lead vocal",
  male: "smooth male lead vocal",
  rap: "confident male rap vocal",
  "female-rap": "sharp female rap vocal",
  choir: "big gospel choir vocals",
  falsetto: "airy falsetto male vocal",
  raspy: "raspy rock vocal",
  autotune: "melodic auto-tuned vocal",
};

async function song(rec, stage, extra = {}) {
  await waitForCard(stage);
  stage(extra.source ? "re-recording it in the new style" : "recording the new song");
  const out = path.join(TAKES, `${randomUUID()}.wav`);
  const r = await ask({
    kind: "song",
    out,
    caption: rec.caption,
    lyrics: extra.lyrics ?? rec.lyrics ?? "[Instrumental]",
    seconds: extra.seconds ?? clipSeconds(rec.seconds, 60),
    bpm: extra.bpm,
    key: extra.key,
    source: extra.source,
    timbre: extra.timbre,
    strength: extra.strength,
    seed: rec.seed ?? -1,
  });
  return r.path;
}

function captionFor(rec, voiceText) {
  return [rec.genreCaption || rec.genre, rec.caption, voiceText].filter(Boolean).join(", ").slice(0, 900);
}

async function remix(rec, stage) {
  const src = await readMeta(rec.source);
  if (!src) throw new Error("The song to remix isn't on this PC any more. Add it again.");
  const start = Number(rec.start) || 0;
  const dur = clipSeconds(rec.seconds, 60);
  const clip = await cut(srcWav(src.id), path.join(TMP, `${randomUUID()}.wav`), start, dur);
  const bpm = genreTempoFor(src.bpm, Number(rec.genreBpm) || src.bpm);
  const strength = Math.max(0.1, Math.min(0.95, Number(rec.strength ?? 0.5)));

  if (rec.voice === "same") {
    // The real singer, over a new band: re-record only the backing in the
    // new genre, at a tempo the vocal still fits, then lay the vocal back on.
    const stems = await stemsOf(src.id, stage);
    const vClip = await cut(stems.vocals, path.join(TMP, `${randomUUID()}.wav`), start, dur);
    const bClip = await cut(stems.backing, path.join(TMP, `${randomUUID()}.wav`), start, dur);
    const ratio = tempoRatio(src.bpm, bpm);
    const beat = await song({ ...rec, caption: captionFor(rec, "instrumental, no vocals") }, stage, {
      source: bClip,
      strength,
      seconds: Math.round(dur / ratio),
      bpm,
      key: src.key,
      lyrics: "[Instrumental]",
    });
    stage("locking the vocal to the new beat");
    const vocal = await stretch(vClip, path.join(TMP, `${randomUUID()}.wav`), ratio, 0);
    const { offset } = await helper({ kind: "align", reference: bClip, moving: beat });
    const out = path.join(TAKES, `${randomUUID()}.wav`);
    await mix([{ file: beat, gain: 0.9 * (rec.beatLevel ?? 1), delay: offset }, { file: vocal, gain: 1.05 * (rec.vocalLevel ?? 1) }], out, Math.round(dur / ratio));
    return { file: out, bpm, key: src.key, note: "Same voice: the original singer over a new band." };
  }

  // A new voice sings the same words: a full cover.
  const words = rec.lyrics?.trim() || (await lyricsOf(src.id, stage)) || "[Instrumental]";
  const voiceText = VOICES[rec.newVoice] || rec.newVoice || VOICES.female;
  const file = await song({ ...rec, caption: captionFor(rec, voiceText) }, stage, {
    source: clip,
    strength,
    seconds: dur,
    bpm,
    key: src.key,
    lyrics: words,
  });
  return { file, bpm, key: src.key, lyrics: words, note: `New voice: ${voiceText}.` };
}

async function mashup(rec, stage) {
  const [a, b] = await Promise.all([readMeta(rec.a), readMeta(rec.b)]);
  if (!a || !b) throw new Error("Both songs need to be loaded on this PC. Add them again.");
  const vocalSide = rec.vocalFrom === "b" ? b : a;
  const beatSide = rec.vocalFrom === "b" ? a : b;
  const dur = clipSeconds(rec.seconds, 75);
  const [sv, sb] = [await stemsOf(vocalSide.id, stage), await stemsOf(beatSide.id, stage)];
  stage("matching tempo and key");
  const ratio = tempoRatio(vocalSide.bpm, beatSide.bpm);
  const semis = rec.keyMatch === false ? 0 : semitoneShift(vocalSide.key, beatSide.key);
  const vStart = Number(rec.vocalStart) || 0;
  const bStart = Number(rec.beatStart) || 0;
  // A big gap is shared: the vocal and the beat each move part of the way.
  const share = splitStretch(ratio);
  const vClip = await cut(sv.vocals, path.join(TMP, `${randomUUID()}.wav`), vStart, Math.ceil(dur * share.vocal) + 2);
  let bClip = await cut(rec.beatPart === "full" ? srcWav(beatSide.id) : sb.backing, path.join(TMP, `${randomUUID()}.wav`), bStart, Math.ceil(dur * share.beat) + 1);
  if (share.beat !== 1) bClip = await cut(await stretch(bClip, path.join(TMP, `${randomUUID()}.wav`), share.beat, 0), path.join(TMP, `${randomUUID()}.wav`), 0, dur);
  const vocal = await stretch(vClip, path.join(TMP, `${randomUUID()}.wav`), share.vocal, semis);
  const { offset } = await helper({ kind: "align", reference: bClip, moving: vocal });
  const g = blendGains(rec.dominance ?? 50);
  stage("laying the vocal on the beat");
  const layered = path.join(TAKES, `${randomUUID()}.wav`);
  await mix([{ file: bClip, gain: g.beat * (rec.beatLevel ?? 1) }, { file: vocal, gain: g.vocal * 1.1 * (rec.vocalLevel ?? 1), delay: offset }], layered, dur);
  const bpmNow = Math.round(beatSide.bpm * share.beat * 10) / 10;
  const base = {
    bpm: bpmNow,
    key: beatSide.key,
    note:
      `${vocalSide.title}'s vocal (${semis >= 0 ? "+" : ""}${semis} semitones, ${Math.round(share.vocal * 100)}% speed) over ${beatSide.title}'s beat` +
      (share.beat !== 1 ? ` (${Math.round(share.beat * 100)}% speed — they met in the middle at ${bpmNow} BPM).` : "."),
  };
  if (rec.produce !== true) return { file: layered, ...base };

  // Re-produce: the layered mashup re-recorded as one record in a style.
  const file = await song({ ...rec, caption: captionFor(rec, rec.voice === "new" ? VOICES[rec.newVoice] || "" : "") }, stage, {
    source: layered,
    strength: Math.max(0.3, Math.min(0.9, Number(rec.strength ?? 0.6))),
    seconds: dur,
    bpm: Math.round(bpmNow),
    key: beatSide.key,
    timbre: rec.voice === "same" ? vClip : undefined,
    lyrics: rec.lyrics?.trim() || (await lyricsOf(vocalSide.id, stage)) || "[Instrumental]",
  });
  return { file, ...base, note: `${base.note} Re-produced as ${rec.genre || "one record"}.` };
}

async function sample(rec, stage) {
  const src = await readMeta(rec.source);
  if (!src) throw new Error("The song to sample isn't on this PC any more. Add it again.");
  const region = sampleRegion(rec.sampleStart, rec.sampleSeconds, src.seconds);
  const dur = clipSeconds(rec.seconds, 60);
  stage("chopping the sample");
  let chop = await cut(rec.samplePart === "vocals" ? (await stemsOf(src.id, stage)).vocals : srcWav(src.id), path.join(TMP, `${randomUUID()}.wav`), region.start, region.seconds);
  const pitch = Math.max(-12, Math.min(12, Number(rec.samplePitch) || 0));
  if (pitch) chop = await stretch(chop, path.join(TMP, `${randomUUID()}.wav`), 1, pitch);
  const bpm = genreTempoFor(src.bpm, Number(rec.genreBpm) || src.bpm);
  const ratio = tempoRatio(src.bpm, bpm);
  chop = await stretch(chop, path.join(TMP, `${randomUUID()}.wav`), ratio, 0);
  const loop = await loopTo(chop, path.join(TMP, `${randomUUID()}.wav`), dur);
  const keyNow = pitch ? null : src.key;
  const beat = await song({ ...rec, caption: captionFor(rec, rec.lyrics?.trim() ? VOICES[rec.newVoice] || "" : "") + ", built around a looped sample, leaves room for the sample" }, stage, {
    seconds: dur,
    bpm,
    key: keyNow || undefined,
    lyrics: rec.lyrics?.trim() || "[Instrumental]",
  });
  const { offset } = await helper({ kind: "align", reference: loop, moving: beat });
  stage("flipping the sample into the beat");
  const out = path.join(TAKES, `${randomUUID()}.wav`);
  const filter = rec.sampleTone === "lofi" ? "lowpass=f=3200,highpass=f=120" : rec.sampleTone === "bright" ? "highpass=f=250" : "";
  await mix([{ file: beat, gain: 0.85 * (rec.beatLevel ?? 1), delay: offset }, { file: loop, gain: 0.8 * (rec.sampleLevel ?? 1), filter }], out, dur);
  return { file: out, bpm, key: keyNow || "", note: `Sampled ${region.seconds}s of ${src.title} from ${region.start}s${pitch ? `, pitched ${pitch > 0 ? "+" : ""}${pitch}` : ""}.` };
}

async function plainSong(rec, stage) {
  const file = await song({ ...rec, caption: captionFor(rec, VOICES[rec.newVoice] || "") }, stage, {
    seconds: clipSeconds(rec.seconds, 60),
    bpm: rec.bpm ? Number(rec.bpm) : undefined,
    key: rec.key || undefined,
    lyrics: rec.lyrics?.trim() || "[Instrumental]",
  });
  return { file, bpm: rec.bpm || "", key: rec.key || "", note: "A new song from words." };
}

const RECIPES = { remix, mashup, sample, song: plainSong };

// ----- jobs -------------------------------------------------------------------

const jobs = new Map();
const queue = [];
let running = null;

function enqueue(rec) {
  const id = randomUUID();
  const job = { id, state: "queued", stage: "waiting its turn", rec, at: Date.now() };
  jobs.set(id, job);
  queue.push(job);
  pump();
  return job;
}

async function pump() {
  if (running || !queue.length) return;
  running = queue.shift();
  const job = running;
  job.state = "running";
  const stage = (s) => (job.stage = s);
  try {
    const recipe = RECIPES[job.rec.mode];
    if (!recipe) throw new Error(`Unknown mode "${job.rec.mode}".`);
    const made = await recipe(job.rec, stage);
    stage("finishing the master");
    const takeId = hash(`${job.id}`);
    const mp3 = path.join(TAKES, `${takeId}.mp3`);
    await ff(["-i", made.file, "-af", "loudnorm=I=-12:TP=-1:LRA=9", "-b:a", "256k", mp3]);
    const take = {
      id: takeId,
      audio: `/audio/${takeId}.mp3`,
      seconds: Math.round(await seconds(mp3)),
      bpm: made.bpm,
      key: made.key,
      note: made.note,
      lyrics: made.lyrics,
      recipe: job.rec,
      at: Date.now(),
    };
    await writeFile(path.join(TAKES, `${takeId}.json`), JSON.stringify(take));
    job.take = take;
    job.state = "done";
    job.stage = "done";
  } catch (e) {
    job.state = "failed";
    job.error = e instanceof Error ? e.message : String(e);
    process.stderr.write(`[music-local] job failed: ${job.error}\n`);
  } finally {
    running = null;
    pump();
  }
}

// ----- http -----------------------------------------------------------------

function send(res, code, body) {
  const text = JSON.stringify(body);
  res.writeHead(code, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text), "Cache-Control": "no-store" });
  res.end(text);
}

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_UPLOAD * 1.4) throw new Error("That request is too big.");
    chunks.push(c);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

async function serveAudio(req, res, id) {
  if (!/^[a-f0-9]{16}$/.test(id)) return send(res, 404, { ok: false, error: "No such audio." });
  let file = path.join(TAKES, `${id}.mp3`);
  if (!existsSync(file)) {
    const wav = srcWav(id);
    if (!existsSync(wav)) return send(res, 404, { ok: false, error: "That audio isn't on this PC any more." });
    file = path.join(SOURCES, `${id}.mp3`);
    if (!existsSync(file)) await ff(["-i", wav, "-b:a", "192k", file]);
  }
  const size = statSync(file).size;
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  const headers = { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };
  if (range) {
    const start = Number(range[1] || 0);
    const end = range[2] ? Number(range[2]) : size - 1;
    res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
    createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { ...headers, "Content-Length": size });
    createReadStream(file).pipe(res);
  }
}

const server = createServer(async (req, res) => {
  const remote = req.socket.remoteAddress || "";
  if (!remote.includes("127.0.0.1") && !remote.includes("::1")) return send(res, 403, { ok: false, error: "This studio only answers its own computer." });
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": req.headers.origin || "*",
      "Access-Control-Allow-Headers": "Content-Type, Range",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Private-Network": "true",
    });
    return res.end();
  }
  if (req.headers.origin) {
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
    res.setHeader("Access-Control-Allow-Private-Network", "true");
  }
  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
  try {
    if (req.method === "GET" && url.pathname === "/health") {
      return send(res, 200, {
        ok: true,
        service: "music-local",
        busy: Boolean(running),
        queue: queue.length,
        loaded: Boolean(worker),
        hasWanGP: existsSync(path.join(ROOT, "shared", "api.py")),
        ffmpeg: Boolean(FFMPEG),
        ytdlp: Boolean(YTDLP),
        engine: "ACE-Step 1.5 on WanGP",
        modes: Object.keys(RECIPES),
      });
    }
    const audio = /^\/audio\/([a-f0-9]{16})\.mp3$/.exec(url.pathname);
    if (req.method === "GET" && audio) return serveAudio(req, res, audio[1]);
    if (req.method === "POST" && url.pathname === "/source") {
      const b = await body(req);
      const meta = b.url ? await addFromUrl(b.url) : await addFromUpload(b.name, b.data);
      return send(res, 200, { ok: true, source: meta });
    }
    if (req.method === "POST" && url.pathname === "/make") {
      const b = await body(req);
      if (!RECIPES[b.mode]) return send(res, 400, { ok: false, error: "Say what to make: song, remix, mashup or sample." });
      const job = enqueue(b);
      return send(res, 200, { ok: true, job: job.id, ahead: job.state === "queued" ? queue.indexOf(job) + (running ? 1 : 0) : 0 });
    }
    const j = /^\/job\/([a-f0-9-]{36})$/.exec(url.pathname);
    if (req.method === "GET" && j) {
      const job = jobs.get(j[1]);
      if (!job) return send(res, 404, { ok: false, error: "This PC doesn't know that job — it may have restarted. Press make again." });
      const ahead = job.state === "queued" ? queue.indexOf(job) + (running ? 1 : 0) : 0;
      return send(res, 200, { ok: true, state: job.state, stage: job.stage, ahead, take: job.take, error: job.error });
    }
    return send(res, 404, { ok: false, error: "Not here." });
  } catch (e) {
    process.stderr.write(`[music-local] ${req.method} ${url.pathname}: ${e?.message}\n`);
    return send(res, 500, { ok: false, error: e instanceof Error ? e.message : "Something went wrong on the PC." });
  }
});

await Promise.all([SOURCES, STEMS, TAKES, TMP].map((d) => mkdir(d, { recursive: true })));
// Started at sign-in by run.cmd (install-autostart.ps1). A second start while one
// is already answering is not an error: say so and leave quietly (exit 0), so the
// starter does not loop on it.
server.on("error", (e) => {
  if (e?.code === "EADDRINUSE") {
    process.stdout.write(`port ${PORT} is already in use, so the music studio is already running; nothing to do.\n`);
    process.exit(0);
  }
  process.stderr.write(`music-local could not start: ${e?.stack || e}\n`);
  process.exit(1);
});
// A crash is written down before the process ends, and run.cmd starts it again.
process.on("uncaughtException", (e) => {
  process.stderr.write(`${new Date().toISOString()} music-local crashed: ${e?.stack || e}\n`);
  try { worker?.proc.kill(); } catch { /* the worker may already be gone */ }
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", () => {
  process.stdout.write(`music-local on http://127.0.0.1:${PORT}  (WanGP ${existsSync(PY) ? "found" : "MISSING"}, ffmpeg ${FFMPEG ? "ok" : "MISSING"}, yt-dlp ${YTDLP ? "ok" : "missing"})\n`);
});
const stop = () => {
  try {
    worker?.proc.stdin.write(JSON.stringify({ stop: true }) + "\n");
    worker?.proc.kill();
  } catch {}
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
