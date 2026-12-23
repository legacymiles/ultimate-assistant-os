"use client";

// ---------------------------------------------------------------------------
// Listening to the track, in the owner's own browser.
//
// All of it is free, none of it needs a key, and the audio never leaves the
// device unless the owner saves the project. That is not a privacy flourish —
// it is what makes the app honest. The timeline the whole film is built on is
// MEASURED from the owner's file, so a missing API key costs the director's
// words and nothing else, and no model is ever asked to guess at a song it
// could not hear.
//
// The order matters and each stage degrades rather than throws:
//
//   1  decode (Web Audio) — the only genuinely fatal failure
//   2  whole-track features: tempo, key, brightness, dynamics (Soundprint)
//   3  onset envelope → beat grid → sections (seedance/audio/grid)
//   4  drum lanes: kick, snare, hat, bass (seedance/audio/bands)
//   5  structure: phrases, labelled sections, drops, silences (music-map)
//   6  pitch: notes and chords (this app's notes.ts) — the new half
//   7  instrument activity per bar
//   8  merge into one event stream and read the genre (music.ts)
//
// Stages 6 and 7 are the expensive ones (an FFT every 23 ms), so they run
// after the cheap structural pass and report progress, and either can be
// skipped on a slow device without the rest becoming unusable.
// ---------------------------------------------------------------------------

import { analyzeRange, loadAudio, type LoadedAudio } from "@/lib/soundprint/audio-analysis";
import { bandEnvelope, bandHits } from "@/lib/seedance/audio/bands";
import { beatGrid, hits as pickHits, onsetEnvelope, sections as findSections } from "@/lib/seedance/audio/grid";
import { labelSections, type AudioTimeline, type TimelineSection } from "@/lib/seedance/audio/timeline";
import { buildMusicMap } from "@/lib/seedance/audio/music-map";
import { chordsFrom, chromagram, instrumentActivity, notesFrom, pitchTrack } from "./notes";
import { buildAnalysis } from "./music";
import type { GenreId, MusicAnalysis } from "./types";

export interface AnalyzeProgress {
  /** 0–1. */
  done: number;
  /** What is happening, in the owner's words. */
  stage: string;
}

export interface AnalyzeOptions {
  onProgress?: (p: AnalyzeProgress) => void;
  /** Skip pitch detection. Faster, and percussion still works. */
  skipPitch?: boolean;
  /** The owner's genre override. */
  genre?: GenreId;
  signal?: AbortSignal;
  /**
   * Called once, as soon as the beat, sections and drums are known — before
   * the slow melody pass. Lets the page put a moving world on screen in about
   * a second and swap the notes in when they arrive (C8: first frame < 2 s).
   */
  onQuick?: (r: AnalyzeResult) => void;
}

export interface AnalyzeResult {
  analysis: MusicAnalysis;
  /** Kept in memory for the waveform, playback and the export's audio track. */
  audio: LoadedAudio;
  /** The decoded buffer, for playing and for muxing into the video. */
  buffer: AudioBuffer;
  /** Anything that degraded, in plain words. Empty when everything ran. */
  notes: string[];
}

const yieldUI = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Decode a song and measure everything about it.
 *
 * Throws only when the browser cannot decode the file at all. Every other
 * failure adds a line to `notes` and carries on with less, because a track
 * whose pitch could not be read is still a track you can choreograph to the
 * drums.
 */
export async function analyzeTrack(file: File, opts: AnalyzeOptions = {}): Promise<AnalyzeResult> {
  const say = (done: number, stage: string) => opts.onProgress?.({ done, stage });
  const notes: string[] = [];
  const stop = () => {
    if (opts.signal?.aborted) throw new DOMException("Analysis cancelled.", "AbortError");
  };

  say(0.02, "Decoding the audio…");
  let audio: LoadedAudio;
  let buffer: AudioBuffer;
  try {
    [audio, buffer] = await Promise.all([loadAudio(file), decode(file)]);
  } catch {
    throw new Error(`This browser couldn't decode ${file.name || "that file"}. MP3, WAV, M4A, OGG and FLAC all work.`);
  }
  stop();

  say(0.12, "Measuring tempo and key…");
  const features = analyzeRange(audio, 0, audio.durationSec);
  await yieldUI();
  stop();

  say(0.2, "Finding the beat…");
  const env = onsetEnvelope(audio.samples, audio.sampleRate);
  const grid = beatGrid(env, features.bpm, { durationSec: audio.durationSec });
  const raw = findSections(env, grid, { durationSec: audio.durationSec });
  const labels = labelSections(raw, null);
  await yieldUI();
  stop();

  const timeline: AudioTimeline = {
    name: file.name.replace(/\.[^.]+$/, "") || "Untitled track",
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
    hits: pickHits(env),
    lines: null,
    lyricSource: "none",
  };

  say(0.32, "Separating the drum kit…");
  const lanes = {
    kick: bandHits(bandEnvelope(audio.samples, audio.sampleRate, "kick")),
    snare: bandHits(bandEnvelope(audio.samples, audio.sampleRate, "snare")),
    hat: bandHits(bandEnvelope(audio.samples, audio.sampleRate, "hat")),
    bass: bandHits(bandEnvelope(audio.samples, audio.sampleRate, "bass")),
  };
  await yieldUI();
  stop();

  say(0.48, "Reading the song's structure…");
  const map = buildMusicMap({ timeline, samples: audio.samples, sampleRate: audio.sampleRate });
  if (opts.onQuick) {
    try {
      const quick = buildAnalysis({
        name: timeline.name,
        durationSec: audio.durationSec,
        map,
        key: features.key,
        keyConfidence: features.keyConfidence,
        bpmConfidence: features.bpmConfidence,
        lanes,
        notes: [],
        chords: [],
        instruments: { low: [], mid: [], high: [], vocal: [] },
        peaks: audio.peaks,
        ...(opts.genre ? { genre: opts.genre } : {}),
      });
      opts.onQuick({ analysis: quick, audio, buffer, notes: [] });
    } catch {
      // The quick look is a bonus; the full analysis below still runs.
    }
  }
  await yieldUI();
  stop();

  let detectedNotes: ReturnType<typeof notesFrom> = [];
  let chords: ReturnType<typeof chordsFrom> = [];
  let pitch: ReturnType<typeof pitchTrack> = [];
  if (!opts.skipPitch) {
    say(0.58, "Listening for the melody…");
    try {
      pitch = pitchTrack(audio.samples, audio.sampleRate);
      detectedNotes = notesFrom(pitch);
      await yieldUI();
      stop();
      say(0.78, "Working out the chords…");
      chords = chordsFrom(chromagram(audio.samples, audio.sampleRate, 0.5), 0.5);
      await yieldUI();
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      notes.push("The melody couldn't be read on this track — the choreography will follow the drums instead.");
    }
  } else {
    notes.push("Pitch detection was skipped, so the ball will land on drums rather than on individual notes.");
  }
  stop();

  say(0.88, "Checking who's playing…");
  let instruments = { low: [] as number[], mid: [] as number[], high: [] as number[], vocal: [] as number[] };
  try {
    instruments = instrumentActivity(audio.samples, audio.sampleRate, map.bars, audio.durationSec, pitch);
  } catch {
    notes.push("Instrument activity couldn't be measured; the bands default to even.");
  }
  await yieldUI();
  stop();

  say(0.96, "Putting it on one clock…");
  const analysis = buildAnalysis({
    name: timeline.name,
    durationSec: audio.durationSec,
    map,
    key: features.key,
    keyConfidence: features.keyConfidence,
    bpmConfidence: features.bpmConfidence,
    lanes,
    notes: detectedNotes,
    chords,
    instruments,
    peaks: audio.peaks,
    ...(opts.genre ? { genre: opts.genre } : {}),
  });

  if (analysis.bpmConfidence < 0.3) {
    notes.push(`The tempo reading is weak (${Math.round(analysis.bpmConfidence * 100)}% sure at ${Math.round(analysis.bpm)} BPM) — impacts will follow the loudest moments rather than a grid.`);
  }
  if (!analysis.events.length) {
    notes.push("No events could be measured in this file at all. Is it silent?");
  }

  say(1, "Done.");
  return { analysis, audio, buffer, notes };
}

/** The decoded buffer, for playback and for the export's audio track. */
async function decode(file: File): Promise<AudioBuffer> {
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) throw new Error("Web Audio is not available in this browser.");
  const ctx = new Ctor();
  try {
    return await ctx.decodeAudioData(await file.arrayBuffer());
  } finally {
    void ctx.close();
  }
}

/**
 * A stable fingerprint of the file, so an analysis can be cached across
 * reloads and a re-upload of the same song costs nothing.
 *
 * Name, size and a sample of the bytes: a full hash of a 60 MB WAV would be
 * slower than re-analysing it.
 */
export async function trackHash(file: File): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
  let h = 2166136261;
  const mix = (n: number) => {
    h ^= n;
    h = Math.imul(h, 16777619);
  };
  for (const ch of `${file.name}|${file.size}|${file.type}`) mix(ch.charCodeAt(0));
  for (let i = 0; i < head.length; i += 97) mix(head[i]);
  return (h >>> 0).toString(36);
}

/**
 * Re-decode a saved track for playback.
 *
 * A reopened project has its analysis but not its audio — the analysis is a
 * few hundred KB and the song is tens of megabytes. This fetches the stored
 * file so the preview can play in sync again.
 */
export async function decodeFromUrl(url: string, signal?: AbortSignal): Promise<AudioBuffer> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("That song couldn't be loaded back. Upload it again to play the preview.");
  const bytes = await res.arrayBuffer();
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) throw new Error("Web Audio is not available in this browser.");
  const ctx = new Ctor();
  try {
    return await ctx.decodeAudioData(bytes);
  } finally {
    void ctx.close();
  }
}
