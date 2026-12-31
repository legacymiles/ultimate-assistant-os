import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { analyzeRange, type LoadedAudio } from "@/lib/soundprint/audio-analysis";
import { beatGrid, hits, onsetEnvelope, sections } from "./grid";
import { labelSections, type AudioTimeline, type TimelineSection } from "./timeline";
import { buildMusicMap } from "./music-map";

// ---------------------------------------------------------------------------
// The engine against a REAL finished track: the owner's test song (their choice,
// 2026-12-28), an instrumental dance remix with two quiet dips and five drops.
//
// Lives on the owner's PC only. The song is their file, not the repo's, so this
// skips itself anywhere the file or ffmpeg is missing. There is no outside
// analysis of this track, so the grid is held to the drums the recording really
// has, and the quiet stretches to the loudness of the samples themselves.
// ---------------------------------------------------------------------------

const SONG = process.env.WEEKEND_SONG || "C:/dev/music-video-studio/test-footage/songs/weekend-jai-wolf-remix.mp3";
const ffmpeg = spawnSync(process.env.FFMPEG_PATH || "ffmpeg", ["-version"]).status === 0;

describe.skipIf(!existsSync(SONG) || !ffmpeg)("a real dance track", () => {
  it("finds the beat, the drops and the quiet dips", () => {
    const RATE = 22050;
    const r = spawnSync(process.env.FFMPEG_PATH || "ffmpeg", ["-v", "error", "-i", SONG, "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
    const buf = r.stdout as Buffer;
    const samples = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    const rms = (a: number, b: number) => {
      const w = samples.subarray(Math.floor(a * RATE), Math.floor(b * RATE));
      return Math.sqrt(w.reduce((n, x) => n + x * x, 0) / Math.max(1, w.length));
    };

    const audio: LoadedAudio = { name: "Test song", durationSec: samples.length / RATE, sampleRate: RATE, samples, peaks: [], stereoWidth: 0 };
    const f = analyzeRange(audio, 0, audio.durationSec);
    const env = onsetEnvelope(samples, RATE);
    const grid = beatGrid(env, f.bpm, { durationSec: audio.durationSec });
    const raw = sections(env, grid, { durationSec: audio.durationSec });
    const timeline: AudioTimeline = {
      name: "Test song", durationSec: audio.durationSec, bpm: f.bpm, bpmConfidence: f.bpmConfidence, key: f.key, keyConfidence: f.keyConfidence,
      brightness: f.brightness, percussion: f.percussionLabel, dynamics: f.dynamics, density: f.density, analyzer: f.analyzer, grid,
      sections: raw.map((s, i): TimelineSection => ({ ...s, id: `sec-${i + 1}`, provisional: labelSections(raw, [])[i], lines: [] })),
      hits: hits(env), lines: [], lyricSource: "pasted",
    };
    const map = buildMusicMap({ timeline, samples, sampleRate: RATE });

    // 140 BPM, and the bars stay on it for the whole four minutes: no drift.
    expect(map.bpm).toBeCloseTo(140, 0);
    const bar = 240 / map.bpm;
    map.bars.forEach((b, i) => expect(Math.abs(b - (map.bars[0] + i * bar)), `bar ${i + 1}`).toBeLessThan(0.06));

    // Every section starts on a bar line, apart from the first.
    for (const s of map.sections.slice(1)) expect(Math.min(...map.bars.map((b) => Math.abs(b - s.startSec))), s.label).toBeLessThan(0.09);

    // The dips it calls silent really are: a tenth of the song's own loudness or less.
    const whole = rms(0, audio.durationSec);
    expect(map.silences.length).toBeGreaterThanOrEqual(3);
    for (const q of map.silences) expect(rms(q.startSec, q.endSec), `quiet at ${q.startSec}`).toBeLessThan(whole * 0.1);

    // Drops are found, they are louder than the song's builds, and it ends on an outro.
    const loud = (label: string) => { const l = map.sections.filter((s) => s.label === label); return l.reduce((n, s) => n + rms(s.startSec, s.endSec), 0) / l.length; };
    expect(map.sections.filter((s) => s.label === "drop").length).toBeGreaterThanOrEqual(4);
    expect(loud("drop")).toBeGreaterThan(loud("build"));
    expect(map.sections.at(-1)!.label).toBe("outro");

    // What a person hears (checked by hand against the drums, 2026-12-31): it opens quiet, lifts at 41, and the
    // two big drops land right after the music stops for a breath. The quiet middle has no drop in it.
    const drops = map.events.filter((e) => e.kind === "drop").map((e) => e.atSec);
    for (const t of [82.35, 192.07]) expect(drops.some((d) => Math.abs(d - t) < 0.06), `the drop at ${t}`).toBe(true);
    expect(drops.filter((d) => d < 41 || (d > 109.8 && d < 150)), "drops in a quiet part").toEqual([]);
    const level = (a: number, b: number) => { const x = map.energyCurve.filter((_, i) => map.bars[i] >= a && map.bars[i] < b); return x.reduce((p, q) => p + q, 0) / x.length; };
    expect(level(0, 13)).toBeLessThan(level(42, 68) * 0.6);
    expect(level(110, 121)).toBeLessThan(level(82, 108) * 0.7);
  }, 90_000);
});
