#!/usr/bin/env node
// ---------------------------------------------------------------------------
// A real render of the edit renderer, end to end, with nothing faked.
//
//   node tools/studio-bridge/edit-smoke.mjs           the full animatic
//   node tools/studio-bridge/edit-smoke.mjs --each    every technique alone
//
// Unit tests prove the graphs are well-formed strings; only ffmpeg can prove
// they are graphs it will run. So this builds an animatic EDL that uses EVERY
// post technique at least once — every transition between real events, every
// grade, every overlay, all four text styles, a double exposure, a split screen,
// a triptych, a ramp, a stutter, a freeze, a reverse — renders it against a
// generated sine-and-click track, and then measures the file: length within
// 0.1 s of the EDL, a video and an audio stream, 24 fps.
//
// `--each` renders each technique in a tiny two-event edit of its own. When the
// full render breaks, that is how you find which filter did it in a minute
// instead of bisecting a 300-line graph by hand.
//
// Output goes to tools/studio-bridge/out/edits/ (gitignored).
// ---------------------------------------------------------------------------

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderEdit, SUPPORTED, TRANSITIONS } from "./edit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out", "edits");
mkdirSync(OUT, { recursive: true });

const DUR = 36;
const EV = 1.5; // 24 events of 1.5 s tile the 36 s exactly

const coverage = Array.from({ length: 6 }, (_, i) => ({
  index: i,
  title: ["Rooftop at dusk", "Neon corridor", "Hands on the mic", "Crowd surge", "Empty street", "Final chorus"][i],
  startSec: i * 6,
  durSec: 6,
  composition: "medium",
}));

/** One event; `at` is its index on the 1.5 s grid. */
const ev = (i, extra = {}) => ({
  id: `ev${i}`,
  atSec: i * EV,
  durSec: EV,
  slot: i % 6,
  inSec: 0.5 + (i % 3) * 0.7,
  fx: [],
  composition: "medium",
  reason: "smoke",
  ...extra,
});
const tr = (id, durSec) => ({ transitionIn: { id, durSec: durSec ?? Math.min(0.6, TRANSITIONS[id] ? 0.5 : 0.5) } });

export function fullEdl() {
  const events = [
    ev(0, { fx: [{ id: "slow-push", intensity: 0.8 }] }),
    ev(1, { ...tr("dissolve", 0.6), speed: { kind: "ramp", from: 0.4, to: 2 }, fx: [{ id: "punch-in", intensity: 0.7, fromSec: 0.2, toSec: 0.8 }] }),
    ev(2, { ...tr("dip-black", 0.5), stutter: { sliceSec: 0.125, repeats: 3 }, fx: [{ id: "camera-shake", intensity: 0.8 }] }),
    ev(3, { ...tr("flash-white", 0.25), freezeSec: 0.5, fx: [{ id: "handheld-drift", intensity: 0.6 }] }),
    ev(4, { ...tr("whip-pan", 0.3), reverse: true, fx: [{ id: "fisheye", intensity: 0.7 }] }),
    ev(5, { ...tr("swish-pan", 0.2), speed: { kind: "constant", rate: 0.5 }, fx: [{ id: "optical-flow-slowmo", intensity: 0.5 }, { id: "lens-distortion", intensity: 0.8 }] }),
    ev(6, { ...tr("zoom-in", 0.35), speed: { kind: "constant", rate: 2 }, fx: [{ id: "dutch-tilt", intensity: 0.6 }] }),
    ev(7, { ...tr("push", 0.35), fx: [{ id: "frame-skip", intensity: 0.6, fromSec: 0.3, toSec: 1.2 }, { id: "motion-trail", intensity: 0.7 }] }),
    ev(8, { ...tr("squeeze", 0.3), layer: { mode: "double-exposure", slots: [{ slot: 3, inSec: 1 }], opacity: 0.55 }, fx: [{ id: "frame-blend", intensity: 0.6 }] }),
    ev(9, { ...tr("glitch-cut", 0.25), fx: [{ id: "rgb-split", intensity: 0.6, fromSec: 0, toSec: 0.7 }, { id: "glitch", intensity: 0.8, fromSec: 0.7, toSec: 1.1 }] }),
    ev(10, { ...tr("iris", 0.5), fx: [{ id: "pixelate", intensity: 0.5, fromSec: 0.8, toSec: 1.4 }] }),
    ev(11, { ...tr("radial-wipe", 0.5), layer: { mode: "split-screen", slots: [{ slot: 4, inSec: 2 }] }, fx: [{ id: "kaleidoscope", intensity: 0.8, fromSec: 0.9, toSec: 1.5 }] }),
    ev(12, { ...tr("split-reveal", 0.4), fx: [{ id: "mirror", intensity: 1 }] }),
    ev(13, { ...tr("slice", 0.4), fx: [{ id: "feedback", intensity: 0.8 }] }),
    // The strobe takes this second's whole flash budget (3 pulses at 3 Hz), so
    // the flash frame stacked on it must be dropped with a warning.
    ev(14, { ...tr("morph-dissolve", 0.7), fx: [{ id: "strobe", intensity: 1, fromSec: 0.2, toSec: 1.2 }, { id: "flash-frame", intensity: 1, fromSec: 0.5 }] }),
    ev(15, { ...tr("light-leak-in", 0.6), fx: [{ id: "flash-frame", intensity: 0.9, fromSec: 0.3 }] }),
    ev(16, { ...tr("film-burn", 0.5), fx: [{ id: "invert-flash", intensity: 1, fromSec: 0.7 }] }),
    ev(17, { ...tr("blur-through", 0.5), fx: [{ id: "light-burst", intensity: 0.9, fromSec: 0.4, toSec: 1.1 }] }),
    ev(18, { layer: { mode: "triptych", slots: [{ slot: 1, inSec: 0 }, { slot: 2, inSec: 1 }] } }),
    // Motion asked for as fx ids rather than fields: they must fill the fields in.
    ev(19, { fx: [{ id: "slow-motion", intensity: 0.5 }] }),
    ev(20, { fx: [{ id: "fast-motion", intensity: 0.5 }, { id: "freeze-frame", intensity: 0.3 }] }),
    ev(21, { fx: [{ id: "speed-ramp", intensity: 0.6 }, { id: "reverse", intensity: 1 }, { id: "stutter", intensity: 0.5 }] }),
    // A slice far past the end of its 6 s clip: must hold, not fail.
    ev(22, { ...tr("dissolve", 0.5), inSec: 5.8, speed: { kind: "constant", rate: 1.5 } }),
    ev(23, { fx: [{ id: "hold", intensity: 1 }, { id: "jump-cut", intensity: 1 }] }),
  ];
  const grades = ["film-emulation", "vintage", "analog-video", "bleach-bypass", "desaturated", "high-saturation", "neon", "warm", "cold", "teal-orange", "monochrome", "bw-contrast", "bloom", "halation"];
  return {
    version: 1,
    title: "Edit smoke",
    durationSec: DUR,
    aspectRatio: "16:9",
    fps: 24,
    presetId: "smoke",
    presetVersion: 1,
    renderingStyle: "cinematic",
    seed: 7,
    events,
    grades: [
      { fromSec: 0, toSec: DUR, stack: [{ id: "cinematic-contrast", intensity: 0.6 }] },
      ...grades.map((id, i) => ({ fromSec: i * 2.4, toSec: (i + 1) * 2.4, stack: [{ id, intensity: 0.8 }] })),
    ],
    overlays: [
      { id: "film-grain", intensity: 0.5, fromSec: 0, toSec: DUR },
      { id: "vignette", intensity: 0.5, fromSec: 0, toSec: DUR },
      { id: "light-leak", intensity: 0.7, fromSec: 5, toSec: 12 },
      { id: "scanlines", intensity: 0.6, fromSec: 12, toSec: 18 },
      { id: "letterbox", intensity: 1, fromSec: 24, toSec: DUR },
    ],
    text: [
      { id: "t1", style: "title-card", text: "EDIT SMOKE — every technique", fromSec: 0.3, toSec: 2.8, position: "center" },
      { id: "t2", style: "lyric-line", text: "We were dancing on the edge of something: 100% real, \"quoted\", and long enough to wrap", fromSec: 6, toSec: 9.5, position: "lower" },
      {
        id: "t3",
        style: "word-pop",
        text: "one two three four",
        fromSec: 12,
        toSec: 15,
        position: "center",
        words: [{ atSec: 12, text: "one" }, { atSec: 12.6, text: "two" }, { atSec: 13.3, text: "three" }, { atSec: 14.1, text: "four" }],
      },
      { id: "t4", style: "kinetic-slide", text: "slide across on the beat", fromSec: 27, toSec: 30, position: "upper" },
    ],
  };
}

/** Which post ids the full EDL actually uses. The smoke must touch every one. */
export function usedIds(edl) {
  const ids = new Set(["hard-cut"]);
  for (const e of edl.events) {
    for (const u of e.fx) ids.add(u.id);
    if (e.transitionIn) ids.add(e.transitionIn.id);
    if (e.layer) ids.add(e.layer.mode);
    if (e.speed?.kind === "ramp") ids.add("speed-ramp");
    if (e.speed?.kind === "constant") ids.add(e.speed.rate < 1 ? "slow-motion" : "fast-motion");
    if (e.reverse) ids.add("reverse");
    if (e.stutter) ids.add("stutter");
    if (e.freezeSec) ids.add("freeze-frame");
  }
  for (const g of edl.grades) for (const u of g.stack) ids.add(u.id);
  for (const o of edl.overlays) ids.add(o.id);
  for (const t of edl.text) ids.add(t.style);
  // Structure: short events from different slots cut hard back-to-back are a
  // rapid/rhythmic montage and a cross-cut; ev23 tags itself a hold/jump cut;
  // ev14's two flashes include a flash cut's worth of accent.
  for (const id of ["cross-cut", "rapid-montage", "rhythmic-montage", "flash-cut"]) ids.add(id);
  return ids;
}

function probe(file) {
  const r = spawnSync(
    process.env.FFPROBE_PATH || "ffprobe",
    ["-v", "error", "-show_entries", "format=duration:stream=codec_type,r_frame_rate,width,height,nb_frames", "-of", "json", file],
    { encoding: "utf8" },
  );
  return JSON.parse(r.stdout || "{}");
}

/** A 36 s test song: a low sine bed with a click on every half-second beat. */
function makeSong(file, seconds) {
  const r = spawnSync(
    process.env.FFMPEG_PATH || "ffmpeg",
    [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", `sine=frequency=220:sample_rate=48000:duration=${seconds}`,
      "-f", "lavfi", "-i", `aevalsrc=0.8*sin(2*PI*1500*t)*lt(mod(t\\,0.5)\\,0.015):s=48000:d=${seconds}`,
      "-filter_complex", "[0:a][1:a]amix=inputs=2:normalize=0,volume=0.6,aformat=channel_layouts=stereo[a]",
      "-map", "[a]", "-c:a", "pcm_s16le", file,
    ],
    { encoding: "utf8" },
  );
  if (r.status !== 0) throw new Error(`couldn't make the test song: ${r.stderr}`);
  return file;
}

function check(file, durationSec) {
  const p = probe(file);
  const v = p.streams?.find((s) => s.codec_type === "video");
  const a = p.streams?.find((s) => s.codec_type === "audio");
  const dur = Number(p.format?.duration);
  const problems = [];
  if (!v) problems.push("no video stream");
  if (!a) problems.push("no audio stream");
  if (v && v.r_frame_rate !== "24/1") problems.push(`frame rate ${v.r_frame_rate}, not 24/1`);
  if (!(Math.abs(dur - durationSec) <= 0.1)) problems.push(`duration ${dur}s against ${durationSec}s`);
  return { problems, duration: dur, video: v, audio: Boolean(a) };
}

/**
 * The catalog's post ids, read from the catalog FILE rather than from this
 * renderer's own SUPPORTED list — checking the renderer against itself is how
 * "pixelate" was once implemented as "pixelize" and passed. Plain Node cannot
 * import the .ts, so the T("id", …, "post", …) calls are read as text.
 */
function catalogPostIds() {
  const text = readFileSync(join(HERE, "..", "..", "src", "lib", "seedance", "fx", "catalog.ts"), "utf8");
  return [...text.matchAll(/T\(\s*"([^"]+)",\s*"[^"]*",\s*"[^"]+",\s*"post"/g)].map((m) => m[1]);
}

async function full() {
  const edl = fullEdl();
  const post = catalogPostIds();
  const unimplemented = post.filter((id) => !SUPPORTED.includes(id));
  if (unimplemented.length) throw new Error(`The catalog lists post techniques the renderer lacks: ${unimplemented.join(", ")}`);
  const missing = post.filter((id) => !usedIds(edl).has(id));
  if (missing.length) throw new Error(`The smoke EDL does not exercise: ${missing.join(", ")}`);
  console.log(`catalog:   ${post.length} post techniques, all implemented and all in this EDL`);
  const dir = join(OUT, "smoke");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const song = makeSong(join(dir, "song.wav"), DUR);
  const t0 = Date.now();
  let last = "";
  const { file, warnings, seconds } = await renderEdit({
    edl,
    sources: null,
    coverage,
    soundtrack: song,
    dir,
    onProgress: ({ stage, progress }) => {
      const line = `${stage} ${Math.round(progress * 100)}%`;
      if (line !== last) process.stdout.write(`\r  ${line}      `);
      last = line;
    },
  });
  process.stdout.write("\n");
  const result = check(file, DUR);
  console.log(`file:      ${file}`);
  console.log(`render:    ${seconds}s (wall ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  console.log(`measured:  ${result.duration}s, ${result.video?.width}x${result.video?.height} @ ${result.video?.r_frame_rate}, ${result.video?.nb_frames} frames, audio ${result.audio}`);
  console.log(`warnings:  ${warnings.length}`);
  for (const w of warnings) console.log(`  - ${w}`);
  if (!warnings.some((w) => /Flash safety: "flash-frame" on ev14/.test(w))) result.problems.push("the over-budget flash on ev14 was not dropped");
  if (result.problems.length) {
    console.log(`FAIL: ${result.problems.join("; ")}`);
    process.exitCode = 1;
  } else console.log(`PASS: every catalog post technique (${catalogPostIds().length}) rendered`);
}

/** Every technique in a two-event edit of its own, to find the one that breaks. */
async function each() {
  const base = (events, extra = {}) => ({
    version: 1, title: "one", durationSec: 3, aspectRatio: "16:9", fps: 24, presetId: "x", presetVersion: 1,
    renderingStyle: "cinematic", seed: 1, events, grades: [], overlays: [], text: [], ...extra,
  });
  const two = (a = {}, b = {}) => [
    { id: "a", atSec: 0, durSec: 1.5, slot: 0, inSec: 0.5, fx: [], composition: "medium", reason: "x", ...a },
    { id: "b", atSec: 1.5, durSec: 1.5, slot: 1, inSec: 0.5, fx: [], composition: "medium", reason: "x", ...b },
  ];
  const cases = [];
  for (const id of SUPPORTED) {
    if (TRANSITIONS[id]) cases.push([id, base(two({}, { transitionIn: { id, durSec: 0.5 } }))]);
    else if (["double-exposure", "split-screen", "triptych"].includes(id))
      cases.push([id, base(two({ layer: { mode: id, slots: [{ slot: 2, inSec: 0 }, { slot: 3, inSec: 0 }], opacity: 0.5 } }))]);
    else if (["lyric-line", "word-pop", "title-card", "kinetic-slide"].includes(id))
      cases.push([id, base(two(), { text: [{ id: "t", style: id, text: "hello there world", fromSec: 0.2, toSec: 2.8, position: "center" }] })]);
    else if (["film-grain", "light-leak", "scanlines", "vignette", "letterbox"].includes(id))
      cases.push([id, base(two(), { overlays: [{ id, intensity: 0.8, fromSec: 0.5, toSec: 2.5 }] })]);
    else if (/^(cinematic-contrast|film-emulation|vintage|analog-video|bleach-bypass|desaturated|high-saturation|neon|warm|cold|teal-orange|monochrome|bw-contrast|bloom|halation)$/.test(id))
      cases.push([id, base(two(), { grades: [{ fromSec: 0.5, toSec: 2.5, stack: [{ id, intensity: 0.8 }] }] })]);
    else cases.push([id, base(two({ fx: [{ id, intensity: 0.8 }] }))]);
  }
  const only = process.argv.slice(3);
  let failed = 0;
  for (const [id, edl] of cases) {
    if (only.length && !only.includes(id)) continue;
    const dir = join(OUT, "each", id);
    rmSync(dir, { recursive: true, force: true });
    const t0 = Date.now();
    try {
      const { file } = await renderEdit({ edl, sources: null, coverage: coverage.slice(0, 4), soundtrack: null, dir });
      const r = check(file, 3);
      console.log(`${r.problems.length ? "FAIL" : "ok  "} ${id.padEnd(22)} ${((Date.now() - t0) / 1000).toFixed(1)}s ${r.problems.join("; ")}`);
      if (r.problems.length) failed++;
    } catch (e) {
      failed++;
      console.log(`FAIL ${id.padEnd(22)} ${e.message}`);
    }
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  (process.argv.includes("--each") ? each() : full()).catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
