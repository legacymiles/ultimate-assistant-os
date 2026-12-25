// ---------------------------------------------------------------------------
// Render each director style's hover preview with the REAL edit renderer.
//
//   npx vite-node --config vitest.config.ts scripts/mv-direct.ts -- <song> --out <root>/_direct
//   node tools/mv-style-previews/render.mjs [--only id,id] [--root DIR] [--song FILE]
//
// For every style: the director's own EDL for the song (written by mv-direct),
// cut down to the hook — about ten seconds from the first chorus — and rendered
// by tools/studio-bridge/edit.mjs over that style's three stills (draw.mjs),
// each still given slow camera life first so the edit has motion to work with.
// The song's own ten seconds are laid underneath, so the preview is the style
// cutting to real music: same pacing, transitions, VFX and grade the film gets.
//
// Writes public/seedance/styles/<id>.mp4 (muted-autoplay friendly, ~640px) and
// <id>.webp (the poster, a frame from the preview).
// ---------------------------------------------------------------------------

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderEdit } from "../studio-bridge/edit.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(here, "..", "..");
const arg = (n, d = "") => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = arg("root", "C:/dev/music-video-studio/style-previews");
const SONG = arg("song", "C:/dev/music-video-studio/demo/song/paper-city.mp3");
const OUT = join(REPO, "public", "seedance", "styles");
const only = arg("only") ? new Set(arg("only").split(",")) : null;
const FF = process.env.FFMPEG_PATH || "ffmpeg";
const WINDOW = 10;

const ff = (args, cwd) => {
  const r = spawnSync(FF, ["-v", "error", "-y", ...args], { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
};

/** The hook: from just before the first chorus (or the loudest section) for WINDOW seconds. */
function windowOf(map) {
  const secs = map.sections ?? [];
  const hook = secs.find((s) => s.label === "chorus" || s.label === "drop") ?? [...secs].sort((a, b) => b.arousal - a.arousal)[0];
  const bar = (60 / (map.bpm || 100)) * 4;
  const start = Math.max(0, (hook?.startSec ?? 0) - bar);
  return [start, Math.min(map.durationSec, start + WINDOW)];
}

/**
 * Cut an EDL down to [t0, t1). Events are kept whole from the first one that
 * starts in the window (never cut into the middle of a speed ramp or stutter);
 * the last one is shortened to end on t1. Grades and overlays are clipped and
 * moved onto the new clock. Lyrics are dropped — a preview has no words to time.
 */
export function sliceEdl(edl, t0w, t1w) {
  const first = edl.events.find((e) => e.atSec >= t0w - 1e-6);
  if (!first) throw new Error("no event in the window");
  const t0 = first.atSec;
  const t1 = Math.min(t0 + (t1w - t0w), edl.durationSec);
  const events = [];
  for (const e of edl.events) {
    if (e.atSec < t0 - 1e-6 || e.atSec >= t1 - 0.05) continue;
    const end = Math.min(e.atSec + e.durSec, t1);
    const ev = { ...e, atSec: e.atSec - t0, durSec: end - e.atSec };
    if (!events.length) delete ev.transitionIn;
    if (ev.transitionIn && ev.transitionIn.durSec > ev.durSec * 0.8) delete ev.transitionIn;
    ev.fx = (e.fx ?? []).filter((f) => (f.fromSec ?? 0) < ev.durSec);
    events.push(ev);
  }
  const clip = (list) =>
    (list ?? [])
      .filter((x) => x.toSec > t0 && x.fromSec < t1)
      .map((x) => ({ ...x, fromSec: Math.max(0, x.fromSec - t0), toSec: Math.min(t1, x.toSec) - t0 }));
  return { edl: { ...edl, durationSec: t1 - t0, events, grades: clip(edl.grades), overlays: clip(edl.overlays), text: [] }, t0, t1 };
}

/** A still given 8 s of slow camera life, so speed ramps and stutters have motion to work on. */
function stillToClip(still, out, i, W, H) {
  const moves = [
    "z='min(1.0+0.0009*on,1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
    "z='1.12':x='(iw-iw/zoom)*on/192':y='ih/2-(ih/zoom/2)'",
    "z='max(1.18-0.0009*on,1.0)':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*0.3'",
  ];
  ff([
    "-loop", "1", "-i", still,
    "-vf", `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=${moves[i % moves.length]}:d=192:s=${W}x${H}:fps=24,format=yuv420p`,
    "-t", "8", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", out,
  ]);
}

const map = JSON.parse(readFileSync(join(ROOT, "_direct", "music-map.json"), "utf8"));
const [w0, w1] = windowOf(map);
mkdirSync(OUT, { recursive: true });

const ids = readdirSync(join(ROOT, "_direct"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const results = [];
for (const id of ids) {
  if (only && !only.has(id)) continue;
  const stills = [1, 2, 3].map((n) => ["png", "jpeg", "jpg", "webp"].map((x) => join(ROOT, id, `${n}.${x}`)).find(existsSync)).filter(Boolean);
  if (!stills.length) { results.push(`${id}: no stills yet — skipped`); continue; }
  const job = join(ROOT, "_render", id);
  mkdirSync(job, { recursive: true });
  const { edl, coverage } = JSON.parse(readFileSync(join(ROOT, "_direct", id, "edl.json"), "utf8"));
  const cut = sliceEdl({ ...edl, aspectRatio: "16:9" }, w0, w1);
  const [W, H] = [832, 480];
  const clips = stills.map((s, i) => {
    const out = join(job, `still-${i}.mp4`);
    if (!existsSync(out)) stillToClip(s, out, i, W, H);
    return out;
  });
  // In the real film a section is one take and its cuts move within it; on
  // stills that reads as a freeze. So every cut gets a slot of its own, the
  // stills dealt in turn and each cut starting at a different moment of its
  // still's camera move — the cut pattern (the thing being previewed) is the
  // director's, untouched.
  const n = cut.edl.events.length;
  const ownSlots = cut.edl.events.map((e, i) => ({
    ...e,
    slot: i,
    inSec: (i * 1.7) % 5,
    // A layer (split screen, picture-in-picture) shows the NEXT stills along.
    ...(e.layer?.slots ? { layer: { ...e.layer, slots: e.layer.slots.map((r, k) => ({ ...r, slot: (i + k + 1) % n, inSec: ((i + k + 1) * 1.3) % 5 })) } } : {}),
  }));
  const slotCoverage = ownSlots.map((e, i) => ({ ...coverage[cut.edl.events[i].slot], index: i, startSec: e.atSec, durSec: e.durSec }));
  cut.edl.events = ownSlots;
  const sources = ownSlots.map((_, i) => ({ file: clips[i % clips.length], fromSec: 0 }));
  const song = join(job, "song.wav");
  ff(["-ss", String(cut.t0), "-t", String(cut.t1 - cut.t0 + 0.5), "-i", SONG, "-ac", "2", "-ar", "44100", song]);
  const t = Date.now();
  const { file, warnings } = await renderEdit({ edl: cut.edl, sources, coverage: slotCoverage, soundtrack: song, dir: join(job, "edit") });
  const mp4 = join(OUT, `${id}.mp4`);
  ff(["-i", file, "-vf", "scale=640:-2", "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", mp4]);
  ff(["-ss", String(Math.min(2.5, (cut.t1 - cut.t0) / 3)), "-i", file, "-frames:v", "1", "-vf", "scale=640:-2", "-quality", "78", join(OUT, `${id}.webp`)]);
  results.push(`${id}: ${cut.edl.events.length} cuts in ${(cut.t1 - cut.t0).toFixed(1)}s · ${((Date.now() - t) / 1000).toFixed(0)}s${warnings.length ? ` · ${warnings.length} warnings` : ""}`);
  console.log(results.at(-1));
}
console.log(`\n${results.join("\n")}`);
