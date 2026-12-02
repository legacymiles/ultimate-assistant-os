// ---------------------------------------------------------------------------
// Direct a real song from the command line — the studio's engine with no browser.
//
//   npx vite-node --config vitest.config.ts scripts/mv-direct.ts -- <song.mp3> [--preset id|all] [--lyrics song-map.json]
//                                         [--title "…"] [--aspect 16:9] [--out dir]
//
// Decodes the file with ffmpeg to the same 22.05 kHz mono the browser uses,
// runs the SAME measuring code (Soundprint + grid + bands + music map), directs
// it with each preset, scores it with QC and writes, per preset:
//
//   <out>/<preset>/direction.json   slots, EDL, treatment, decisions, QC
//   <out>/<preset>/edl.json         the EDL alone — POST it to the bridge's /edit
//                                   with animatic:true for a free preview render
//
// It exists for two jobs: checking the engine on real music rather than
// synthetic click tracks, and letting the weekly preset research test a
// candidate on real songs before it is filed for approval.
// ---------------------------------------------------------------------------

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { analyzeRange, type LoadedAudio } from "../src/lib/soundprint/audio-analysis";
import { beatGrid, hits, onsetEnvelope, sections } from "../src/lib/seedance/audio/grid";
import { labelSections, type AudioTimeline, type Line, type TimelineSection } from "../src/lib/seedance/audio/timeline";
import { buildMusicMap, mapBrief } from "../src/lib/seedance/audio/music-map";
import { BUILT_IN_PRESETS } from "../src/lib/seedance/presets/library";
import { CANDIDATE_PRESETS } from "../src/lib/seedance/presets/candidates";
import { direct } from "../src/lib/seedance/direction/director";
import { offlineInterpretation } from "../src/lib/seedance/direction/lyrics";
import { qualityCheck } from "../src/lib/seedance/direction/qc";
import { validateEdl } from "../src/lib/seedance/direction/edl";

const RATE = 22050;

function arg(name: string, fallback = ""): string {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function decode(file: string): Float32Array {
  const r = spawnSync(process.env.FFMPEG_PATH || "ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], {
    maxBuffer: 1024 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`ffmpeg could not decode ${file}: ${r.stderr?.toString()}`);
  const buf = r.stdout as Buffer;
  return new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

/** Lyrics from a song-analyzer song-map.json, or a plain [{startSec,endSec,text}] list. */
function readLines(path: string): Line[] | null {
  if (!path) return null;
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const list = Array.isArray(raw) ? raw : raw.lyrics;
  if (!Array.isArray(list)) return null;
  return list.map((l: Record<string, unknown>) => ({
    startSec: Number(l.startSec ?? l.start),
    endSec: Number(l.endSec ?? l.end),
    text: String(l.text ?? ""),
    ...(Array.isArray(l.words)
      ? { words: (l.words as Record<string, unknown>[]).map((w) => ({ atSec: Number(w.atSec ?? w.start), text: String(w.text ?? w.w ?? "") })) }
      : {}),
  }));
}

function main() {
  const song = process.argv.slice(2).find((a) => !a.startsWith("--") && /\.(mp3|wav|m4a|flac|ogg)$/i.test(a));
  if (!song) throw new Error("Give a song file.");
  const title = arg("title", basename(song).replace(/\.[^.]+$/, ""));
  const out = arg("out", join(process.cwd(), ".mv-direct", title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()));
  const presetArg = arg("preset", "all");
  const aspect = (arg("aspect", "16:9") as "16:9" | "9:16" | "1:1");

  const t0 = Date.now();
  const samples = decode(song);
  const audio: LoadedAudio = { name: title, durationSec: samples.length / RATE, sampleRate: RATE, samples, peaks: [], stereoWidth: 0 };
  const features = analyzeRange(audio, 0, audio.durationSec);
  const env = onsetEnvelope(samples, RATE);
  const grid = beatGrid(env, features.bpm, { durationSec: audio.durationSec });
  const raw = sections(env, grid, { durationSec: audio.durationSec });
  const lines = readLines(arg("lyrics"));
  const labels = labelSections(raw, lines);
  const timeline: AudioTimeline = {
    name: title,
    durationSec: audio.durationSec,
    bpm: features.bpm,
    bpmConfidence: features.bpmConfidence,
    key: features.key,
    keyConfidence: features.keyConfidence,
    brightness: features.brightness,
    percussion: features.percussionLabel,
    dynamics: features.dynamics,
    density: features.density,
    analyzer: features.analyzer,
    grid,
    sections: raw.map((s, i): TimelineSection => ({ ...s, id: `sec-${i + 1}`, provisional: labels[i], lines: [] })),
    hits: hits(env),
    lines,
    lyricSource: lines ? "pasted" : "none",
  };
  const map = buildMusicMap({ timeline, samples, sampleRate: RATE });
  const analysedMs = Date.now() - t0;
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "music-map.json"), JSON.stringify(map, null, 2));
  console.log(mapBrief(map));
  console.log(`\nanalysed in ${analysedMs} ms — kicks ${map.events.filter((e) => e.kind === "kick").length}, snares ${map.events.filter((e) => e.kind === "snare").length}, drops ${map.events.filter((e) => e.kind === "drop").length}, silences ${map.silences.length}\n`);

  const presets = [...BUILT_IN_PRESETS, ...CANDIDATE_PRESETS].filter((p) => presetArg === "all" || p.id === presetArg);
  const interpretation = offlineInterpretation(lines);
  for (const preset of presets) {
    const d = direct({ map, preset, title, aspectRatio: aspect, lines, interpretation });
    const qc = qualityCheck({ edl: d.edl, map, preset, slots: d.slots, lines, interpretation, coverage: d.coverage });
    const problems = validateEdl(d.edl, d.slots);
    const dir = join(out, preset.id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "direction.json"), JSON.stringify({ ...d, qc, problems }, null, 2));
    writeFileSync(join(dir, "edl.json"), JSON.stringify({ edl: d.edl, coverage: d.slots }, null, 2));
    console.log(
      `${preset.id.padEnd(22)} QC ${qc.score.toFixed(1)}  ${JSON.stringify(qc.axes)}  slots ${d.slots.length}  events ${d.edl.events.length}  ${qc.stats.cutsPerMin} cuts/min  errors ${problems.filter((p) => p.kind === "error").length}`,
    );
    console.log(`    coverage ${JSON.stringify(d.coverage.actual)} (target ${JSON.stringify(d.coverage.target)})`);
    console.log(`    slots: ${d.slots.map((x) => `${x.kind}${x.surprise ? "!" : ""}${x.continuous ? "~" : ""}`).join(" ")}`);
    for (const x of d.slots.filter((y) => y.surprise)) console.log(`    surprise ${x.startSec.toFixed(1)}s: ${x.surprise!.image} — ${x.surprise!.why}`);
    for (const n of qc.notes.filter((x) => x.kind !== "info").slice(0, 3)) console.log(`    ${n.kind}: ${n.text}`);
  }
  console.log(`\nwrote ${out}`);
}

main();
