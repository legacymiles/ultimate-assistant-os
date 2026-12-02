import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { analyzeRange, type LoadedAudio } from "@/lib/soundprint/audio-analysis";
import { beatGrid, hits, onsetEnvelope, sections } from "./grid";
import { labelSections, type AudioTimeline, type TimelineSection } from "./timeline";
import { buildMusicMap } from "./music-map";

// ---------------------------------------------------------------------------
// The engine against a REAL song, checked against an independent stem-based
// analysis of the same file (the song-analyzer skill's song-map.json).
//
// Lives on the owner's PC only — the song is in the music-video workspace, not
// the repo — so it skips itself anywhere the file or ffmpeg is missing. On this
// machine it is the guard that caught a grid drifting 265 ms off the downbeats
// and a structure that merged intro, verse and pre-chorus into one section.
// ---------------------------------------------------------------------------

const DIR = "C:/dev/music-video-studio/demo-real/song";
const SONG = `${DIR}/paper-city.mp3`;
const REF = `${DIR}/song-map.json`;
const ffmpeg = spawnSync(process.env.FFMPEG_PATH || "ffmpeg", ["-version"]).status === 0;
const ready = existsSync(SONG) && existsSync(REF) && ffmpeg;

describe.skipIf(!ready)("Paper City, against the stem-based reference", () => {
  it("finds the bars and the structure", () => {
    const RATE = 22050;
    const r = spawnSync(process.env.FFMPEG_PATH || "ffmpeg", ["-v", "error", "-i", SONG, "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
    const buf = r.stdout as Buffer;
    const samples = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    const ref = JSON.parse(readFileSync(REF, "utf8"));
    const lines = (ref.lyrics as { start: number; end: number; text: string }[]).map((l) => ({ startSec: l.start, endSec: l.end, text: l.text }));

    const audio: LoadedAudio = { name: "Paper City", durationSec: samples.length / RATE, sampleRate: RATE, samples, peaks: [], stereoWidth: 0 };
    const f = analyzeRange(audio, 0, audio.durationSec);
    const env = onsetEnvelope(samples, RATE);
    const grid = beatGrid(env, f.bpm, { durationSec: audio.durationSec });
    const raw = sections(env, grid, { durationSec: audio.durationSec });
    const timeline: AudioTimeline = {
      name: "Paper City", durationSec: audio.durationSec, bpm: f.bpm, bpmConfidence: f.bpmConfidence, key: f.key, keyConfidence: f.keyConfidence,
      brightness: f.brightness, percussion: f.percussionLabel, dynamics: f.dynamics, density: f.density, analyzer: f.analyzer, grid,
      sections: raw.map((s, i): TimelineSection => ({ ...s, id: `sec-${i + 1}`, provisional: labelSections(raw, lines)[i], lines: [] })),
      hits: hits(env), lines, lyricSource: "pasted",
    };
    const map = buildMusicMap({ timeline, samples, sampleRate: RATE });

    // Bar lines on the reference downbeats, never more than 60 ms off.
    const downbeats: number[] = ref.downbeats;
    for (const b of map.bars) {
      const off = Math.min(...downbeats.map((d) => Math.abs(d - b)));
      expect(off, `bar at ${b}`).toBeLessThan(0.06);
    }

    // Every reference section boundary found within 150 ms (the last outro
    // split is a fade, not a change, and is allowed to be missed).
    const starts = map.sections.map((s) => s.startSec);
    for (const s of (ref.sections as { start: number; name: string }[]).slice(0, -1)) {
      expect(Math.min(...starts.map((t) => Math.abs(t - s.start))), s.name).toBeLessThan(0.15);
    }
    const labels = map.sections.map((s) => s.label);
    expect(labels[0]).toBe("intro");
    expect(labels).toContain("verse");
    expect(labels).toContain("pre-chorus");
    expect(labels.filter((l) => l === "chorus")).toHaveLength(2);
    expect(labels).toContain("breakdown");
    expect(labels[labels.length - 1]).toBe("outro");
  }, 60_000);
});
